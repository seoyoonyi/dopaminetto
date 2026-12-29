import { NEW_YEAR_WISH_CARD_THEME } from "./seasonalCard";
import type { SeasonalCardPresentation } from "./seasonalCard";

export const NEW_YEAR_WISH_CARD_DESIGN: SeasonalCardPresentation = {
  eventName: "새해 소원",
  menuImage: "/assets/images/newyear-card-menu-tree.webp",
  menuImageWidth: 372,
  menuImageHeight: 512,
  menuDescription: "새해에 이루고 싶은 소원을 카드에 담아보세요.",
  theme: NEW_YEAR_WISH_CARD_THEME,
  video: "/assets/media/wish_card_A.mp4",
  videoLoop: false,
  greeting: {
    year: {
      src: "/assets/images/new_year_2027.svg",
      width: 69,
      height: 21,
      alt: "2027",
    },
    message: {
      src: "/assets/images/new_year_greeting_text.svg",
      width: 536,
      height: 71,
      alt: "새해 복 많이 받으세요",
    },
  },
  image: "/assets/images/wish_card_A.png",
  previewLabel: "새해 소원 카드 미리보기",
  messagePlaceholder: "도파민또에서 소원을 빌어보세요. ✨",
  completionImage: "/assets/images/newyear-card-complete-sheep.webp",
  completionImageWidth: 500,
  completionImageHeight: 512,
  completionTitle: "소원을 남겼어요!",
  completionDescription: "새해 소원이 따뜻한 마음과 함께 트리에 담겼어요.",
} as const;
