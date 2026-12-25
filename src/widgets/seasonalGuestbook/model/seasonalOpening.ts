import type { SeasonalCardEventType } from "@/features/seasonalCard";

export function getOpeningViewedKey(event: SeasonalCardEventType, season: number, userId: string) {
  return `dopaminetto:seasonal-opening:${event}:${season}:${userId}`;
}
