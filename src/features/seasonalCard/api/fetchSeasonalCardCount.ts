import type { SupabaseClient } from "@supabase/supabase-js";

import type { SeasonalCardEventType } from "../model/seasonalCard";

/** 갤러리와 같은 이벤트 기준으로 카드 본문 없이 개수만 조회한다. */
export async function fetchSeasonalCardCount(
  supabase: SupabaseClient,
  eventType: SeasonalCardEventType,
): Promise<number> {
  const { count, error } = await supabase
    .from("seasonal_cards")
    .select("id", { count: "exact", head: true })
    .eq("event_type", eventType);

  if (error) throw error;
  return count ?? 0;
}
