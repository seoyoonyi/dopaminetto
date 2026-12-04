// @vitest-environment jsdom
import { useChristmasCardCountStore } from "@/shared/store/useChristmasCardCountStore";
import {
  QueryClient,
  QueryClientProvider,
  focusManager,
  notifyManager,
} from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { StrictMode, act } from "react";
import type { ReactNode } from "react";
import { type Root, createRoot } from "react-dom/client";

import { fetchChristmasCardCount } from "../api/fetchChristmasCardCount";
import { useChristmasCardCountSync } from "./useChristmasCardCountSync";

vi.mock("../api/fetchChristmasCardCount", () => ({ fetchChristmasCardCount: vi.fn() }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
// fake timer에서 TanStack의 setTimeout(0) 알림이 flush 뒤로 밀리지 않도록 즉시 알린다.
notifyManager.setScheduler((callback) => callback());

const fetchCount = vi.mocked(fetchChristmasCardCount);

type FakeChannel = {
  topic: string;
  on: ReturnType<typeof vi.fn>;
  emitChange: () => void;
  emitStatus: (status: string) => void;
};

function createSupabase() {
  const channels: FakeChannel[] = [];
  const supabase = {
    channel: vi.fn((topic: string) => {
      let onChange = () => {};
      let onStatus: (status: string) => void = () => {};
      const channel = {
        topic,
        on: vi.fn((_type: string, _filter: unknown, callback: () => void) => {
          onChange = callback;
          return channel;
        }),
        subscribe: vi.fn((callback: (status: string) => void) => {
          onStatus = callback;
          return channel;
        }),
        emitChange: () => onChange(),
        emitStatus: (status: string) => onStatus(status),
      };
      channels.push(channel);
      return channel;
    }),
    removeChannel: vi.fn(async () => "ok"),
  };
  return { supabase, channels };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

let root: Root;
let container: HTMLDivElement;
let queryClient: QueryClient;

function CountSync({ supabase, userId }: { supabase: unknown; userId?: string }) {
  useChristmasCardCountSync(supabase as never, userId);
  return null;
}

async function render(ui: ReactNode) {
  await act(async () =>
    root.render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>),
  );
}

const advance = (ms: number) => act(async () => vi.advanceTimersByTimeAsync(ms));
const count = () => useChristmasCardCountStore.getState().count;

beforeEach(() => {
  vi.useFakeTimers();
  fetchCount.mockReset();
  useChristmasCardCountStore.setState({ count: null });
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  queryClient.clear();
  container.remove();
  focusManager.setFocused(undefined);
  vi.useRealTimers();
});

describe("useChristmasCardCountSync", () => {
  it("인증 사용자 확인 전에는 조회·구독하지 않고 개수를 null로 둔다", async () => {
    const { supabase } = createSupabase();

    await render(<CountSync supabase={supabase} />);
    await advance(100);

    expect(fetchCount).not.toHaveBeenCalled();
    expect(supabase.channel).not.toHaveBeenCalled();
    expect(count()).toBeNull();
  });

  it("DELETE 누락이 없도록 seasonal_cards 전체 변경을 event_type filter 없이 구독한다", async () => {
    fetchCount.mockResolvedValue(60);
    const { supabase, channels } = createSupabase();

    await render(<CountSync supabase={supabase} userId="user-1" />);

    expect(channels).toHaveLength(1);
    expect(channels[0].on).toHaveBeenCalledWith(
      "postgres_changes",
      { event: "*", schema: "public", table: "seasonal_cards" },
      expect.any(Function),
    );
  });

  it("최초 조회 중 SUBSCRIBED가 오면 진행 중 조회를 끊지 않고 끝난 뒤 다시 조회해 구독 전 변경을 반영한다", async () => {
    const initial = deferred<number>();
    fetchCount.mockReturnValueOnce(initial.promise).mockResolvedValueOnce(61);
    const { supabase, channels } = createSupabase();

    await render(<CountSync supabase={supabase} userId="user-1" />);
    channels[0].emitStatus("SUBSCRIBED");
    await advance(0);
    expect(fetchCount).toHaveBeenCalledTimes(1);

    // 최초 조회는 구독 전 DB를 읽은 값(60)이므로, 끝난 뒤 다시 조회한 61이 최종값이어야 한다.
    initial.resolve(60);
    await advance(0);

    expect(fetchCount).toHaveBeenCalledTimes(2);
    expect(count()).toBe(61);
  });

  it("INSERT·UPDATE·DELETE 이벤트가 몰려도 2.5초에 한 번만 재조회하고 마지막 변경을 반영한다", async () => {
    fetchCount.mockResolvedValueOnce(60);
    const { supabase, channels } = createSupabase();
    await render(<CountSync supabase={supabase} userId="user-1" />);
    await advance(0);
    expect(count()).toBe(60);

    fetchCount.mockResolvedValueOnce(61).mockResolvedValueOnce(65);
    channels[0].emitChange();
    await advance(0);
    expect(fetchCount).toHaveBeenCalledTimes(2);
    expect(count()).toBe(61);

    for (let index = 0; index < 4; index += 1) {
      channels[0].emitChange();
      await advance(250);
    }
    expect(fetchCount).toHaveBeenCalledTimes(2);

    await advance(1_500);
    expect(fetchCount).toHaveBeenCalledTimes(3);
    expect(count()).toBe(65);

    await advance(10_000);
    expect(fetchCount).toHaveBeenCalledTimes(3);
  });

  it("이벤트가 계속 이어져도 재조회를 무한정 미루지 않고 2.5초 간격으로 반영한다", async () => {
    fetchCount.mockResolvedValue(60);
    const { supabase, channels } = createSupabase();
    await render(<CountSync supabase={supabase} userId="user-1" />);
    await advance(0);

    // 10초 동안 0.5초마다 이벤트가 오면 0·2.5·5·7.5·10초에 한 번씩만 재조회한다.
    for (let index = 0; index < 20; index += 1) {
      channels[0].emitChange();
      await advance(500);
    }

    expect(fetchCount).toHaveBeenCalledTimes(1 + 5);
  });

  it("연결이 끊겼다가 다시 SUBSCRIBED 되면 최신 개수를 다시 조회한다", async () => {
    fetchCount.mockResolvedValueOnce(60).mockResolvedValueOnce(61).mockResolvedValueOnce(62);
    const { supabase, channels } = createSupabase();
    await render(<CountSync supabase={supabase} userId="user-1" />);
    await advance(0);

    channels[0].emitStatus("SUBSCRIBED");
    await advance(0);
    expect(count()).toBe(61);

    channels[0].emitStatus("CLOSED");
    await advance(3_000);
    channels[0].emitStatus("SUBSCRIBED");
    await advance(0);

    expect(fetchCount).toHaveBeenCalledTimes(3);
    expect(count()).toBe(62);
  });

  it("Realtime이 연결되지 않아도 60초마다 안전망 조회하고 백그라운드 탭에서는 조회하지 않는다", async () => {
    fetchCount.mockResolvedValueOnce(60).mockResolvedValueOnce(61);
    const { supabase } = createSupabase();
    await render(<CountSync supabase={supabase} userId="user-1" />);
    await advance(0);

    await advance(60_000);
    expect(fetchCount).toHaveBeenCalledTimes(2);
    expect(count()).toBe(61);

    focusManager.setFocused(false);
    await advance(180_000);
    expect(fetchCount).toHaveBeenCalledTimes(2);
  });

  it("재조회가 실패하면 마지막으로 정상 조회된 개수를 유지한다", async () => {
    fetchCount.mockResolvedValueOnce(60).mockRejectedValueOnce(new Error("network"));
    const { supabase, channels } = createSupabase();
    await render(<CountSync supabase={supabase} userId="user-1" />);
    await advance(0);

    channels[0].emitChange();
    await advance(0);

    expect(fetchCount).toHaveBeenCalledTimes(2);
    expect(count()).toBe(60);
  });

  it("카드 작성 성공 시의 christmasCards 무효화로도 개수를 다시 조회한다", async () => {
    fetchCount.mockResolvedValueOnce(60).mockResolvedValueOnce(61);
    const { supabase } = createSupabase();
    await render(<CountSync supabase={supabase} userId="user-1" />);
    await advance(0);

    await act(async () => queryClient.invalidateQueries({ queryKey: ["christmasCards"] }));
    await advance(0);

    expect(fetchCount).toHaveBeenCalledTimes(2);
    expect(count()).toBe(61);
  });

  it("unmount 하면 채널을 제거하고 예약된 재조회와 이후 이벤트를 무시한다", async () => {
    fetchCount.mockResolvedValue(60);
    const { supabase, channels } = createSupabase();
    await render(<CountSync supabase={supabase} userId="user-1" />);
    await advance(0);
    channels[0].emitChange();
    await advance(0);
    // 간격 안의 이벤트로 trailing 재조회를 예약해 둔다.
    channels[0].emitChange();

    await act(async () => root.unmount());
    channels[0].emitChange();
    channels[0].emitStatus("SUBSCRIBED");
    await advance(10_000);

    expect(supabase.removeChannel).toHaveBeenCalledWith(channels[0]);
    expect(fetchCount).toHaveBeenCalledTimes(2);
    root = createRoot(container);
  });

  it("StrictMode에서도 이전 채널을 제거하고 활성 채널 하나만 개수를 갱신한다", async () => {
    fetchCount.mockResolvedValue(60);
    const { supabase, channels } = createSupabase();

    // Next.js reactStrictMode처럼 루트를 StrictMode로 감싼다.
    await act(async () =>
      root.render(
        <StrictMode>
          <QueryClientProvider client={queryClient}>
            <CountSync supabase={supabase} userId="user-1" />
          </QueryClientProvider>
        </StrictMode>,
      ),
    );
    await advance(0);
    const callsBeforeEvents = fetchCount.mock.calls.length;

    expect(channels).toHaveLength(2);
    expect(channels[0].topic).not.toBe(channels[1].topic);
    expect(supabase.removeChannel).toHaveBeenCalledTimes(1);
    expect(supabase.removeChannel).toHaveBeenCalledWith(channels[0]);

    channels[0].emitChange();
    await advance(5_000);
    expect(fetchCount).toHaveBeenCalledTimes(callsBeforeEvents);

    channels[1].emitChange();
    await advance(0);
    expect(fetchCount).toHaveBeenCalledTimes(callsBeforeEvents + 1);
  });

  it("인증 사용자가 바뀌면 이전 채널을 제거하고 새 채널을 구독한다", async () => {
    fetchCount.mockResolvedValue(60);
    const { supabase, channels } = createSupabase();

    await render(<CountSync supabase={supabase} userId="user-1" />);
    await render(<CountSync supabase={supabase} userId="user-2" />);

    expect(channels).toHaveLength(2);
    expect(supabase.removeChannel).toHaveBeenCalledWith(channels[0]);
    expect(supabase.removeChannel).not.toHaveBeenCalledWith(channels[1]);
  });
});
