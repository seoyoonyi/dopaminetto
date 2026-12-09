// seasonal_cards 등록 제한 트리거(#259)가 반환하는 예외 메시지와 사용자 안내 문구를 매핑한다.
const CHRISTMAS_CARD_LIMIT_MESSAGES = new Map([
  ["CARD_GLOBAL_LIMIT", "카드 작성이 마감되었어요."],
  ["CARD_EVENT_LIMIT", "카드는 한 사람당 5장까지 쓸 수 있어요."],
  ["CARD_RATE_LIMIT", "30초 뒤에 다시 써 주세요."],
]);

export function getChristmasCardLimitMessage(error: unknown): string | null {
  if (typeof error !== "object" || error === null || !("message" in error)) return null;
  const { message } = error;
  return typeof message === "string" ? (CHRISTMAS_CARD_LIMIT_MESSAGES.get(message) ?? null) : null;
}
