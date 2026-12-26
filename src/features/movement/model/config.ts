import { Position } from "./types";

export {
  CHARACTER_ACTION_CONFIGS,
  CHARACTER_CONFIGS,
  CHARACTER_OPTIONS,
  DEFAULT_CHARACTER_ID,
  getCharacterConfig,
  resolveCharacterId,
} from "@/shared/constants";
export type { CharacterConfig, CharacterId } from "@/shared/types";

export const GAME_CONFIG = {
  WIDTH: 800,
  HEIGHT: 600,
  CAMERA_ZOOM: 1,
} as const;

export interface SeasonalTreeConfig {
  eventType: "christmas" | "newyear";
  decorationUrl: string;
  cardUrl: string;
  countIconUrl: string;
  countTextColor: string;
  hoverText: string;
}

export const CHRISTMAS_TREE_CONFIG: SeasonalTreeConfig = {
  eventType: "christmas",
  decorationUrl: "/assets/images/christmas-tree-decoration.png",
  cardUrl: "/assets/images/christmas-tree-card.png",
  countIconUrl: "/assets/images/christmas-tree-card-count-icon.png",
  countTextColor: "#fff8e7",
  hoverText: "트리를 클릭하고\n❤️ 크리스마스 카드를 남겨보세요!",
};

export const NEW_YEAR_TREE_CONFIG: SeasonalTreeConfig = {
  eventType: "newyear",
  decorationUrl: "/assets/images/newyear-tree-decoration.png",
  cardUrl: "/assets/images/newyear-tree-card.png",
  countIconUrl: "/assets/images/newyear-tree-card-count-icon.png",
  countTextColor: "#92532c",
  hoverText: "트리를 클릭하고\n✨ 새해 소원 카드를 남겨보세요!",
};

export const INITIAL_POSITION: Position = {
  x: 0,
  y: 0,
};
