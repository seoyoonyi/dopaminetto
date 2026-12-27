import type { SupabaseClient } from "@supabase/supabase-js";

import { SEASONAL_CARD_PAGE_SIZE } from "../model/seasonalCard";
import type { SeasonalCard, SeasonalCardEventType } from "../model/seasonalCard";

export async function fetchSeasonalCards(
  supabase: SupabaseClient,
  eventType: SeasonalCardEventType | "all",
  page: number,
) {
  const start = Math.max(0, page - 1) * SEASONAL_CARD_PAGE_SIZE;
  const { data, error, count } = await supabase
    .from("seasonal_cards")
    .select("id, created_at, nickname, content, event_type, user_id", { count: "exact" })
    .in("event_type", eventType === "all" ? ["christmas", "newyear"] : [eventType])
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(start, start + SEASONAL_CARD_PAGE_SIZE - 1);

  if (error) throw error;
  return { cards: (data ?? []) as SeasonalCard[], totalCount: count ?? 0 };
}
