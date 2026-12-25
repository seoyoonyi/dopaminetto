"use client";

import { NEW_YEAR_WISH_CARD_DESIGN } from "@/features/seasonalCard";
import { useUserInfo } from "@/shared/hooks/useUserInfo";
import { useGuestbookDialogStore } from "@/shared/store/useGuestbookDialogStore";

import { useEffect, useRef, useState } from "react";
import type { RefObject } from "react";

import { NewYearWishOpeningDialog } from "./NewYearWishOpeningDialog";
import { SeasonalGuestbook } from "./SeasonalGuestbook";

const NEW_YEAR_OPENING_VIEWED_KEY = "dopaminetto:new-year-opening:2027";

export function NewYearWishGuestbook({
  gameAreaRef,
  townReady = false,
}: {
  gameAreaRef: RefObject<HTMLDivElement | null>;
  townReady?: boolean;
}) {
  const { data: user, isLoading } = useUserInfo();
  const position = useGuestbookDialogStore((state) => state.position);
  const setMenuOpen = useGuestbookDialogStore((state) => state.setOpen);
  const [openingMode, setOpeningMode] = useState<"first" | "replay" | null>(null);
  const autoOpenCheckedRef = useRef(false);
  const replayPositionRef = useRef(position);

  useEffect(() => {
    if (!townReady || isLoading || !user?.id || autoOpenCheckedRef.current) return;
    let isActive = true;

    queueMicrotask(() => {
      if (!isActive || autoOpenCheckedRef.current) return;
      autoOpenCheckedRef.current = true;

      try {
        if (window.localStorage.getItem(NEW_YEAR_OPENING_VIEWED_KEY) === "true") return;
      } catch {
        // 현재 페이지에서는 중복 노출을 막고, 브라우저 저장소 실패로 진입을 막지 않는다.
      }

      setOpeningMode("first");
    });

    return () => {
      isActive = false;
    };
  }, [isLoading, townReady, user?.id]);

  const handleReplayOpening = () => {
    replayPositionRef.current = position;
    setMenuOpen(false);
    setOpeningMode("replay");
  };

  const handleOpeningFinish = () => {
    const wasReplay = openingMode === "replay";

    if (!wasReplay) {
      try {
        window.localStorage.setItem(NEW_YEAR_OPENING_VIEWED_KEY, "true");
      } catch {
        // 저장소 실패 시 현재 마운트에서만 자동 노출 여부를 유지한다.
      }
    }

    setOpeningMode(null);
    if (wasReplay) setMenuOpen(true, replayPositionRef.current ?? undefined);
  };

  return (
    <>
      <SeasonalGuestbook
        eventType="newyear"
        gameAreaRef={gameAreaRef}
        onReplayOpening={handleReplayOpening}
        presentation={NEW_YEAR_WISH_CARD_DESIGN}
      />
      {openingMode ? <NewYearWishOpeningDialog onFinish={handleOpeningFinish} /> : null}
    </>
  );
}
