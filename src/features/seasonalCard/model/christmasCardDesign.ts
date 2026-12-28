import type { SeasonalCardPresentation } from "./seasonalCard";

export const CHRISTMAS_CARD_DESIGN: SeasonalCardPresentation = {
  eventName: "크리스마스",
  menuImage: "/assets/images/christmas_card_A.png",
  menuImageWidth: 1672,
  menuImageHeight: 941,
  menuDescription: "함께한 한 해의 추억을 카드에 남겨보세요.",
  video: "/assets/media/christmas_card_A.mp4",
  image: "/assets/images/christmas_card_A.png",
  previewLabel: "크리스마스 카드 미리보기",
  messagePlaceholder: "도파민또에 남기고 싶은 이야기를 담아보세요. 🎄",
  completionImage: "/assets/images/christmas_card_A.png",
  completionImageWidth: 1672,
  completionImageHeight: 941,
  completionTitle: "카드를 남겼어요!",
  completionDescription: "따뜻한 마음이 크리스마스트리에 담겼어요.",
} as const;
