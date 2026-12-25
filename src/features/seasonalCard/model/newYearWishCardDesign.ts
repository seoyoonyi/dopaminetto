import { NEW_YEAR_WISH_CARD_THEME } from "./seasonalCard";
import type { SeasonalCardPresentation } from "./seasonalCard";

export const NEW_YEAR_WISH_CARD_DESIGN: SeasonalCardPresentation = {
  eventName: "새해 소원",
  menuImage: "/assets/images/wish_card_A.png",
  menuImageWidth: 1671,
  menuImageHeight: 941,
  menuImageFit: "contain",
  menuDescription: "새해에 이루고 싶은 소원을 카드에 담아보세요.",
  theme: NEW_YEAR_WISH_CARD_THEME,
  video: "/assets/media/wish_card_A.mp4",
  image: "/assets/images/wish_card_A.png",
  previewLabel: "새해 소원 카드 미리보기",
  messagePlaceholder: "도파민또에서 소원을 빌어보세요. ✨",
  completionImage: "/assets/images/wish_card_A.png",
  completionTitle: "소원을 남겼어요!",
  completionDescription: "새해 소원이 따뜻한 마음과 함께 트리에 담겼어요.",
} as const;
