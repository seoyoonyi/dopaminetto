import type { SupabaseClient } from "@supabase/supabase-js";

/** 갤러리 totalCount와 같은 기준(event_type = christmas)으로 카드 본문 없이 개수만 조회한다. */
export async function fetchChristmasCardCount(supabase: SupabaseClient): Promise<number> {
  const { count, error } = await supabase
    .from("seasonal_cards")
    .select("id", { count: "exact", head: true })
    .eq("event_type", "christmas");

  if (error) throw error;
  return count ?? 0;
}
