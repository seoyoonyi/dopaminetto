import { create } from "zustand";

/** React에서 조회한 크리스마스·신년 카드 합산 개수를 Phaser 트리 뱃지에 전달한다. */
interface SeasonalCardCountState {
  /** 최초 조회가 성공하기 전에는 null이다. */
  count: number | null;
  setCount: (count: number) => void;
}

export const useSeasonalCardCountStore = create<SeasonalCardCountState>((set) => ({
  count: null,
  setCount: (count) => set({ count }),
}));
