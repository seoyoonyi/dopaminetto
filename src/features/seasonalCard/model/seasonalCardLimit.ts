// seasonal_cards 등록 제한(#259, 이벤트 마감 #268)의 거부 코드와 사용자 안내 문구를 매핑한다.
// Map 조회라 "toString" 같은 prototype 키를 제한 코드로 오인하지 않는다.
const SEASONAL_CARD_LIMIT_MESSAGES = new Map([
  ["CARD_GLOBAL_LIMIT", "카드 작성이 마감되었어요."],
  ["CARD_EVENT_CLOSED", "이 이벤트의 카드 작성이 마감되었어요."],
  ["CARD_EVENT_LIMIT", "이 이벤트에서 작성할 수 있는 카드 수를 모두 사용했어요."],
  ["CARD_RATE_LIMIT", "잠시 후 다시 써 주세요."],
]);

const SEASONAL_CARD_LIMIT_CHECK_FAILED_MESSAGE =
  "작성 가능 여부를 확인하지 못했어요. 잠시 후 다시 시도해 주세요.";

export type SeasonalCardLimitReason =
  | "CARD_GLOBAL_LIMIT"
  | "CARD_EVENT_CLOSED"
  | "CARD_EVENT_LIMIT"
  | "CARD_RATE_LIMIT";

/** 작성 가능 여부 조회 RPC 결과. reason이 null이면 작성할 수 있다. */
export interface SeasonalCardLimitStatus<TReason extends string = SeasonalCardLimitReason> {
  reason: TReason | null;
  retryAfterMs: number;
}

/**
 * 화면이 쓰는 조회 상태. 조회 중·실패는 작성할 수 없는 상태로 본다.
 * availableAt은 performance.now() 기준 작성 가능 시점이라 PC 시계 변경이나 캐시 재사용에 영향받지 않는다.
 */
export type SeasonalCardLimitState<TReason extends string = SeasonalCardLimitReason> =
  | { status: "pending" }
  | { status: "error" }
  | { status: "ready"; reason: TReason | null; availableAt: number };

export function isSeasonalCardLimitReason(value: unknown): value is SeasonalCardLimitReason {
  return typeof value === "string" && SEASONAL_CARD_LIMIT_MESSAGES.has(value);
}

export function getSeasonalCardLimitReason(error: unknown): SeasonalCardLimitReason | null {
  if (typeof error !== "object" || error === null || !("message" in error)) return null;
  const { message } = error;
  return isSeasonalCardLimitReason(message) ? message : null;
}

export function getSeasonalCardLimitMessage(error: unknown): string | null {
  const reason = getSeasonalCardLimitReason(error);
  return reason ? (SEASONAL_CARD_LIMIT_MESSAGES.get(reason) ?? null) : null;
}

export function getSeasonalCardRetryMessage(seconds: number) {
  return `${seconds}초 뒤에 다시 쓸 수 있어요.`;
}

/**
 * 작성하기 버튼과 등록 버튼을 막는 제한과 안내 문구를 구한다. state가 없으면 상태 조회를 쓰지 않는 화면이다.
 * 작성 간격은 작성 화면의 남은 시간으로 처리하므로 여기서는 막지 않는다.
 */
export function getSeasonalCardWriteBlock(state: SeasonalCardLimitState | undefined): {
  isBlocked: boolean;
  message: string | null;
} {
  if (!state) return { isBlocked: false, message: null };
  if (state.status === "pending") return { isBlocked: true, message: null };
  if (state.status === "error") {
    return { isBlocked: true, message: SEASONAL_CARD_LIMIT_CHECK_FAILED_MESSAGE };
  }
  if (state.reason !== null && state.reason !== "CARD_RATE_LIMIT") {
    return { isBlocked: true, message: SEASONAL_CARD_LIMIT_MESSAGES.get(state.reason) ?? null };
  }
  return { isBlocked: false, message: null };
}
