"use client";

import { NEW_YEAR_WISH_CARD_DESIGN } from "@/features/seasonalCard";
import { useUserInfo } from "@/shared/hooks/useUserInfo";
import { useGuestbookDialogStore } from "@/shared/store/useGuestbookDialogStore";

import { useEffect, useRef, useState } from "react";
import type { RefObject } from "react";

import { getOpeningViewedKey } from "../model/seasonalOpening";
import { NewYearWishOpeningDialog } from "./NewYearWishOpeningDialog";
import { SeasonalGuestbook } from "./SeasonalGuestbook";

type Opening =
  | { mode: "first"; key: string }
  | { mode: "replay"; key: string; position: { x: number; y: number } | null };

export function NewYearWishGuestbook({
  gameAreaRef,
  townReady = false,
}: {
  gameAreaRef: RefObject<HTMLDivElement | null>;
  townReady?: boolean;
}) {
  const { data: user, isSuccess, fetchStatus } = useUserInfo();
  // 계정 전환 중에는 이전 사용자의 정보가 캐시에 남아 있을 수 있다.
  const viewedKey =
    townReady && isSuccess && fetchStatus === "idle" && user?.id
      ? getOpeningViewedKey("newyear", 2027, user.id)
      : null;
  const setMenuOpen = useGuestbookDialogStore((state) => state.setOpen);
  const setOpeningDialogOpen = useGuestbookDialogStore((state) => state.setOpeningDialogOpen);
  const [opening, setOpening] = useState<Opening | null>(null);
  const viewedKeys = useRef(new Set<string>());

  useEffect(() => {
    let isActive = true;

    queueMicrotask(() => {
      if (!isActive) return;
      if (viewedKey && !viewedKeys.current.has(viewedKey)) {
        try {
          if (window.localStorage.getItem(viewedKey) === "true") viewedKeys.current.add(viewedKey);
        } catch {
          // 저장소를 사용할 수 없으면 현재 페이지의 시청 기록만 사용한다.
        }
      }
      const nextOpening =
        viewedKey && !viewedKeys.current.has(viewedKey)
          ? { mode: "first" as const, key: viewedKey }
          : null;
      setOpeningDialogOpen(nextOpening !== null);
      setOpening(nextOpening);
    });

    return () => {
      isActive = false;
      setOpeningDialogOpen(false);
    };
  }, [setOpeningDialogOpen, viewedKey]);

  const handleReplayOpening = () => {
    if (!viewedKey) return;
    setOpening({
      mode: "replay",
      key: viewedKey,
      position: useGuestbookDialogStore.getState().position,
    });
    setOpeningDialogOpen(true);
    setMenuOpen(false);
  };

  const handleOpeningFinish = () => {
    if (!opening || opening.key !== viewedKey) return;
    setOpeningDialogOpen(false);
    setOpening(null);
    if (opening.mode === "replay") {
      setMenuOpen(true, opening.position ?? undefined);
      return;
    }
    viewedKeys.current.add(opening.key);
    try {
      window.localStorage.setItem(opening.key, "true");
    } catch {
      // 저장에 실패해도 현재 페이지에서는 같은 계정에 다시 노출하지 않는다.
    }
  };

  return (
    <>
      <SeasonalGuestbook
        eventType="newyear"
        gameAreaRef={gameAreaRef}
        onReplayOpening={viewedKey ? handleReplayOpening : undefined}
        presentation={NEW_YEAR_WISH_CARD_DESIGN}
      />
      {opening && opening.key === viewedKey ? (
        <NewYearWishOpeningDialog key={opening.key} onFinish={handleOpeningFinish} />
      ) : null}
    </>
  );
}
