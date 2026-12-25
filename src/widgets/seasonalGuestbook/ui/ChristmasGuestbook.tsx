"use client";

import { CHRISTMAS_CARD_DESIGN } from "@/features/seasonalCard";

import type { RefObject } from "react";

import { SeasonalGuestbook } from "./SeasonalGuestbook";

export function ChristmasGuestbook({
  gameAreaRef,
}: {
  gameAreaRef: RefObject<HTMLDivElement | null>;
}) {
  return (
    <SeasonalGuestbook
      eventType="christmas"
      gameAreaRef={gameAreaRef}
      presentation={CHRISTMAS_CARD_DESIGN}
    />
  );
}
