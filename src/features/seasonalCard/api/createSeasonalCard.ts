import { ensureAnonymousSession } from "@/shared/lib/auth/ensureAnonymousSession";
import type { SupabaseClient } from "@supabase/supabase-js";

import type { SeasonalCard, SeasonalCardEventType } from "../model/seasonalCard";
import {
  SEASONAL_CARD_NICKNAME_MAX_LENGTH,
  validateSeasonalCardMessage,
} from "../model/seasonalCardMessage";

export async function createSeasonalCard(
  supabase: SupabaseClient,
  eventType: SeasonalCardEventType,
  nickname: string,
  message: string,
): Promise<SeasonalCard> {
  const normalizedNickname = nickname.trim();
  const { normalizedMessage, isValid } = validateSeasonalCardMessage(message);
  if (
    !normalizedNickname ||
    normalizedNickname.length > SEASONAL_CARD_NICKNAME_MAX_LENGTH ||
    !isValid
  ) {
    throw new Error("카드 작성 내용을 확인해 주세요.");
  }

  await ensureAnonymousSession(supabase);
  const { data: auth, error: authError } = await supabase.auth.getUser();
  if (authError) throw authError;
  if (!auth.user) throw new Error("로그인 정보를 확인하지 못했어요.");

  const { data, error } = await supabase
    .from("seasonal_cards")
    .insert({
      nickname: normalizedNickname,
      content: normalizedMessage,
      event_type: eventType,
      user_id: auth.user.id,
    })
    .select("id, created_at, nickname, content, event_type, user_id")
    .single<SeasonalCard>();

  if (error) throw error;
  if (!data) throw new Error("저장된 카드를 확인하지 못했어요.");
  return data;
}
