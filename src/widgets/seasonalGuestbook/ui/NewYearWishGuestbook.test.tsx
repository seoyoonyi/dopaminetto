// @vitest-environment jsdom
import { useGuestbookDialogStore } from "@/shared/store/useGuestbookDialogStore";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { act } from "react";
import { type Root, createRoot } from "react-dom/client";

import { NewYearWishGuestbook } from "./NewYearWishGuestbook";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
  user: { id: "qa-user" },
  isLoading: false,
}));

vi.mock("@/shared/hooks/useUserInfo", () => ({
  useUserInfo: () => ({ data: mocks.user, isLoading: mocks.isLoading }),
}));

vi.mock("./SeasonalGuestbook", () => ({
  SeasonalGuestbook: ({ onReplayOpening }: { onReplayOpening?: () => void }) => (
    <button data-testid="replay-opening" onClick={onReplayOpening} type="button">
      새해 영상 다시 보기
    </button>
  ),
}));

vi.mock("./NewYearWishOpeningDialog", () => ({
  NewYearWishOpeningDialog: ({ onFinish }: { onFinish: () => void }) => (
    <div data-testid="opening-dialog">
      <button data-testid="finish-opening" onClick={onFinish} type="button">
        닫기
      </button>
    </div>
  ),
}));

describe("NewYearWishGuestbook opening flow", () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;

  beforeEach(() => {
    window.localStorage.clear();
    mocks.user = { id: "qa-user" };
    mocks.isLoading = false;
    useGuestbookDialogStore.setState({ isOpen: false, position: null });
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    if (root) act(() => root!.unmount());
    container?.remove();
    container = null;
    root = null;
  });

  async function render(townReady: boolean) {
    await act(async () => {
      root!.render(<NewYearWishGuestbook gameAreaRef={{ current: null }} townReady={townReady} />);
      await Promise.resolve();
    });
  }

  async function click(selector: string) {
    await act(async () => {
      container!.querySelector<HTMLButtonElement>(selector)!.click();
      await Promise.resolve();
    });
  }

  it("타운과 사용자 정보가 준비된 뒤 최초 오프닝을 열고 종료 시 시청 기록을 저장한다", async () => {
    await render(false);
    expect(container!.querySelector("[data-testid='opening-dialog']")).toBeNull();

    await render(true);
    expect(container!.querySelector("[data-testid='opening-dialog']")).not.toBeNull();

    await click("[data-testid='finish-opening']");
    expect(window.localStorage.getItem("dopaminetto:new-year-opening:2027")).toBe("true");
  });

  it("이미 본 시즌에는 자동으로 열지 않고 다시 보기 후 카드 메뉴로 복귀한다", async () => {
    window.localStorage.setItem("dopaminetto:new-year-opening:2027", "true");
    const menuPosition = { x: 120, y: 80 };
    useGuestbookDialogStore.setState({ isOpen: true, position: menuPosition });
    await render(true);
    expect(container!.querySelector("[data-testid='opening-dialog']")).toBeNull();

    await click("[data-testid='replay-opening']");
    expect(useGuestbookDialogStore.getState().isOpen).toBe(false);
    expect(container!.querySelector("[data-testid='opening-dialog']")).not.toBeNull();

    await click("[data-testid='finish-opening']");
    expect(useGuestbookDialogStore.getState()).toMatchObject({
      isOpen: true,
      position: menuPosition,
    });
  });
});
