import { ensureFreshRealtimeAuthOnce } from "@/shared/lib/realtime/realtimeAuthFreshness";
import { removeRealtimeTopic } from "@/shared/lib/realtime/realtimeTopicCleanup";
import { useSeasonalCardCountStore } from "@/shared/store/useSeasonalCardCountStore";
import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import { focusManager, useQuery, useQueryClient } from "@tanstack/react-query";

import { useEffect } from "react";

import { fetchSeasonalCardCount } from "../api/fetchSeasonalCardCount";
import type { SeasonalCardEventType } from "../model/seasonalCard";

/** 카드 작성 성공 시 갤러리 query key prefix와 함께 무효화한다. */
const getSeasonalCardCountQueryKey = (eventType: SeasonalCardEventType) => [
  "seasonalCards",
  eventType,
  "count",
];
/** Realtime 이벤트가 몰려도 개수 재조회는 이 간격에 한 번으로 묶는다. */
const SEASONAL_CARD_COUNT_REFETCH_THROTTLE_MS = 2_500;
/** Realtime 이벤트가 누락되거나 채널이 끊긴 경우를 대비한 안전망 조회 간격이다. */
const SEASONAL_CARD_COUNT_SAFETY_REFETCH_MS = 60_000;

/** 구독마다 다른 topic을 써서, 정리 중인 이전 채널이 같은 topic으로 재사용되지 않게 한다. */
let channelSequence = 0;

/**
 * 이벤트별 카드 개수를 조회하고 Realtime 변경 시 다시 조회해 Phaser 트리 뱃지 스토어에 동기화한다.
 * 스토어는 성공한 조회 결과(data)로만 갱신하므로 재조회가 실패해도 마지막 정상 개수가 유지된다.
 */
