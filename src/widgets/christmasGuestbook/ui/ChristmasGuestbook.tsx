"use client";

import {
  CHRISTMAS_CARD_DESIGN,
  SeasonalCardDialog,
  createSeasonalCard,
  fetchSeasonalCardLimitStatus,
  fetchSeasonalCards,
  seasonalCardPrimaryButtonClassName,
  seasonalCardSecondaryButtonClassName,
  useSeasonalCardCountSync,
} from "@/features/seasonalCard";
import { supabase } from "@/shared/config/supabase.client";
import { useUserInfo } from "@/shared/hooks/useUserInfo";
import { useGuestbookDialogStore } from "@/shared/store/useGuestbookDialogStore";
import { useQueryClient } from "@tanstack/react-query";

import type { RefObject } from "react";

async function submitChristmasCard(nickname: string, message: string) {
  return createSeasonalCard(supabase, "christmas", nickname, message);
}

const loadChristmasCards = (page: number) => fetchSeasonalCards(supabase, "christmas", page);

const loadChristmasCardLimitStatus = () => fetchSeasonalCardLimitStatus(supabase, "christmas");

export function ChristmasGuestbook({
  gameAreaRef,
}: {
  gameAreaRef: RefObject<HTMLDivElement | null>;
}) {
  const queryClient = useQueryClient();
  const isOpen = useGuestbookDialogStore((state) => state.isOpen);
  const position = useGuestbookDialogStore((state) => state.position);
  const setOpen = useGuestbookDialogStore((state) => state.setOpen);
  const { data: user } = useUserInfo();
  // 모달과 무관하게 마운트 시 조회·구독해 트리 뱃지에 반영한다.
  useSeasonalCardCountSync(supabase, user?.id, "christmas");
  const nickname =
    typeof user?.user_metadata?.nickname === "string" ? user.user_metadata.nickname : "";

  return (
    <SeasonalCardDialog
      eventType="christmas"
      presentation={CHRISTMAS_CARD_DESIGN}
      primaryButtonClassName={seasonalCardPrimaryButtonClassName}
      secondaryButtonClassName={seasonalCardSecondaryButtonClassName}
      nickname={nickname}
      userId={user?.id}
      boundaryRef={gameAreaRef}
      onOpenChange={setOpen}
      onLoadCards={loadChristmasCards}
      onLoadLimitStatus={loadChristmasCardLimitStatus}
      onSubmit={async (nickname, message) => {
        const card = await submitChristmasCard(nickname, message);
        void queryClient.invalidateQueries({ queryKey: ["seasonalCards", "christmas"] });
        return card;
      }}
      open={isOpen}
      position={position}
    />
  );
}
