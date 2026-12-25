import { ensureAnonymousSession } from "@/shared/lib/auth/ensureAnonymousSession";
import type { SupabaseClient } from "@supabase/supabase-js";

import type { SeasonalCardEventType } from "../model/seasonalCard";
import { isSeasonalCardLimitReason } from "../model/seasonalCardLimit";
import type { SeasonalCardLimitStatus } from "../model/seasonalCardLimit";

/**
 * 이벤트별 현재 사용자의 카드 작성 가능 여부와 남은 대기 시간을 조회한다.
 * 안내용이며 실제 제한은 DB 트리거가 강제한다. 알 수 없는 응답은 작성 가능으로 바꾸지 않고 오류로 전달한다.
 */
export async function fetchSeasonalCardLimitStatus(
  supabase: SupabaseClient,
  eventType: SeasonalCardEventType,
): Promise<SeasonalCardLimitStatus> {
  await ensureAnonymousSession(supabase);

  const { data, error } = await supabase
    .rpc("get_seasonal_card_limit_status", { p_event_type: eventType })
    .single<{ reason: string | null; retry_after_ms: number | null }>();

  if (error) throw error;
  if (data.reason !== null && !isSeasonalCardLimitReason(data.reason)) {
    throw new Error("카드 작성 가능 여부를 확인하지 못했어요.");
  }

  return { reason: data.reason, retryAfterMs: Math.max(0, data.retry_after_ms ?? 0) };
}
