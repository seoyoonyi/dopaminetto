"use client";

import {
  SeasonalCardDialog,
  createSeasonalCard,
  fetchSeasonalCardLimitStatus,
  fetchSeasonalCards,
  newYearSeasonalCardButtonClassNames,
  seasonalCardButtonClassNames,
  useSeasonalCardCountSync,
} from "@/features/seasonalCard";
import type { SeasonalCardEventType, SeasonalCardPresentation } from "@/features/seasonalCard";
import { supabase } from "@/shared/config/supabase.client";
import { useUserInfo } from "@/shared/hooks/useUserInfo";
import { useGuestbookDialogStore } from "@/shared/store/useGuestbookDialogStore";
import { useQueryClient } from "@tanstack/react-query";

import type { RefObject } from "react";

interface SeasonalGuestbookProps {
  eventType: SeasonalCardEventType;
  gameAreaRef: RefObject<HTMLDivElement | null>;
  onReplayOpening?: () => void;
  presentation: SeasonalCardPresentation;
}

export function SeasonalGuestbook({
  eventType,
  gameAreaRef,
  onReplayOpening,
  presentation,
}: SeasonalGuestbookProps) {
  const queryClient = useQueryClient();
  const isOpen = useGuestbookDialogStore((state) => state.isOpen);
  const position = useGuestbookDialogStore((state) => state.position);
  const setOpen = useGuestbookDialogStore((state) => state.setOpen);
  const { data: user } = useUserInfo();
  // 모달과 무관하게 마운트 시 조회·구독해 트리 뱃지에 반영한다.
  useSeasonalCardCountSync(supabase, user?.id, "christmas");
  useSeasonalCardCountSync(supabase, user?.id, "newyear");
  const nickname =
    typeof user?.user_metadata?.nickname === "string" ? user.user_metadata.nickname : "";
  const buttonClassNames =
    eventType === "newyear" ? newYearSeasonalCardButtonClassNames : seasonalCardButtonClassNames;

  return (
    <SeasonalCardDialog
      eventType={eventType}
      onReplayOpening={onReplayOpening}
      presentation={presentation}
      primaryButtonClassName={buttonClassNames.primary}
      secondaryButtonClassName={buttonClassNames.secondary}
      nickname={nickname}
      userId={user?.id}
      boundaryRef={gameAreaRef}
      onOpenChange={setOpen}
      onLoadCards={(listEventType, page) => fetchSeasonalCards(supabase, listEventType, page)}
      onLoadLimitStatus={() => fetchSeasonalCardLimitStatus(supabase, eventType)}
      onSubmit={async (nickname, message) => {
        const card = await createSeasonalCard(supabase, eventType, nickname, message);
        void queryClient.invalidateQueries({ queryKey: ["seasonalCards", eventType] });
        if (eventType === "newyear") {
          void queryClient.invalidateQueries({ queryKey: ["seasonalCards", "all"] });
        }
        return card;
      }}
      open={isOpen}
      position={position}
    />
  );
}
