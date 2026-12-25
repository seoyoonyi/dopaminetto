import { createClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";

import { fetchSeasonalCards } from "./fetchSeasonalCards";

describe("fetchSeasonalCards", () => {
  it("최신 크리스마스 카드 6장을 페이지 단위로 조회한다", async () => {
    const rows = Array.from({ length: 2 }, (_, index) => ({
      id: index + 7,
      created_at: "2026-11-04T00:00:00Z",
      nickname: `QA_${index}`,
      content: "따뜻한 하루 되세요",
      event_type: "christmas",
      user_id: index === 0 ? null : "user-id",
    }));
    const fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(rows), {
        status: 200,
        headers: { "Content-Range": "6-7/8", "Content-Type": "application/json" },
      }),
    );
    const client = createClient("https://example.test", "test-key", {
      global: { fetch },
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });

    await expect(fetchSeasonalCards(client, "christmas", 2)).resolves.toEqual({
      cards: rows,
      totalCount: 8,
    });
    const [url] = fetch.mock.calls[0];
    expect(new URL(String(url)).searchParams.get("event_type")).toBe("in.(christmas)");
    expect(new URL(String(url)).searchParams.get("order")).toBe("created_at.desc,id.desc");
    expect(new URL(String(url)).searchParams.get("offset")).toBe("6");
    expect(new URL(String(url)).searchParams.get("limit")).toBe("6");
  });

  it("요청한 이벤트 타입만 조회한다", async () => {
    const fetch = vi.fn().mockResolvedValue(
      new Response("[]", {
        status: 200,
        headers: { "Content-Range": "*/0", "Content-Type": "application/json" },
      }),
    );
    const client = createClient("https://example.test", "test-key", {
      global: { fetch },
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });

    await fetchSeasonalCards(client, "newyear", 1);
    expect(new URL(String(fetch.mock.calls[0][0])).searchParams.get("event_type")).toBe(
      "in.(newyear)",
    );
  });

  it("전체 보기는 두 이벤트 카드를 함께 조회한다", async () => {
    const fetch = vi.fn().mockResolvedValue(
      new Response("[]", {
        status: 200,
        headers: { "Content-Range": "*/0", "Content-Type": "application/json" },
      }),
    );
    const client = createClient("https://example.test", "test-key", {
      global: { fetch },
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });

    await fetchSeasonalCards(client, "all", 1);
    expect(new URL(String(fetch.mock.calls[0][0])).searchParams.get("event_type")).toBe(
      "in.(christmas,newyear)",
    );
  });

  it("조회 오류를 호출자에게 전달한다", async () => {
    const fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ code: "42501", message: "denied" }), {
        status: 403,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const client = createClient("https://example.test", "test-key", {
      global: { fetch },
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });

    await expect(fetchSeasonalCards(client, "christmas", 1)).rejects.toMatchObject({
      code: "42501",
    });
  });
});
