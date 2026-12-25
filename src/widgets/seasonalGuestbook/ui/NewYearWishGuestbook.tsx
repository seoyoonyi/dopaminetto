"use client";

import { NEW_YEAR_WISH_CARD_DESIGN } from "@/features/seasonalCard";

import type { RefObject } from "react";

import { SeasonalGuestbook } from "./SeasonalGuestbook";

export function NewYearWishGuestbook({
  gameAreaRef,
}: {
  gameAreaRef: RefObject<HTMLDivElement | null>;
}) {
  return (
    <SeasonalGuestbook
      eventType="newyear"
      gameAreaRef={gameAreaRef}
      presentation={NEW_YEAR_WISH_CARD_DESIGN}
    />
  );
}
