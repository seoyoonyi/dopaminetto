import { createClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";

import { fetchSeasonalCardCount } from "./fetchSeasonalCardCount";

function setup(response: Response) {
  const fetch = vi.fn().mockResolvedValue(response);
  const client = createClient("https://example.test", "test-key", {
    global: { fetch },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return { client, fetch };
}

describe("fetchSeasonalCardCount", () => {
  it("크리스마스 카드만 본문 없이 정확한 개수로 조회한다", async () => {
    const { client, fetch } = setup(
      new Response(null, { status: 200, headers: { "Content-Range": "*/60" } }),
    );

    await expect(fetchSeasonalCardCount(client, "christmas")).resolves.toBe(60);
    const [url, options] = fetch.mock.calls[0];
    expect(String(url)).toContain("/rest/v1/seasonal_cards?");
    expect(String(url)).toContain("event_type=eq.christmas");
    expect(options.method).toBe("HEAD");
    expect(new Headers(options.headers).get("Prefer")).toContain("count=exact");
  });

  it("등록된 카드가 없으면 0을 반환한다", async () => {
    const { client } = setup(
      new Response(null, { status: 200, headers: { "Content-Range": "*/0" } }),
    );

    await expect(fetchSeasonalCardCount(client, "christmas")).resolves.toBe(0);
  });

  it("newyear 카운트는 christmas 카드와 분리해 조회한다", async () => {
    const { client, fetch } = setup(
      new Response(null, { status: 200, headers: { "Content-Range": "*/4" } }),
    );
    await expect(fetchSeasonalCardCount(client, "newyear")).resolves.toBe(4);
    expect(String(fetch.mock.calls[0][0])).toContain("event_type=eq.newyear");
  });

  it("조회 오류를 0으로 바꾸지 않고 호출자에게 전달한다", async () => {
    const { client } = setup(new Response(null, { status: 403, statusText: "Forbidden" }));

    await expect(fetchSeasonalCardCount(client, "christmas")).rejects.toBeTruthy();
  });
});
