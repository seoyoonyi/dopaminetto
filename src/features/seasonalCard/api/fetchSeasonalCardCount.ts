import type { SupabaseClient } from "@supabase/supabase-js";

/** 트리 뱃지용으로 목록 "전체" 탭과 같은 기준(크리스마스·신년 합산)의 개수만 본문 없이 조회한다. */
export async function fetchSeasonalCardCount(supabase: SupabaseClient): Promise<number> {
  const { count, error } = await supabase
    .from("seasonal_cards")
    .select("id", { count: "exact", head: true })
    .in("event_type", ["christmas", "newyear"]);

  if (error) throw error;
  return count ?? 0;
}
