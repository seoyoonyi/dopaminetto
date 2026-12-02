import { describe, expect, it } from "vitest";

import { formatDateTimeWithoutSeconds, formatShortDate } from "./datetimeUtils";

// 시간대 없는 ISO 문자열은 로컬 시각으로 해석되므로 실행 환경 시간대와 무관하게 검증된다.
const createdAt = "2026-11-30T19:21:58";

describe("크리스마스 카드 날짜 포맷", () => {
  it("목록용은 날짜만 표시한다", () => {
    expect(formatShortDate(createdAt)).toBe("2026년 11월 30일");
  });

  it("상세용은 한글 날짜와 오전·오후 시각을 초 없이 표시한다", () => {
    expect(formatDateTimeWithoutSeconds(createdAt)).toBe("2026년 11월 30일 오후 7:21");
    expect(formatDateTimeWithoutSeconds("2026-11-30T09:05:00")).toBe("2026년 11월 30일 오전 9:05");
  });
});
