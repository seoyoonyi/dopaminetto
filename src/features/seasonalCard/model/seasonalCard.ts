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

export interface SeasonalCardTheme {
  cardBackgroundImage: string;
  accent: string;
  accentHover: string;
  text: string;
  textStrong: string;
  textSecondary: string;
}

export const DEFAULT_SEASONAL_CARD_THEME: SeasonalCardTheme = {
  cardBackgroundImage: "/assets/images/christmas_card_bg.webp",
  accent: "#c62026",
  accentHover: "#a81b20",
  text: "#63322d",
  textStrong: "#5a2a14",
  textSecondary: "#713b20",
};

export interface SeasonalCardPresentation {
  eventName: string;
  menuImage: string;
  menuDescription: string;
  theme?: Partial<SeasonalCardTheme>;
  image: string;
  video: string;
  previewLabel: string;
  messagePlaceholder: string;
  completionImage: string;
  completionTitle: string;
  completionDescription: string;
}
