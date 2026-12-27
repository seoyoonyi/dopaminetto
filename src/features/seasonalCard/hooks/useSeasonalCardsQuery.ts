import { keepPreviousData, useQuery } from "@tanstack/react-query";

import type { SeasonalCardEventType, SeasonalCardPage } from "../model/seasonalCard";

export function useSeasonalCardsQuery(
  loadCards: (eventType: SeasonalCardEventType | "all", page: number) => Promise<SeasonalCardPage>,
  eventType: SeasonalCardEventType | "all",
  page: number,
) {
  return useQuery({
    queryKey: ["seasonalCards", eventType, page],
    queryFn: () => loadCards(eventType, page),
    placeholderData: keepPreviousData,
    retry: false,
  });
}
