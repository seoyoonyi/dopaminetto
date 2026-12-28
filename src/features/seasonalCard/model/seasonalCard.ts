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
  paper: string;
  paperSecondary: string;
  paperHover: string;
  paperLine: string;
}

export const DEFAULT_SEASONAL_CARD_THEME: SeasonalCardTheme = {
  cardBackgroundImage: "/assets/images/christmas_card_bg.webp",
  accent: "#c62026",
  accentHover: "#a81b20",
  text: "#63322d",
  textStrong: "#5a2a14",
  textSecondary: "#713b20",
  paper: "#fff8ee",
  paperSecondary: "#fbefdc",
  paperHover: "#f7e7cf",
  paperLine: "rgb(165 107 72 / 35%)",
};

export const NEW_YEAR_WISH_CARD_THEME: Partial<SeasonalCardTheme> = {
  cardBackgroundImage: "/assets/images/wish_card_A.png",
  accent: "#df858b",
  accentHover: "#c96f77",
  text: "#754b4b",
  textStrong: "#643d34",
  textSecondary: "#895a50",
  paper: "#fff1f1",
  paperSecondary: "#f8e2e6",
  paperHover: "#f8e2e6",
  paperLine: "rgb(190 125 128 / 34%)",
};

export interface SeasonalCardPresentation {
  eventName: string;
  menuImage: string;
  menuImageWidth: number;
  menuImageHeight: number;
  menuDescription: string;
  theme?: Partial<SeasonalCardTheme>;
  image: string;
  video: string;
  videoLoop?: boolean;
  greeting?: {
    year: {
      src: string;
      width: number;
      height: number;
      alt: string;
    };
    message: {
      src: string;
      width: number;
      height: number;
      alt: string;
    };
  };
  previewLabel: string;
  messagePlaceholder: string;
  completionImage: string;
  completionImageWidth: number;
  completionImageHeight: number;
  completionTitle: string;
  completionDescription: string;
}
