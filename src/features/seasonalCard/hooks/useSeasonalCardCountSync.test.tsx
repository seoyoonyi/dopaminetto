// @vitest-environment jsdom
import { useSeasonalCardCountStore } from "@/shared/store/useSeasonalCardCountStore";
import { type RealtimeChannel, RealtimeClient } from "@supabase/supabase-js";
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

import { fetchSeasonalCardCount } from "../api/fetchSeasonalCardCount";
import { useSeasonalCardCountSync } from "./useSeasonalCardCountSync";

vi.mock("../api/fetchSeasonalCardCount", () => ({ fetchSeasonalCardCount: vi.fn() }));

const ensureFreshRealtimeAuthOnce = vi.hoisted(() => vi.fn());
vi.mock("@/shared/lib/realtime/realtimeAuthFreshness", () => ({ ensureFreshRealtimeAuthOnce }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
// fake timer에서 TanStack의 setTimeout(0) 알림이 flush 뒤로 밀리지 않도록 즉시 알린다.
notifyManager.setScheduler((callback) => callback());

const fetchCount = vi.mocked(fetchSeasonalCardCount);

type FakeChannel = {
  topic: string;
  state: string;
  on: ReturnType<typeof vi.fn>;
  subscribe: ReturnType<typeof vi.fn>;
  emitChange: () => void;
  emitStatus: (status: string) => void;
};

/** realtime-js처럼 topic 앞에 "realtime:"을 붙이고, 소켓에 등록된 채널 목록(registry)을 흉내 낸다. */
function createSupabase() {
  const channels: FakeChannel[] = [];
  const registry = new Set<FakeChannel>();
  const supabase = {
    channel: vi.fn((name: string) => {
      let onChange = () => {};
      let onStatus: (status: string) => void = () => {};
      const channel = {
        topic: `realtime:${name}`,
        state: "closed",
        on: vi.fn((_type: string, _filter: unknown, callback: () => void) => {
          onChange = callback;
          return channel;
        }),
        subscribe: vi.fn((callback: (status: string) => void) => {
          channel.state = "joining";
          onStatus = callback;
          return channel;
        }),
        emitChange: () => onChange(),
        emitStatus: (status: string) => {
          if (status === "SUBSCRIBED") channel.state = "joined";
          onStatus(status);
        },
      };
      channels.push(channel);
      registry.add(channel);
      return channel;
    }),
    getChannels: vi.fn(() => [...registry]),
    removeChannel: vi.fn(async (channel: FakeChannel) => {
      registry.delete(channel);
      return "ok";
    }),
  };
  return { supabase, channels };
}

/** 공용 소켓 수동 disconnect 시 realtime-js가 하는 teardown: 콜백 없이 closed가 되고 registry에는 남는다. */
const teardownSilently = (channel: FakeChannel) => {
  channel.state = "closed";
};

const emitRecoverySignal = (signal: "visibilitychange" | "online") =>
  act(async () => {
    (signal === "online" ? window : document).dispatchEvent(new Event(signal));
  });

/** 실제 realtime-js 소켓에 붙일 가짜 WebSocket. 보낸 메시지를 모아 두고 join 응답을 직접 넣는다. */
class FakeWebSocket {
  static instances: FakeWebSocket[] = [];
  readyState = 1;
  sent: unknown[][] = [];
  onmessage?: (event: { data: string }) => void;
  constructor() {
    FakeWebSocket.instances.push(this);
  }
  send(message: string) {
    this.sent.push(JSON.parse(message));
  }
  close() {
    this.readyState = 3;
  }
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

function CountSync({
  supabase,
  userId,
  eventType = "christmas",
}: {
  supabase: unknown;
  userId?: string;
  eventType?: "christmas" | "newyear";
}) {
  useSeasonalCardCountSync(supabase as never, userId, eventType);
  return null;
}

function BothSeasonCountsSync({ supabase, userId }: { supabase: unknown; userId?: string }) {
  useSeasonalCardCountSync(supabase as never, userId, "christmas");
  useSeasonalCardCountSync(supabase as never, userId, "newyear");
  return null;
}

async function render(ui: ReactNode) {
  await act(async () =>
    root.render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>),
  );
}

const advance = (ms: number) => act(async () => vi.advanceTimersByTimeAsync(ms));
const count = (eventType: "christmas" | "newyear" = "christmas") =>
  useSeasonalCardCountStore.getState().counts[eventType];

beforeEach(() => {
  vi.useFakeTimers();
  fetchCount.mockReset();
  ensureFreshRealtimeAuthOnce.mockReset();
  ensureFreshRealtimeAuthOnce.mockResolvedValue("access-token");
  useSeasonalCardCountStore.setState({ counts: { christmas: null, newyear: null } });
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

describe("useSeasonalCardCountSync", () => {
  it("두 시즌 개수 query와 Realtime 채널을 동시에 분리하고 각각의 값을 보존한다", async () => {
    fetchCount.mockResolvedValueOnce(60).mockResolvedValueOnce(4);
    const { supabase, channels } = createSupabase();

    await render(<BothSeasonCountsSync supabase={supabase} userId="user-1" />);
    await advance(0);

    expect(fetchCount.mock.calls.map(([, eventType]) => eventType)).toEqual([
      "christmas",
      "newyear",
    ]);
    expect(channels.map((channel) => channel.topic)).toEqual([
      "realtime:seasonal-card-count:christmas:1",
      "realtime:seasonal-card-count:newyear:2",
    ]);
    expect(count("christmas")).toBe(60);
    expect(count("newyear")).toBe(4);
  });

  it("이전 시즌 조회가 늦게 끝나도 활성 시즌의 개수를 덮어쓰지 않는다", async () => {
    const christmasCount = deferred<number>();
    fetchCount.mockReturnValueOnce(christmasCount.promise).mockResolvedValueOnce(4);
    const { supabase } = createSupabase();

    await render(<CountSync eventType="christmas" supabase={supabase} userId="user-1" />);
    await advance(0);
    await render(<CountSync eventType="newyear" supabase={supabase} userId="user-1" />);
    await advance(0);
    expect(count("newyear")).toBe(4);

    await act(async () => christmasCount.resolve(60));
    await advance(0);

    expect(count("newyear")).toBe(4);
  });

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

  it("크리스마스 카드 작성 성공 시 이벤트 query key 무효화로 개수를 다시 조회한다", async () => {
    fetchCount.mockResolvedValueOnce(60).mockResolvedValueOnce(61);
    const { supabase } = createSupabase();
    await render(<CountSync supabase={supabase} userId="user-1" />);
    await advance(0);

    await act(async () =>
      queryClient.invalidateQueries({ queryKey: ["seasonalCards", "christmas"] }),
    );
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

  it("StrictMode에서 정리된 첫 effect는 인증 갱신 뒤에도 채널을 만들지 않고 활성 채널 하나만 개수를 갱신한다", async () => {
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

    expect(ensureFreshRealtimeAuthOnce).toHaveBeenCalledTimes(2);
    expect(channels).toHaveLength(1);
    expect(supabase.removeChannel).not.toHaveBeenCalled();

    channels[0].emitChange();
    await advance(0);
    expect(fetchCount).toHaveBeenCalledTimes(callsBeforeEvents + 1);
  });

  describe("공용 소켓 강제 재연결로 유실된 채널 복구", () => {
    it("실제 realtime-js에서 소켓 리셋으로 조용히 유실된 채널을 복구 신호에 다시 구독하고 최신 개수를 반영한다", async () => {
      fetchCount.mockResolvedValue(60);
      FakeWebSocket.instances = [];
      const client = new RealtimeClient("ws://localhost/realtime/v1", {
        transport: FakeWebSocket as never,
        params: { apikey: "test" },
      });
      const supabase = {
        realtime: client,
        channel: (name: string) => client.channel(name),
        getChannels: () => client.getChannels(),
        removeChannel: (channel: RealtimeChannel) => client.removeChannel(channel),
      };
      const joinedTopics = () =>
        FakeWebSocket.instances.flatMap((socket) =>
          socket.sent.filter((message) => message[3] === "phx_join").map((message) => message[2]),
        );
      const replyJoin = async (topic: string) => {
        const socket = FakeWebSocket.instances[FakeWebSocket.instances.length - 1];
        const join = [...socket.sent].reverse().find((m) => m[3] === "phx_join" && m[2] === topic)!;
        const postgresChanges = (
          join[4] as { config: { postgres_changes: object[] } }
        ).config.postgres_changes.map((filter, index) => ({ ...filter, id: index + 1 }));
        await act(async () =>
          socket.onmessage?.({
            data: JSON.stringify([
              join[0],
              join[1],
              topic,
              "phx_reply",
              { status: "ok", response: { postgres_changes: postgresChanges } },
            ]),
          }),
        );
      };

      await render(<CountSync supabase={supabase} userId="user-1" />);
      await advance(0);
      const [firstChannel] = client.getChannels();
      await replyJoin(firstChannel.topic);
      await advance(0);
      expect(firstChannel.state).toBe("joined");
      expect(fetchCount).toHaveBeenCalledTimes(2);

      // townChannelManager의 소켓 리셋과 같은 순서: disconnect → 닫힘 대기 → connect
      client.disconnect();
      await advance(200);
      client.connect();
      await advance(3_000);

      // 상태 콜백 없이 closed로 남고 registry에도 남으며, 새 소켓에서 다시 join하지 않는다.
      expect(firstChannel.state).toBe("closed");
      expect(client.getChannels()).toContain(firstChannel);
      expect(joinedTopics()).toEqual([firstChannel.topic]);

      await emitRecoverySignal("visibilitychange");
      await advance(0);
      const recovered = client.getChannels().filter((channel) => channel !== firstChannel);
      expect(recovered).toHaveLength(1);
      expect(joinedTopics()).toEqual([firstChannel.topic, recovered[0].topic]);

      // 복구 신호에 TanStack의 포커스 조회가 함께 일어날 수 있어, SUBSCRIBED 이후 증가분만 본다.
      fetchCount.mockResolvedValueOnce(63);
      const callsBeforeSubscribed = fetchCount.mock.calls.length;
      await replyJoin(recovered[0].topic);
      await advance(2_500);
      expect(recovered[0].state).toBe("joined");
      expect(fetchCount).toHaveBeenCalledTimes(callsBeforeSubscribed + 1);
      expect(count()).toBe(63);
      // teardown된 이전 채널은 removeChannel()만으로 빠지지 않으므로 registry에서 정리됐는지 확인한다.
      expect(client.getChannels()).toEqual([recovered[0]]);
    });

    it.each([["visibilitychange"], ["online"], ["60초 점검"]] as const)(
      "%s 시점에 teardown된 채널을 새 채널로 교체하고 SUBSCRIBED 후 개수를 다시 조회한다",
      async (signal) => {
        fetchCount.mockResolvedValue(60);
        const { supabase, channels } = createSupabase();
        await render(<CountSync supabase={supabase} userId="user-1" />);
        await advance(0);
        channels[0].emitStatus("SUBSCRIBED");
        await advance(3_000);

        teardownSilently(channels[0]);
        if (signal === "60초 점검") await advance(60_000);
        else await emitRecoverySignal(signal);
        await advance(0);

        expect(channels).toHaveLength(2);
        expect(supabase.removeChannel).toHaveBeenCalledWith(channels[0]);
        // 복구 신호에 TanStack의 포커스·재연결 조회가 함께 일어날 수 있어, 이후 증가분만 본다.
        fetchCount.mockResolvedValueOnce(64);
        const callsBeforeSubscribed = fetchCount.mock.calls.length;
        channels[1].emitStatus("SUBSCRIBED");
        await advance(2_500);
        expect(fetchCount).toHaveBeenCalledTimes(callsBeforeSubscribed + 1);
        expect(count()).toBe(64);
      },
    );

    it("다른 코드가 채널을 registry에서 제거해 유실된 경우에도 복구한다", async () => {
      fetchCount.mockResolvedValue(60);
      const { supabase, channels } = createSupabase();
      await render(<CountSync supabase={supabase} userId="user-1" />);
      channels[0].emitStatus("SUBSCRIBED");
      await supabase.removeChannel(channels[0]);
      supabase.removeChannel.mockClear();

      await emitRecoverySignal("online");

      expect(channels).toHaveLength(2);
    });

    it.each([["joined"], ["joining"], ["errored"]])(
      "정상 구독 또는 자동 재연결 중인 %s 채널은 어떤 복구 신호에도 다시 만들지 않는다",
      async (state) => {
        fetchCount.mockResolvedValue(60);
        const { supabase, channels } = createSupabase();
        await render(<CountSync supabase={supabase} userId="user-1" />);
        channels[0].state = state;

        await emitRecoverySignal("visibilitychange");
        await emitRecoverySignal("online");
        await advance(60_000 * 3);

        expect(channels).toHaveLength(1);
        expect(supabase.removeChannel).not.toHaveBeenCalled();
      },
    );

    it("여러 복구 신호가 한꺼번에 와도 새 채널은 하나만 만든다", async () => {
      fetchCount.mockResolvedValue(60);
      const { supabase, channels } = createSupabase();
      await render(<CountSync supabase={supabase} userId="user-1" />);
      await advance(59_000);
      teardownSilently(channels[0]);

      await act(async () => {
        document.dispatchEvent(new Event("visibilitychange"));
        window.dispatchEvent(new Event("online"));
        document.dispatchEvent(new Event("visibilitychange"));
      });
      await advance(1_000);

      expect(channels).toHaveLength(2);
      expect(supabase.removeChannel).toHaveBeenCalledTimes(1);
    });

    it("교체된 이전 채널의 늦은 이벤트·상태 콜백은 개수를 다시 조회하지 않는다", async () => {
      fetchCount.mockResolvedValue(60);
      const { supabase, channels } = createSupabase();
      await render(<CountSync supabase={supabase} userId="user-1" />);
      await advance(0);
      teardownSilently(channels[0]);
      await emitRecoverySignal("visibilitychange");
      const callsAfterRecovery = fetchCount.mock.calls.length;

      channels[0].emitChange();
      channels[0].emitStatus("SUBSCRIBED");
      await advance(5_000);

      expect(fetchCount).toHaveBeenCalledTimes(callsAfterRecovery);
    });

    it("unmount 뒤에는 복구 신호와 60초 점검에도 채널을 만들지 않는다", async () => {
      fetchCount.mockResolvedValue(60);
      const { supabase, channels } = createSupabase();
      await render(<CountSync supabase={supabase} userId="user-1" />);
      teardownSilently(channels[0]);

      await act(async () => root.unmount());
      await emitRecoverySignal("visibilitychange");
      await emitRecoverySignal("online");
      await advance(60_000 * 2);

      // 60초 점검 interval이나 리스너가 남아 있으면 closed 채널을 보고 새 채널을 만든다.
      expect(channels).toHaveLength(1);
      root = createRoot(container);
    });

    it("StrictMode에서도 복구 리스너가 중복되지 않아 유실 시 새 채널을 하나만 만든다", async () => {
      fetchCount.mockResolvedValue(60);
      const { supabase, channels } = createSupabase();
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
      expect(channels).toHaveLength(1);

      teardownSilently(channels[0]);
      await emitRecoverySignal("visibilitychange");

      expect(channels).toHaveLength(2);
    });
  });

  describe("Realtime 인증 갱신 후 구독", () => {
    const resolveAuth = (auth: ReturnType<typeof deferred<string | null>>, token: string | null) =>
      act(async () => auth.resolve(token));

    it("최초 구독은 인증 갱신이 끝나기 전에는 채널을 만들지 않고, 끝난 뒤 채널 하나만 구독한다", async () => {
      fetchCount.mockResolvedValue(60);
      const auth = deferred<string | null>();
      ensureFreshRealtimeAuthOnce.mockReturnValueOnce(auth.promise);
      const { supabase, channels } = createSupabase();

      await render(<CountSync supabase={supabase} userId="user-1" />);
      expect(ensureFreshRealtimeAuthOnce).toHaveBeenCalledWith(supabase);
      expect(supabase.channel).not.toHaveBeenCalled();

      await resolveAuth(auth, "access-token");
      expect(channels).toHaveLength(1);
      expect(channels[0].subscribe).toHaveBeenCalledTimes(1);
    });

    it("유실 채널 복구 중 인증 갱신을 기다리는 동안 이전 채널을 유지하고, 끝난 뒤 새 채널 구독 → 이전 채널 제거 순으로 교체한다", async () => {
      fetchCount.mockResolvedValue(60);
      const { supabase, channels } = createSupabase();
      await render(<CountSync supabase={supabase} userId="user-1" />);
      teardownSilently(channels[0]);
      const auth = deferred<string | null>();
      ensureFreshRealtimeAuthOnce.mockReturnValueOnce(auth.promise);

      await emitRecoverySignal("visibilitychange");
      expect(channels).toHaveLength(1);
      expect(supabase.removeChannel).not.toHaveBeenCalled();

      await resolveAuth(auth, "access-token");
      expect(channels).toHaveLength(2);
      expect(supabase.removeChannel).toHaveBeenCalledWith(channels[0]);
      expect(channels[1].subscribe.mock.invocationCallOrder[0]).toBeLessThan(
        supabase.removeChannel.mock.invocationCallOrder[0],
      );
    });

    it("인증 갱신을 기다리는 동안 여러 복구 신호가 겹쳐도 인증 확인과 새 채널은 한 번만 만든다", async () => {
      fetchCount.mockResolvedValue(60);
      const { supabase, channels } = createSupabase();
      await render(<CountSync supabase={supabase} userId="user-1" />);
      teardownSilently(channels[0]);
      ensureFreshRealtimeAuthOnce.mockClear();
      const auth = deferred<string | null>();
      ensureFreshRealtimeAuthOnce.mockReturnValueOnce(auth.promise);

      await emitRecoverySignal("visibilitychange");
      await emitRecoverySignal("online");
      await advance(60_000);
      expect(ensureFreshRealtimeAuthOnce).toHaveBeenCalledTimes(1);

      await resolveAuth(auth, "access-token");
      await emitRecoverySignal("online");

      expect(channels).toHaveLength(2);
      expect(supabase.removeChannel).toHaveBeenCalledTimes(1);
    });

    it("인증 갱신을 기다리는 동안 unmount 되면 끝난 뒤에도 채널을 만들지 않는다", async () => {
      fetchCount.mockResolvedValue(60);
      const auth = deferred<string | null>();
      ensureFreshRealtimeAuthOnce.mockReturnValueOnce(auth.promise);
      const { supabase } = createSupabase();
      await render(<CountSync supabase={supabase} userId="user-1" />);

      await act(async () => root.unmount());
      await resolveAuth(auth, "access-token");
      await advance(60_000 * 2);

      expect(supabase.channel).not.toHaveBeenCalled();
      expect(supabase.removeChannel).not.toHaveBeenCalled();
      root = createRoot(container);
    });

    it.each([
      ["null 반환", () => ensureFreshRealtimeAuthOnce.mockResolvedValueOnce(null)],
      ["예외", () => ensureFreshRealtimeAuthOnce.mockRejectedValueOnce(new Error("refresh"))],
    ])(
      "최초 인증 갱신이 실패(%s)하면 구독하지 않고 60초 안전망 조회를 유지하다가 다음 점검에서 다시 구독한다",
      async (_label, failAuth) => {
        fetchCount.mockResolvedValueOnce(60).mockResolvedValueOnce(61);
        failAuth();
        const { supabase, channels } = createSupabase();
        await render(<CountSync supabase={supabase} userId="user-1" />);
        await advance(0);

        expect(channels).toHaveLength(0);
        expect(count()).toBe(60);

        await advance(60_000);
        expect(count()).toBe(61);
        expect(channels).toHaveLength(1);
      },
    );

    it.each([
      ["null 반환", () => ensureFreshRealtimeAuthOnce.mockResolvedValueOnce(null)],
      ["예외", () => ensureFreshRealtimeAuthOnce.mockRejectedValueOnce(new Error("refresh"))],
    ])(
      "복구 중 인증 갱신이 실패(%s)하면 유실 채널을 그대로 두고 다음 복구 신호에 다시 시도한다",
      async (_label, failAuth) => {
        fetchCount.mockResolvedValue(60);
        const { supabase, channels } = createSupabase();
        await render(<CountSync supabase={supabase} userId="user-1" />);
        teardownSilently(channels[0]);
        failAuth();

        await emitRecoverySignal("visibilitychange");
        expect(channels).toHaveLength(1);
        expect(supabase.removeChannel).not.toHaveBeenCalled();

        await emitRecoverySignal("online");
        expect(channels).toHaveLength(2);
        expect(supabase.removeChannel).toHaveBeenCalledWith(channels[0]);
      },
    );

    it("인증 갱신을 기다리는 동안 사용자가 바뀌면 이전 사용자의 채널은 만들지 않고 새 사용자 채널 하나만 구독한다", async () => {
      fetchCount.mockResolvedValue(60);
      const firstAuth = deferred<string | null>();
      const secondAuth = deferred<string | null>();
      ensureFreshRealtimeAuthOnce
        .mockReturnValueOnce(firstAuth.promise)
        .mockReturnValueOnce(secondAuth.promise);
      const { supabase, channels } = createSupabase();

      await render(<CountSync supabase={supabase} userId="user-1" />);
      await render(<CountSync supabase={supabase} userId="user-2" />);
      await resolveAuth(secondAuth, "user-2-token");
      await resolveAuth(firstAuth, "user-1-token");

      expect(channels).toHaveLength(1);
      expect(supabase.removeChannel).not.toHaveBeenCalled();
    });
  });

  describe("백그라운드 탭의 Realtime 재조회", () => {
    const goBackground = () => act(async () => focusManager.setFocused(false));
    const goForeground = () => act(async () => focusManager.setFocused(true));

    it("백그라운드에서는 Realtime 변경에도 개수를 다시 조회하지 않고 채널 구독은 유지한다", async () => {
      fetchCount.mockResolvedValue(60);
      const { supabase, channels } = createSupabase();
      await render(<CountSync supabase={supabase} userId="user-1" />);
      channels[0].emitStatus("SUBSCRIBED");
      await advance(0);
      const callsBeforeBackground = fetchCount.mock.calls.length;

      await goBackground();
      channels[0].emitChange();
      await advance(5_000);

      expect(fetchCount).toHaveBeenCalledTimes(callsBeforeBackground);
      expect(channels).toHaveLength(1);
      expect(supabase.removeChannel).not.toHaveBeenCalled();
    });

    it("백그라운드 전환 직전에 예약된 throttle 재조회는 백그라운드에서 만료돼도 조회하지 않는다", async () => {
      fetchCount.mockResolvedValue(60);
      const { supabase, channels } = createSupabase();
      await render(<CountSync supabase={supabase} userId="user-1" />);
      await advance(0);
      channels[0].emitChange();
      await advance(0);
      // 간격 안의 이벤트로 2.5초 뒤 재조회를 예약해 둔다.
      channels[0].emitChange();
      const callsBeforeBackground = fetchCount.mock.calls.length;

      await goBackground();
      await advance(5_000);

      expect(fetchCount).toHaveBeenCalledTimes(callsBeforeBackground);
    });

    it("진행 중인 조회가 백그라운드에서 끝나면 이어지는 추가 재조회를 하지 않는다", async () => {
      fetchCount.mockResolvedValueOnce(60);
      const { supabase, channels } = createSupabase();
      await render(<CountSync supabase={supabase} userId="user-1" />);
      await advance(0);
      const slow = deferred<number>();
      fetchCount.mockReturnValueOnce(slow.promise);
      channels[0].emitChange();
      await advance(2_500);
      // 조회 중 이벤트는 끝난 뒤 한 번 더 조회하도록 예약된다.
      channels[0].emitChange();
      await advance(0);

      await goBackground();
      await act(async () => slow.resolve(61));
      await advance(5_000);

      expect(fetchCount).toHaveBeenCalledTimes(2);
      expect(count()).toBe(61);
    });

    it("백그라운드에서 SUBSCRIBED가 와도 조회하지 않고 유실 채널 복구는 계속한다", async () => {
      fetchCount.mockResolvedValue(60);
      const { supabase, channels } = createSupabase();
      await render(<CountSync supabase={supabase} userId="user-1" />);
      await advance(0);
      const callsBeforeBackground = fetchCount.mock.calls.length;

      await goBackground();
      channels[0].emitStatus("SUBSCRIBED");
      await advance(3_000);
      teardownSilently(channels[0]);
      await emitRecoverySignal("visibilitychange");
      channels[1].emitStatus("SUBSCRIBED");
      await advance(3_000);

      expect(channels).toHaveLength(2);
      expect(supabase.removeChannel).toHaveBeenCalledWith(channels[0]);
      expect(fetchCount).toHaveBeenCalledTimes(callsBeforeBackground);
    });

    it("백그라운드에서 여러 변경이 있어도 복귀 시 한 번만 조회해 최신 개수를 반영한다", async () => {
      fetchCount.mockResolvedValueOnce(60);
      const { supabase, channels } = createSupabase();
      await render(<CountSync supabase={supabase} userId="user-1" />);
      await advance(0);

      await goBackground();
      for (let index = 0; index < 3; index += 1) {
        channels[0].emitChange();
        await advance(1_000);
      }
      await advance(10_000);
      expect(fetchCount).toHaveBeenCalledTimes(1);

      fetchCount.mockResolvedValueOnce(63);
      await goForeground();
      await advance(10_000);

      expect(fetchCount).toHaveBeenCalledTimes(2);
      expect(count()).toBe(63);
    });

    it("복귀 뒤 Realtime 변경은 다시 2.5초 throttle에 따라 반영한다", async () => {
      fetchCount.mockResolvedValue(60);
      const { supabase, channels } = createSupabase();
      await render(<CountSync supabase={supabase} userId="user-1" />);
      await advance(0);
      await goBackground();
      channels[0].emitChange();
      await advance(5_000);
      await goForeground();
      await advance(0);
      const callsAfterReturn = fetchCount.mock.calls.length;

      channels[0].emitChange();
      await advance(500);
      expect(fetchCount).toHaveBeenCalledTimes(callsAfterReturn);

      await advance(2_000);
      expect(fetchCount).toHaveBeenCalledTimes(callsAfterReturn + 1);
    });

    it("실제 document.visibilityState 전환에서도 숨김 중 조회를 생략하고 복귀 시 최신 개수를 반영한다", async () => {
      const visibility = vi.spyOn(document, "visibilityState", "get");
      const setVisibility = (state: DocumentVisibilityState) =>
        act(async () => {
          visibility.mockReturnValue(state);
          document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
        });
      try {
        fetchCount.mockResolvedValueOnce(60);
        const { supabase, channels } = createSupabase();
        await render(<CountSync supabase={supabase} userId="user-1" />);
        await advance(0);

        await setVisibility("hidden");
        channels[0].emitChange();
        await advance(5_000);
        expect(fetchCount).toHaveBeenCalledTimes(1);

        fetchCount.mockResolvedValueOnce(62);
        await setVisibility("visible");
        await advance(0);
        expect(fetchCount).toHaveBeenCalledTimes(2);
        expect(count()).toBe(62);
      } finally {
        visibility.mockRestore();
      }
    });

    it("복귀 시 숨기기 전에 시작된 조회가 진행 중이면 끝난 뒤 다시 조회해 백그라운드 변경을 반영한다", async () => {
      fetchCount.mockResolvedValueOnce(60);
      const { supabase, channels } = createSupabase();
      await render(<CountSync supabase={supabase} userId="user-1" />);
      await advance(0);
      // 숨기기 전에 시작돼 백그라운드 변경 전의 DB를 읽은 조회다.
      const slow = deferred<number>();
      fetchCount.mockReturnValueOnce(slow.promise).mockResolvedValueOnce(62);
      channels[0].emitChange();
      await advance(0);

      await goBackground();
      channels[0].emitChange();
      await advance(3_000);
      await goForeground();
      await act(async () => slow.resolve(61));
      await advance(0);

      expect(fetchCount).toHaveBeenCalledTimes(3);
      expect(count()).toBe(62);
    });

    it("숨기기 전에 예약된 throttle 재조회와 복귀 동기화가 겹쳐도 한 번만 조회한다", async () => {
      fetchCount.mockResolvedValue(60);
      const { supabase, channels } = createSupabase();
      await render(<CountSync supabase={supabase} userId="user-1" />);
      await advance(0);
      channels[0].emitChange();
      await advance(0);
      channels[0].emitChange();
      const callsBeforeBackground = fetchCount.mock.calls.length;

      await advance(500);
      await goBackground();
      await advance(500);
      await goForeground();
      await advance(5_000);

      expect(fetchCount).toHaveBeenCalledTimes(callsBeforeBackground + 1);
    });

    it("전역 staleTime이 길어도 복귀 시 최신 개수를 다시 조회한다", async () => {
      queryClient = new QueryClient({
        defaultOptions: { queries: { retry: false, staleTime: Infinity } },
      });
      fetchCount.mockResolvedValueOnce(60);
      const { supabase, channels } = createSupabase();
      await render(<CountSync supabase={supabase} userId="user-1" />);
      await advance(0);

      await goBackground();
      channels[0].emitChange();
      await advance(3_000);
      fetchCount.mockResolvedValueOnce(64);
      await goForeground();
      await advance(0);

      expect(fetchCount).toHaveBeenCalledTimes(2);
      expect(count()).toBe(64);
    });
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
