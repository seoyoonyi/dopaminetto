export type SeasonalCardEventType = "christmas" | "newyear";

export interface SeasonalCard {
  id: number;
  created_at: string;
  nickname: string;
  content: string;
  event_type: SeasonalCardEventType;
  user_id: string | null;
}

export const SEASONAL_CARD_PAGE_SIZE = 6;

export interface SeasonalCardPage {
  cards: SeasonalCard[];
  totalCount: number;
}

export interface SeasonalCardPresentation {
  eventName: string;
  menuImage: string;
  menuDescription: string;
  image: string;
  video: string;
  previewLabel: string;
  messagePlaceholder: string;
  completionImage: string;
  completionTitle: string;
  completionDescription: string;
}
