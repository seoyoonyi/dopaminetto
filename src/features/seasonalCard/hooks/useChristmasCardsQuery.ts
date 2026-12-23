import { keepPreviousData, useQuery } from "@tanstack/react-query";

import type { SeasonalCardPage } from "../model/seasonalCard";

export function useChristmasCardsQuery(
  loadCards: (page: number) => Promise<SeasonalCardPage>,
  page: number,
) {
  return useQuery({
    queryKey: ["christmasCards", page],
    queryFn: () => loadCards(page),
    placeholderData: keepPreviousData,
    retry: false,
  });
}
