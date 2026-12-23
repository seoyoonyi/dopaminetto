import { keepPreviousData, useQuery } from "@tanstack/react-query";

import type { SeasonalCardEventType, SeasonalCardPage } from "../model/seasonalCard";

export function useSeasonalCardsQuery(
  loadCards: (page: number) => Promise<SeasonalCardPage>,
  eventType: SeasonalCardEventType,
  page: number,
) {
  return useQuery({
    queryKey: ["seasonalCards", eventType, page],
    queryFn: () => loadCards(page),
    placeholderData: keepPreviousData,
    retry: false,
  });
}
