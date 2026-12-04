// @vitest-environment jsdom
import { useChristmasCardCountStore } from "@/shared/store/useChristmasCardCountStore";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { act } from "react";
import { type Root, createRoot } from "react-dom/client";

import { useChristmasCardCountSync } from "./useChristmasCardCountSync";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let container: HTMLDivElement;
let queryClient: QueryClient;

function CountSync({ loadCount, enabled }: { loadCount: () => Promise<number>; enabled: boolean }) {
  useChristmasCardCountSync(loadCount, enabled);
  return null;
}

async function render(loadCount: () => Promise<number>, enabled = true) {
  await act(async () =>
    root.render(
      <QueryClientProvider client={queryClient}>
        <CountSync loadCount={loadCount} enabled={enabled} />
      </QueryClientProvider>,
    ),
  );
}

const settle = async () => act(async () => new Promise((resolve) => setTimeout(resolve, 10)));

beforeEach(() => {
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
});

describe("useChristmasCardCountSync", () => {
  it("인증 사용자 확인 전에는 조회하지 않고 개수를 null로 둔다", async () => {
    const loadCount = vi.fn().mockResolvedValue(60);

    await render(loadCount, false);
    await settle();

    expect(loadCount).not.toHaveBeenCalled();
    expect(useChristmasCardCountStore.getState().count).toBeNull();
  });

  it("조회한 개수를 스토어에 반영하고 카드 작성 성공 시의 christmasCards 무효화로 다시 조회한다", async () => {
    const loadCount = vi.fn().mockResolvedValueOnce(60).mockResolvedValueOnce(61);

    await render(loadCount);
    await settle();
    expect(useChristmasCardCountStore.getState().count).toBe(60);

    await act(async () => queryClient.invalidateQueries({ queryKey: ["christmasCards"] }));
    await settle();

    expect(loadCount).toHaveBeenCalledTimes(2);
    expect(useChristmasCardCountStore.getState().count).toBe(61);
  });

  it("재조회가 실패하면 마지막으로 정상 조회된 개수를 유지한다", async () => {
    const loadCount = vi.fn().mockResolvedValueOnce(60).mockRejectedValueOnce(new Error("network"));

    await render(loadCount);
    await settle();
    await act(async () => queryClient.invalidateQueries({ queryKey: ["christmasCards"] }));
    await settle();

    expect(loadCount).toHaveBeenCalledTimes(2);
    expect(useChristmasCardCountStore.getState().count).toBe(60);
  });
});
