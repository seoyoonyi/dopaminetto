import { cn } from "@/lib/utils";

// 시즌 카드의 주요/보조 버튼 스타일
// 버튼 너비는 w-32로 통일하고, 가장 긴 라벨(카드 작성하기)이 들어가도록 좌우 패딩을 px-2로 줄인다.
const primary =
  "h-12 cursor-pointer gap-1.5 rounded-lg border px-2 has-[>svg]:px-2 border-transparent bg-[var(--seasonal-card-accent)] text-[13px] font-bold text-white shadow-xs hover:bg-[var(--seasonal-card-accent-hover)] focus-visible:border-transparent focus-visible:ring-2 focus-visible:ring-[#dda65a] focus-visible:ring-offset-2 focus-visible:ring-offset-[#fff8ee]";
const secondary =
  "h-12 cursor-pointer gap-1.5 rounded-lg border px-2 has-[>svg]:px-2 border-[var(--seasonal-card-text-secondary)] bg-[#fff8ee] text-[13px] font-bold text-[var(--seasonal-card-text-secondary)] shadow-xs hover:bg-[#f7e7cf] hover:text-[var(--seasonal-card-text-strong)] focus-visible:border-[var(--seasonal-card-text-secondary)] focus-visible:ring-2 focus-visible:ring-[#dda65a] focus-visible:ring-offset-2 focus-visible:ring-offset-[#fff8ee]";
const primaryDisabled =
  "disabled:cursor-not-allowed disabled:bg-[#e8dcdc] disabled:text-[#8c7b7b] disabled:opacity-100";
const newYearPrimaryColor = "bg-[#c62026] hover:bg-[#a81b20]";
const newYearSecondary = cn(secondary, "bg-[#fff1f1] hover:bg-[#f8e2e6]");

export const seasonalCardButtonClassNames = { primary, secondary };
export const newYearSeasonalCardButtonClassNames = {
  primary: cn(primary, newYearPrimaryColor, primaryDisabled),
  primaryColor: newYearPrimaryColor,
  primaryDisabled,
  secondary: newYearSecondary,
};
