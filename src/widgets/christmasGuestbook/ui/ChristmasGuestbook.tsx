"use client";

import {
  ChristmasCardDialog,
  createChristmasCard,
  fetchChristmasCardCount,
  fetchChristmasCards,
  useChristmasCardCountSync,
} from "@/features/christmasCard";
import { supabase } from "@/shared/config/supabase.client";
import { useUserInfo } from "@/shared/hooks/useUserInfo";
import { useGuestbookDialogStore } from "@/shared/store/useGuestbookDialogStore";
import { useQueryClient } from "@tanstack/react-query";

import type { RefObject } from "react";

async function submitChristmasCard(nickname: string, message: string) {
  return createChristmasCard(supabase, nickname, message);
}

const loadChristmasCards = (page: number) => fetchChristmasCards(supabase, page);
const loadChristmasCardCount = () => fetchChristmasCardCount(supabase);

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
  // 세션 확인 전 anon 권한으로 조회하면 RLS에 따라 0개나 오류가 될 수 있어 인증 사용자 확인 뒤에 조회한다.
  // 모달과 무관하게 마운트 시 조회해 트리 뱃지에 반영한다.
  useChristmasCardCountSync(loadChristmasCardCount, Boolean(user?.id));
  const nickname =
    typeof user?.user_metadata?.nickname === "string" ? user.user_metadata.nickname : "";

  return (
    <ChristmasCardDialog
      nickname={nickname}
      userId={user?.id}
      boundaryRef={gameAreaRef}
      onOpenChange={setOpen}
      onLoadCards={loadChristmasCards}
      onSubmit={async (nickname, message) => {
        const card = await submitChristmasCard(nickname, message);
        void queryClient.invalidateQueries({ queryKey: ["christmasCards"] });
        return card;
      }}
      open={isOpen}
      position={position}
    />
  );
}
