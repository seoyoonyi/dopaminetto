import { useQuery } from "@tanstack/react-query";

import type {
  ChristmasCardLimitState,
  ChristmasCardLimitStatus,
} from "../model/christmasCardLimit";

/** 작성 성공 시 위젯의 ["christmasCards"] 무효화에 함께 재조회되도록 갤러리 키 아래에 둔다. */
const CHRISTMAS_CARD_LIMIT_STATUS_QUERY_KEY = ["christmasCards", "limitStatus"];
/** 조회 실패 상태에서만 이 간격으로 다시 조회한다. */
const CHRISTMAS_CARD_LIMIT_STATUS_ERROR_REFETCH_MS = 10_000;

/**
 * 다이얼로그가 열려 있는 동안 작성 가능 여부를 조회한다.
 * 열 때(staleTime 0), 창 포커스 복귀, 작성 성공 무효화, 저장 거부 시 refetch로만 다시 조회한다.
 * loadStatus가 없으면 상태 조회를 쓰지 않는 화면으로 보고 state를 undefined로 둔다.
 */
export function useChristmasCardLimitStatus(
  loadStatus: (() => Promise<ChristmasCardLimitStatus>) | undefined,
  open: boolean,
  userId: string | undefined,
) {
  const query = useQuery({
    queryKey: [...CHRISTMAS_CARD_LIMIT_STATUS_QUERY_KEY, userId],
    queryFn: async () => {
      const status = await loadStatus!();
      // 남은 시간이 아니라 응답 받은 순간 기준의 작성 가능 시점을 저장한다.
      // 캐시를 다시 보여 줘도 카운트다운이 처음부터 시작되지 않고, 단조 시계라 PC 시계 변경에 영향받지 않는다.
      return { reason: status.reason, availableAt: performance.now() + status.retryAfterMs };
    },
    enabled: open && Boolean(loadStatus),
    // 백그라운드 탭에서는 멈춘다(refetchIntervalInBackground 기본값 false).
    refetchInterval: (current) =>
      current.state.status === "error" ? CHRISTMAS_CARD_LIMIT_STATUS_ERROR_REFETCH_MS : false,
  });

  const state: ChristmasCardLimitState | undefined = !loadStatus
    ? undefined
    : query.isError
      ? { status: "error" }
      : query.data
        ? { status: "ready", ...query.data }
        : { status: "pending" };

  return { state, refetch: query.refetch };
}