export function useSeasonalCardCountSync(
  supabase: SupabaseClient,
  userId: string | undefined,
  eventType: SeasonalCardEventType,
) {
  const queryClient = useQueryClient();
  const { data } = useQuery({
    queryKey: getSeasonalCardCountQueryKey(eventType),
    queryFn: () => fetchSeasonalCardCount(supabase, eventType),
    // 세션 확인 전 anon 권한으로 조회하면 RLS에 따라 0개나 오류가 될 수 있어 인증 사용자 확인 뒤에 조회한다.
    enabled: Boolean(userId),
    refetchInterval: SEASONAL_CARD_COUNT_SAFETY_REFETCH_MS,
    refetchIntervalInBackground: false,
    // 복귀 동기화는 아래 effect가 throttle과 진행 중 조회를 고려해 직접 한다. TanStack 포커스 재조회는
    // 진행 중 조회에 합쳐져 백그라운드 변경을 놓칠 수 있고, staleTime에 따라 생략되며, 예약된 재조회와 겹친다.
    refetchOnWindowFocus: false,
  });

  // Phaser가 읽는 외부 스토어와 동기화하므로 effect에서 반영한다.
  useEffect(() => {
    if (data !== undefined) useSeasonalCardCountStore.getState().setCount(eventType, data);
  }, [data, eventType]);

  useEffect(() => {
    if (!userId) return;

    let active = true;
    let lastRefetchAt = Number.NEGATIVE_INFINITY;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const isBackground = () => !focusManager.isFocused();

    const refetchCount = async () => {
      timer = undefined;
      // 백그라운드 탭에서는 Realtime 변경·SUBSCRIBED·숨기기 전 예약분에 따른 재조회를 생략하고 복귀 시 한 번 동기화한다.
      // 구독과 유실 채널 복구는 그대로 유지한다.
      if (isBackground()) return;
      lastRefetchAt = Date.now();
      // 진행 중인 조회는 이벤트 전에 DB를 읽었을 수 있으므로 끝난 뒤 한 번 더 조회한다.
      // 취소하고 다시 조회하면 조회가 throttle 간격보다 느릴 때 매번 끊겨 완료되지 못한다.
      const options = { cancelRefetch: false };
      const queryKey = getSeasonalCardCountQueryKey(eventType);
      const wasFetching = queryClient.isFetching({ queryKey }) > 0;
      await queryClient.invalidateQueries({ queryKey }, options);
      if (wasFetching && active && !isBackground()) {
        await queryClient.invalidateQueries({ queryKey }, options);
      }
    };

    // 간격이 지났으면 바로 조회하고, 간격 안의 요청은 다음 허용 시점의 한 번으로 묶는다.
    // 묶인 요청 이후의 변경도 그 조회가 반영하므로 마지막 이벤트가 빠지지 않고, 지연은 최대 한 간격이다.
    const requestRefetch = () => {
      if (!active || timer) return;
      const wait = Math.max(
        0,
        lastRefetchAt + SEASONAL_CARD_COUNT_REFETCH_THROTTLE_MS - Date.now(),
      );
      timer = setTimeout(() => void refetchCount(), wait);
    };

    let current: { name: string; channel: RealtimeChannel } | null = null;
    let authPending = false;

    const subscribeChannel = () => {
      channelSequence += 1;
      const name = `seasonal-card-count:${eventType}:${channelSequence}`;
      const channel: RealtimeChannel = supabase
        .channel(name)
        // DELETE 이벤트에는 서버 filter가 적용되지 않으므로 event_type filter 없이 받고 실제 개수를 다시 조회한다.
        .on("postgres_changes", { event: "*", schema: "public", table: "seasonal_cards" }, () => {
          // 교체된 이전 채널의 늦은 콜백은 무시한다.
          if (channel === current?.channel) requestRefetch();
        })
        .subscribe((status) => {
          // 최초 연결·재연결·복구 모두, 구독 전 구간의 변경이 반영되도록 SUBSCRIBED 이후 개수로 맞춘다.
          if (channel === current?.channel && status === "SUBSCRIBED") requestRefetch();
        });
      return { name, channel };
    };

    // 같은 topic만 지우는 공용 정리로, removeChannel()로 빠지지 않는 teardown된 채널도 registry에서 제거한다.
    const removeChannel = (name: string) =>
      void removeRealtimeTopic(supabase, name, { logPrefix: "seasonalCardCountSync" });

    // realtime-js 2.99.1은 공용 소켓을 수동 disconnect()하면(townChannelManager 소켓 리셋) 모든 채널을
    // 상태 콜백 없이 teardown("closed", 바인딩 제거)하고, connect() 뒤에도 다시 join하지 않는다.
    // errored·joining은 rejoinTimer가 자동 재연결 중이고 joined는 정상이므로 그대로 둔다.
    // 최초 구독과 복구 모두 town·chat 채널처럼 auth 갱신을 거친 뒤 구독해 만료/stale JWT로 join하지 않는다.
    // 실패하면 이번 시도만 건너뛰고, 기존 60초 점검·visibilitychange·online 신호가 다시 시도한다.
    // 대기 중 겹친 신호는 authPending으로 멈추고, 대기 중 unmount·사용자 변경은 active로 걸러 낸다.
    // 새 채널을 먼저 만든 뒤 이전 채널을 지워 소켓에 채널이 남아 있으므로 공용 소켓이 끊기지 않는다.
    const ensureChannel = async () => {
      if (!active || authPending) return;
      if (
        current &&
        current.channel.state !== "closed" &&
        supabase.getChannels().includes(current.channel)
      ) {
        return;
      }
      authPending = true;
      const accessToken = await ensureFreshRealtimeAuthOnce(supabase).catch(() => null);
      authPending = false;
      if (!active || !accessToken) return;
      const lost = current;
      current = subscribeChannel();
      if (lost) removeChannel(lost.name);
    };

    const recoverLostChannel = () => void ensureChannel();
    recoverLostChannel();

    // 복귀 시 동기화한다. 숨기기 전 예약분이 남아 있으면 그 한 번으로 묶인다.
    const unsubscribeFocus = focusManager.subscribe((focused) => {
      if (focused) requestRefetch();
    });

    const recoveryCheckTimer = setInterval(
      recoverLostChannel,
      SEASONAL_CARD_COUNT_SAFETY_REFETCH_MS,
    );
    document.addEventListener("visibilitychange", recoverLostChannel);
    window.addEventListener("online", recoverLostChannel);

    return () => {
      active = false;
      clearTimeout(timer);
      unsubscribeFocus();
      clearInterval(recoveryCheckTimer);
      document.removeEventListener("visibilitychange", recoverLostChannel);
      window.removeEventListener("online", recoverLostChannel);
      if (current) removeChannel(current.name);
    };
  }, [eventType, queryClient, supabase, userId]);
}
