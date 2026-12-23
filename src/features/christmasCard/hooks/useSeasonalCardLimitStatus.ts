import { useQuery } from "@tanstack/react-query";
import type { QueryKey } from "@tanstack/react-query";

/** 조회 실패 상태에서만 이 간격으로 다시 조회한다. */
const SEASONAL_CARD_LIMIT_STATUS_ERROR_REFETCH_MS = 10_000;

export interface SeasonalCardLimitStatus<TReason extends string> {
  reason: TReason | null;
  retryAfterMs: number;
}

export type SeasonalCardLimitState<TReason extends string> =
  | { status: "pending" }
  | { status: "error" }
  | { status: "ready"; reason: TReason | null; availableAt: number };

/**
 * 다이얼로그가 열려 있는 동안 작성 가능 여부를 조회한다.
 * 열 때(staleTime 0), 창 포커스 복귀, 작성 성공 무효화, 저장 거부 시 refetch로만 다시 조회한다.
 * loadStatus가 없으면 상태 조회를 쓰지 않는 화면으로 보고 state를 undefined로 둔다.
 */
export function useSeasonalCardLimitStatus<TReason extends string>(
  loadStatus: (() => Promise<SeasonalCardLimitStatus<TReason>>) | undefined,
  queryKey: QueryKey,
  open: boolean,
) {
  const query = useQuery({
    queryKey,
    queryFn: async () => {
      const status = await loadStatus!();
      // 남은 시간이 아니라 응답 받은 순간 기준의 작성 가능 시점을 저장한다.
      // 캐시를 다시 보여 줘도 카운트다운이 처음부터 시작되지 않고, 단조 시계라 PC 시계 변경에 영향받지 않는다.
      return { reason: status.reason, availableAt: performance.now() + status.retryAfterMs };
    },
    enabled: open && Boolean(loadStatus),
    // 백그라운드 탭에서는 멈춘다(refetchIntervalInBackground 기본값 false).
    refetchInterval: (current) =>
      current.state.status === "error" ? SEASONAL_CARD_LIMIT_STATUS_ERROR_REFETCH_MS : false,
  });

  const state: SeasonalCardLimitState<TReason> | undefined = !loadStatus
    ? undefined
    : query.isError
      ? { status: "error" }
      : query.data
        ? { status: "ready", ...query.data }
        : { status: "pending" };

  return { state, refetch: query.refetch };
}
