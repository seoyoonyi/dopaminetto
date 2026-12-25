import { create } from "zustand";

type SeasonalCardEventType = "christmas" | "newyear";

/** React에서 조회한 시즌별 카드 개수를 Phaser 트리 뱃지에 전달한다. */
interface SeasonalCardCountState {
  /** 시즌별 최초 조회가 성공하기 전에는 해당 값이 null이다. */
  counts: Record<SeasonalCardEventType, number | null>;
  setCount: (eventType: SeasonalCardEventType, count: number) => void;
}

export const useSeasonalCardCountStore = create<SeasonalCardCountState>((set) => ({
  counts: { christmas: null, newyear: null },
  setCount: (eventType, count) =>
    set((state) => ({ counts: { ...state.counts, [eventType]: count } })),
}));
