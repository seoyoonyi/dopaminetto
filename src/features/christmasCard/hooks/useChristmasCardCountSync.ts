import { useChristmasCardCountStore } from "@/shared/store/useChristmasCardCountStore";
import { useQuery } from "@tanstack/react-query";

import { useEffect } from "react";

/** 카드 작성 성공 시 ["christmasCards"] 무효화에 함께 재조회되도록 갤러리 키 아래에 둔다. */
const CHRISTMAS_CARD_COUNT_QUERY_KEY = ["christmasCards", "count"];

/**
 * 크리스마스 카드 개수를 조회해 Phaser 트리 뱃지가 구독하는 스토어에 동기화한다.
 * 스토어는 성공한 조회 결과(data)로만 갱신하므로 재조회가 실패하거나 취소돼도 마지막 정상 개수가 유지된다.
 */
export function useChristmasCardCountSync(loadCount: () => Promise<number>, enabled: boolean) {
  const { data } = useQuery({
    queryKey: CHRISTMAS_CARD_COUNT_QUERY_KEY,
    queryFn: loadCount,
    enabled,
  });

  // Phaser가 읽는 외부 스토어와 동기화하므로 effect에서 반영한다.
  useEffect(() => {
    if (data !== undefined) useChristmasCardCountStore.getState().setCount(data);
  }, [data]);
}
