import { create } from "zustand";

interface GuestbookDialogState {
  isOpen: boolean;
  isOpeningDialogOpen: boolean;
  position: { x: number; y: number } | null;
  setOpen: (open: boolean, position?: { x: number; y: number }) => void;
  setOpeningDialogOpen: (open: boolean) => void;
}

export const useGuestbookDialogStore = create<GuestbookDialogState>((set) => ({
  isOpen: false,
  isOpeningDialogOpen: false,
  position: null,
  setOpen: (open, position) => set({ isOpen: open, position: open ? (position ?? null) : null }),
  setOpeningDialogOpen: (isOpeningDialogOpen) => set({ isOpeningDialogOpen }),
}));
