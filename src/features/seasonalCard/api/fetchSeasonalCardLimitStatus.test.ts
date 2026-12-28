import { ensureAnonymousSession } from "@/shared/lib/auth/ensureAnonymousSession";
import { createClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { fetchSeasonalCardLimitStatus } from "./fetchSeasonalCardLimitStatus";

vi.mock("@/shared/lib/auth/ensureAnonymousSession", () => ({
  ensureAnonymousSession: vi.fn().mockResolvedValue(undefined),
}));

beforeEach(() => {
  vi.mocked(ensureAnonymousSession).mockReset().mockResolvedValue(undefined);
});

function setup(status: number, body: unknown) {
  const fetch = vi.fn().mockResolvedValue(
    new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    }),
  );
  const client = createClient("https://example.test", "test-key", {
    global: { fetch },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });

  return { client, fetch };
}

describe("fetchSeasonalCardLimitStatus", () => {
  it("현재 사용자 기준 RPC를 christmas 이벤트로만 호출하고 user_id를 넘기지 않는다", async () => {
    const { client, fetch } = setup(200, { reason: null, retry_after_ms: null });

    await expect(fetchSeasonalCardLimitStatus(client, "christmas")).resolves.toEqual({
      reason: null,
      retryAfterMs: 0,
    });

    const [url, options] = fetch.mock.calls[0];
    expect(String(url)).toContain("/rest/v1/rpc/get_seasonal_card_limit_status");
    expect(options.method).toBe("POST");
    expect(JSON.parse(options.body)).toEqual({ p_event_type: "christmas" });
    expect(ensureAnonymousSession).toHaveBeenCalledWith(client);
  });

  it("newyear event_type을 제한 상태 RPC에 전달한다", async () => {
    const { client, fetch } = setup(200, { reason: null, retry_after_ms: null });
    await fetchSeasonalCardLimitStatus(client, "newyear");
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ p_event_type: "newyear" });
  });

  it.each([
    [
      { reason: "CARD_RATE_LIMIT", retry_after_ms: 7321 },
      { reason: "CARD_RATE_LIMIT", retryAfterMs: 7321 },
    ],
    [
      { reason: "CARD_EVENT_LIMIT", retry_after_ms: null },
      { reason: "CARD_EVENT_LIMIT", retryAfterMs: 0 },
    ],
    [
      { reason: "CARD_GLOBAL_LIMIT", retry_after_ms: null },
      { reason: "CARD_GLOBAL_LIMIT", retryAfterMs: 0 },
    ],
    [
      { reason: "CARD_EVENT_CLOSED", retry_after_ms: null },
      { reason: "CARD_EVENT_CLOSED", retryAfterMs: 0 },
    ],
  ])("제한 사유와 남은 시간을 변환한다: %o", async (body, expected) => {
    const { client } = setup(200, body);

    await expect(fetchSeasonalCardLimitStatus(client, "christmas")).resolves.toEqual(expected);
  });

  it.each(["CARD_UNKNOWN", "toString", ""])(
    "알 수 없는 제한 사유(%s)는 작성 가능으로 바꾸지 않고 오류로 전달한다",
    async (reason) => {
      const { client } = setup(200, { reason, retry_after_ms: null });

      await expect(fetchSeasonalCardLimitStatus(client, "christmas")).rejects.toThrow(
        "카드 작성 가능 여부를 확인하지 못했어요.",
      );
    },
  );

  it("RPC 오류를 호출자에게 전달한다", async () => {
    const { client } = setup(400, {
      code: "P0001",
      message: "CARD_LIMIT_NO_USER",
      details: null,
      hint: null,
    });

    await expect(fetchSeasonalCardLimitStatus(client, "christmas")).rejects.toMatchObject({
      message: "CARD_LIMIT_NO_USER",
    });
  });

  it("익명 세션 준비에 실패하면 조회하지 않는다", async () => {
    const { client, fetch } = setup(200, { reason: null, retry_after_ms: null });
    vi.mocked(ensureAnonymousSession).mockRejectedValueOnce(new Error("session failed"));

    await expect(fetchSeasonalCardLimitStatus(client, "christmas")).rejects.toThrow(
      "session failed",
    );
    expect(fetch).not.toHaveBeenCalled();
  });
});
