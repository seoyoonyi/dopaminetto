// @vitest-environment jsdom
import { useGuestbookDialogStore } from "@/shared/store/useGuestbookDialogStore";
import { ChristmasGuestbook, NewYearWishGuestbook } from "@/widgets/seasonalGuestbook";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { act } from "react";
import { useRef, useState } from "react";
import { type Root, createRoot } from "react-dom/client";

import { CHRISTMAS_CARD_DESIGN } from "../model/christmasCardDesign";
import { NEW_YEAR_WISH_CARD_DESIGN } from "../model/newYearWishCardDesign";
import type {
  SeasonalCard,
  SeasonalCardPage,
  SeasonalCardPresentation,
} from "../model/seasonalCard";
import type { SeasonalCardLimitStatus } from "../model/seasonalCardLimit";
import { SeasonalCardDialog } from "./SeasonalCardDialog";
import {
  newYearSeasonalCardButtonClassNames,
  seasonalCardButtonClassNames,
} from "./seasonalCardButtonStyles";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mockUseUserInfo = vi.hoisted(() => vi.fn());
const mockLoadCards = vi.hoisted(() => vi.fn());
const mockLoadLimitStatus = vi.hoisted(() => vi.fn());
const mockCreateCard = vi.hoisted(() => vi.fn());
const originalResizeObserver = globalThis.ResizeObserver;

vi.mock("@/shared/hooks/useUserInfo", () => ({ useUserInfo: mockUseUserInfo }));
vi.mock("@/shared/config/supabase.client", () => ({ supabase: {} }));
vi.mock("../api/fetchSeasonalCards", () => ({ fetchSeasonalCards: mockLoadCards }));
vi.mock("../api/fetchSeasonalCardLimitStatus", () => ({
  fetchSeasonalCardLimitStatus: mockLoadLimitStatus,
}));
vi.mock("../api/createSeasonalCard", () => ({ createSeasonalCard: mockCreateCard }));

class ResizeObserverStub {
  static instances: ResizeObserverStub[] = [];
  targets: Element[] = [];
  disconnected = false;

  constructor(private readonly callback: ResizeObserverCallback) {
    ResizeObserverStub.instances.push(this);
  }

  observe(target: Element) {
    this.targets.push(target);
  }

  unobserve() {}
  disconnect() {
    this.disconnected = true;
  }

  notify() {
    this.callback([], this as unknown as ResizeObserver);
  }
}

let root: Root | null = null;
let container: HTMLDivElement | null = null;
let boundary: HTMLDivElement | null = null;
let boundaryPosition = { left: 40, top: 20 };

beforeEach(() => {
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
  mockLoadCards.mockReset().mockResolvedValue({ cards: [], totalCount: 0 });
  mockLoadLimitStatus.mockReset().mockResolvedValue({ reason: null, retryAfterMs: 0 });
  mockCreateCard.mockReset();
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
  );
  globalThis.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
  globalThis.IntersectionObserver ??= ResizeObserverStub as unknown as typeof IntersectionObserver;
  boundaryPosition = { left: 40, top: 20 };
  useGuestbookDialogStore.setState({ isOpen: false, position: null });
  mockUseUserInfo.mockReturnValue({
    data: { user_metadata: { nickname: "테스트 사용자" } },
    isLoading: false,
  });
});

afterEach(() => {
  if (root) act(() => root!.unmount());
  container?.remove();
  root = null;
  container = null;
  boundary = null;
  ResizeObserverStub.instances = [];
  globalThis.ResizeObserver = originalResizeObserver;
  useGuestbookDialogStore.setState({ isOpen: false, position: null });
});

async function render(Guestbook = NewYearWishGuestbook) {
  container = document.createElement("div");
  boundary = document.createElement("div");
  Object.defineProperty(boundary, "getBoundingClientRect", {
    value: () => ({
      left: boundaryPosition.left,
      top: boundaryPosition.top,
      right: boundaryPosition.left + boundary!.clientWidth,
      bottom: boundaryPosition.top + boundary!.clientHeight,
      width: boundary!.clientWidth,
      height: boundary!.clientHeight,
    }),
  });
  Object.defineProperties(boundary, {
    clientLeft: { configurable: true, value: 0 },
    clientTop: { configurable: true, value: 0 },
    clientWidth: { configurable: true, value: 400 },
    clientHeight: { configurable: true, value: 240 },
  });
  container.appendChild(boundary);
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () =>
    root!.render(
      <QueryClientProvider client={new QueryClient()}>
        <Guestbook gameAreaRef={{ current: boundary }} />
      </QueryClientProvider>,
    ),
  );
}

function DialogHarness({
  onSubmit,
  onReplayOpening,
  presentation = CHRISTMAS_CARD_DESIGN,
}: {
  onSubmit: (nickname: string, message: string) => Promise<void | SeasonalCard>;
  onReplayOpening?: () => void;
  presentation?: SeasonalCardPresentation;
}) {
  const [open, setOpen] = useState(true);
  const boundaryRef = useRef<HTMLDivElement>(null);
  return (
    <QueryClientProvider client={new QueryClient()}>
      <div ref={boundaryRef}>
        <button onClick={() => setOpen(true)} type="button">
          다시 열기
        </button>
        <SeasonalCardDialog
          boundaryRef={boundaryRef}
          eventType="christmas"
          nickname="눈사람"
          onOpenChange={setOpen}
          onReplayOpening={onReplayOpening}
          onSubmit={onSubmit}
          open={open}
          position={null}
          presentation={presentation}
          primaryButtonClassName={seasonalCardButtonClassNames.primary}
          secondaryButtonClassName={seasonalCardButtonClassNames.secondary}
        />
      </div>
    </QueryClientProvider>
  );
}

function dialog() {
  return document.querySelector<HTMLElement>('[role="dialog"]');
}

const findButton = (label: string) =>
  Array.from(dialog()?.querySelectorAll("button") ?? []).find((button) =>
    button.textContent?.includes(label),
  );
const findTab = (label: string) =>
  Array.from(dialog()?.querySelectorAll('[role="tab"]') ?? []).find((tab) =>
    tab.textContent?.includes(label),
  );

// 작성 가능 여부 조회가 끝나기 전에는 작성하기 버튼이 비활성화되므로 조회 완료를 기다린다.
async function waitForEnabled(label: string) {
  await vi.waitFor(() => expect(findButton(label)?.disabled).toBe(false));
  return findButton(label)!;
}

describe("타운 시즌 카드 위젯", () => {
  it("첫 클릭 후 게임 영역이 준비되면 다시 클릭하지 않아도 메뉴를 표시한다", async () => {
    await render();
    Object.defineProperties(boundary, {
      clientWidth: { configurable: true, value: 0 },
      clientHeight: { configurable: true, value: 0 },
    });

    act(() => useGuestbookDialogStore.getState().setOpen(true, { x: 100, y: 100 }));
    const menu = dialog()!;
    Object.defineProperty(menu, "getBoundingClientRect", {
      value: () => ({ left: 0, top: 0, right: 192, bottom: 128, width: 192, height: 128 }),
    });
    expect(menu.style.visibility).toBe("hidden");
    expect(menu.className).toContain("!animate-none");

    Object.defineProperties(boundary, {
      clientWidth: { configurable: true, value: 400 },
      clientHeight: { configurable: true, value: 240 },
    });
    await act(async () => {
      ResizeObserverStub.instances.forEach((observer) => observer.notify());
    });

    expect(menu.style.visibility).toBe("visible");
    expect(menu.className).not.toContain("!animate-none");
    expect(menu.style.left).toBe("48px");
    expect(menu.style.top).toBe("36px");

    await act(async () =>
      dialog()!.querySelector<HTMLButtonElement>("[data-slot='dialog-close']")!.click(),
    );

    expect(ResizeObserverStub.instances.every((observer) => observer.disconnected)).toBe(true);
  });

  it("선택 메뉴 전체가 게임 영역 경계 안에 배치된다", async () => {
    await render();
    act(() => useGuestbookDialogStore.getState().setOpen(true, { x: 42, y: 25 }));
    const menu = dialog()!;
    Object.defineProperty(menu, "getBoundingClientRect", {
      value: () => ({ left: 48, top: 28, right: 240, bottom: 156, width: 192, height: 128 }),
    });

    act(() => useGuestbookDialogStore.getState().setOpen(true, { x: 43, y: 26 }));

    expect(menu.style.left).toBe("48px");
    expect(menu.style.top).toBe("28px");
    expect(menu.style.maxWidth).toBe("384px");
    expect(menu.style.maxHeight).toBe("224px");

    act(() => useGuestbookDialogStore.getState().setOpen(true));

    expect(menu.style.left).toBe("144px");
    expect(menu.style.top).toBe("76px");
  });

  it("게임 영역이 리사이즈되면 열린 메뉴를 새 경계 안으로 다시 배치한다", async () => {
    await render();
    act(() => useGuestbookDialogStore.getState().setOpen(true, { x: 430, y: 230 }));
    const menu = dialog()!;
    Object.defineProperties(menu, {
      offsetWidth: { configurable: true, value: 192 },
      offsetHeight: { configurable: true, value: 128 },
    });

    await act(async () => {
      ResizeObserverStub.instances.forEach((observer) => observer.notify());
    });

    expect(menu.style.left).toBe("240px");
    expect(menu.style.top).toBe("124px");

    Object.defineProperties(boundary, {
      clientWidth: { configurable: true, value: 300 },
      clientHeight: { configurable: true, value: 180 },
    });
    await act(async () => {
      ResizeObserverStub.instances.forEach((observer) => observer.notify());
    });

    expect(menu.style.left).toBe("140px");
    expect(menu.style.top).toBe("64px");
    expect(menu.style.maxWidth).toBe("284px");
    expect(menu.style.maxHeight).toBe("164px");
  });

  it("메뉴가 게임 영역보다 크면 크기를 제한하고 음수 좌표를 만들지 않는다", async () => {
    await render();
    Object.defineProperties(boundary, {
      clientWidth: { configurable: true, value: 120 },
      clientHeight: { configurable: true, value: 80 },
    });
    act(() => useGuestbookDialogStore.getState().setOpen(true, { x: 430, y: 230 }));
    const menu = dialog()!;
    Object.defineProperties(menu, {
      offsetWidth: { configurable: true, value: 192 },
      offsetHeight: { configurable: true, value: 128 },
    });

    await act(async () => {
      ResizeObserverStub.instances.forEach((observer) => observer.notify());
    });

    expect(menu.style.maxWidth).toBe("104px");
    expect(menu.style.maxHeight).toBe("64px");
    expect(Number.parseFloat(menu.style.left)).toBeGreaterThanOrEqual(0);
    expect(Number.parseFloat(menu.style.top)).toBeGreaterThanOrEqual(0);
  });

  it("브라우저 리사이즈로 게임 영역 위치만 바뀌어도 메뉴를 다시 배치한다", async () => {
    await render();
    act(() => useGuestbookDialogStore.getState().setOpen(true, { x: 430, y: 230 }));
    const menu = dialog()!;
    Object.defineProperties(menu, {
      offsetWidth: { configurable: true, value: 192 },
      offsetHeight: { configurable: true, value: 128 },
    });
    await act(async () => {
      ResizeObserverStub.instances.forEach((observer) => observer.notify());
    });
    expect(menu.style.left).toBe("240px");
    expect(menu.style.top).toBe("124px");

    boundaryPosition = { left: 200, top: 100 };
    await act(async () => window.dispatchEvent(new Event("resize")));

    expect(menu.style.left).toBe("334px");
    expect(menu.style.top).toBe("166px");
  });

  it("스크롤로 게임 영역 위치만 바뀌어도 메뉴를 다시 배치한다", async () => {
    await render();
    act(() => useGuestbookDialogStore.getState().setOpen(true, { x: 430, y: 230 }));
    const menu = dialog()!;
    Object.defineProperties(menu, {
      offsetWidth: { configurable: true, value: 192 },
      offsetHeight: { configurable: true, value: 128 },
    });
    await act(async () => {
      ResizeObserverStub.instances.forEach((observer) => observer.notify());
    });
    expect(menu.style.left).toBe("240px");
    expect(menu.style.top).toBe("124px");

    boundaryPosition = { left: 200, top: 100 };
    await act(async () => window.dispatchEvent(new Event("scroll")));

    expect(menu.style.left).toBe("334px");
    expect(menu.style.top).toBe("166px");
  });

  it("메뉴를 닫으면 위치 재측정 이벤트 리스너를 정리한다", async () => {
    const removeEventListener = vi.spyOn(window, "removeEventListener");
    await render();
    act(() => useGuestbookDialogStore.getState().setOpen(true, { x: 430, y: 230 }));
    act(() => useGuestbookDialogStore.getState().setOpen(false));

    expect(removeEventListener).toHaveBeenCalledWith("resize", expect.any(Function));
    expect(removeEventListener).toHaveBeenCalledWith("scroll", expect.any(Function), true);
  });

  it("트리 클릭 위치에 오버레이 없이 작은 선택 메뉴를 표시한다", async () => {
    await render();
    expect(dialog()).toBeNull();

    act(() => useGuestbookDialogStore.getState().setOpen(true, { x: 500, y: 300 }));
    const menu = dialog()!;
    Object.defineProperties(menu, {
      offsetWidth: { value: 192 },
      offsetHeight: { value: 128 },
    });
    act(() => useGuestbookDialogStore.getState().setOpen(true, { x: 501, y: 301 }));

    expect(dialog()?.textContent).toContain("새해 소원 카드");
    expect(dialog()?.textContent).toContain("새해에 이루고 싶은 소원을 카드에 담아보세요.");
    expect(dialog()?.querySelector("img")?.getAttribute("src")).toContain(
      "newyear-card-menu-tree.webp",
    );
    expect(dialog()?.querySelector("img")?.className).toContain("object-contain");
    expect(dialog()?.querySelector("img")?.className).toContain("w-64");
    expect(dialog()?.querySelector("img")?.getAttribute("alt")).toBe("");
    expect(document.querySelector('[data-slot="dialog-overlay"]')).toBeNull();
    expect(document.body.style.pointerEvents).not.toBe("none");
    expect(dialog()?.className).toContain("bg-[var(--seasonal-card-paper)]");
    expect(dialog()?.className).toContain(
      "[&_[data-slot=dialog-close]]:hover:bg-[var(--seasonal-card-paper)]",
    );
    expect(dialog()?.className).toContain("border-[var(--seasonal-card-text-secondary)]");
    expect(dialog()?.className).toContain("p-0");
    expect(dialog()?.className).toContain("w-76");
    expect(dialog()?.className).toContain("seasonal-card-menu-scrollbar");
    expect(dialog()?.className).toContain("[&_[data-slot=dialog-close]]:size-10");
    expect(dialog()?.className).toContain("[&_[data-slot=dialog-close]]:p-0");
    expect(dialog()?.className).not.toContain("[&_[data-slot=dialog-close]]:p-1");
    expect(dialog()?.className).toContain("overflow-y-auto");
    expect(dialog()?.className).toContain("z-40");
    expect(dialog()?.className).toContain("origin-center");
    expect(dialog()?.className).toContain("transition-none");
    expect(dialog()?.className).toContain("[--tw-enter-translate-x:0]");
    expect(dialog()?.className).toContain("[--tw-enter-translate-y:0.5rem]");
    expect(dialog()?.className).not.toContain("slide-in-from-right");
    expect(dialog()?.querySelector('[data-slot="dialog-header"]')?.className).toContain(
      "sm:text-center",
    );
    expect(dialog()?.querySelector('[data-slot="dialog-title"]')?.className).toContain(
      "font-display",
    );
    expect(dialog()?.querySelector('[data-slot="dialog-description"]')?.className).not.toContain(
      "sr-only",
    );
    expect(dialog()?.querySelector('[data-slot="dialog-footer"]')?.className).toContain(
      "flex-wrap",
    );
    expect(
      Array.from(dialog()?.querySelectorAll("button") ?? [])
        .slice(0, 2)
        .every((button) => button.className.includes("flex-1")),
    ).toBe(true);
    expect(dialog()?.style.left).toBe("240px");
    expect(dialog()?.style.top).toBe("124px");
    const writeButton = dialog()?.querySelector<HTMLButtonElement>("button[data-primary='true']");
    expect(writeButton?.textContent).toContain("작성하기");
    expect(writeButton?.className).toContain("bg-[#c62026]");
    expect(writeButton?.className).toContain("disabled:bg-[#e8dcdc]");
    expect(writeButton?.className).toContain("disabled:opacity-100");
    expect(writeButton?.className).toContain("text-white");
    expect(document.activeElement).toBe(dialog());
    const [, listButton] = Array.from(dialog()!.querySelectorAll("button"));
    for (const button of [writeButton, listButton]) {
      expect(button?.className).toContain("h-12");
      expect(button?.className).toContain("rounded-lg");
      expect(button?.className).toContain("focus-visible:ring-[#dda65a]");
      expect(button?.className).not.toContain("focus-visible:ring-[3px]");
      expect(button?.className).not.toContain("focus-visible:ring-ring/50");
    }
    expect(writeButton?.className).toContain("cursor-pointer");
  });

  it("크리스마스 위젯은 크리스마스 디자인과 이벤트를 유지한다", async () => {
    await render(ChristmasGuestbook);
    act(() => useGuestbookDialogStore.getState().setOpen(true));

    await vi.waitFor(() => expect(mockLoadLimitStatus).toHaveBeenCalled());
    expect(mockLoadLimitStatus.mock.calls[0]?.[1]).toBe("christmas");
    expect(dialog()?.textContent).toContain("크리스마스 카드");
    expect(dialog()?.className).toContain(
      "[&_[data-slot=dialog-close]]:hover:bg-[var(--seasonal-card-paper)]",
    );
    expect(dialog()?.style.getPropertyValue("--seasonal-card-paper")).toBe("#fff8ee");
    expect(dialog()?.querySelector("img")?.getAttribute("src")).toContain("christmas_card_A.png");
    expect(dialog()?.querySelector("img")?.getAttribute("width")).toBe("1672");
    expect(dialog()?.querySelector("img")?.getAttribute("height")).toBe("941");
    expect(dialog()?.querySelector("img")?.className).toContain("object-contain");
    expect(findButton("작성하기")?.className).toContain("bg-[var(--seasonal-card-accent)]");
    expect(findButton("작성하기")?.className).not.toContain("bg-[#c62026]");
    expect(findButton("작성하기")?.className).not.toContain("disabled:bg-[#e8dcdc]");
    expect(findButton("작성하기")?.className).toContain("disabled:opacity-50");

    await act(async () => (await waitForEnabled("작성하기")).click());
    expect(dialog()?.querySelector("video source")?.getAttribute("src")).toContain(
      "christmas_card_A.mp4",
    );
    const christmasFormListButton = Array.from(dialog()!.querySelectorAll("button")).find(
      (button) => button.textContent?.includes("목록 보기"),
    );
    expect(christmasFormListButton?.className).toContain("hover:bg-[#f7e7cf]");
  });

  it("현재 활성 시즌의 디자인·제한 조회·목록 조회에 신년 이벤트를 사용한다", async () => {
    await render();
    act(() => useGuestbookDialogStore.getState().setOpen(true));

    await vi.waitFor(() => expect(mockLoadLimitStatus).toHaveBeenCalled());
    expect(mockLoadLimitStatus.mock.calls[0]?.[1]).toBe("newyear");
    expect(dialog()?.querySelector("img")?.className).toContain("object-contain");
    expect(dialog()?.querySelector("img")?.getAttribute("width")).toBe("372");
    expect(dialog()?.querySelector("img")?.getAttribute("height")).toBe("512");

    const writeButton = await waitForEnabled("작성하기");
    expect(writeButton.className).toContain("bg-[#c62026]");
    expect(writeButton.className).toContain("hover:bg-[#a81b20]");
    expect(writeButton.className).toContain("disabled:bg-[#e8dcdc]");
    await act(async () => writeButton.click());
    expect(dialog()?.querySelector("video source")?.getAttribute("src")).toContain(
      "wish_card_A.mp4",
    );

    const listButton = Array.from(dialog()!.querySelectorAll("button")).find((button) =>
      button.textContent?.includes("목록 보기"),
    );
    mockLoadCards.mockResolvedValueOnce({
      cards: [
        {
          id: 23,
          created_at: "2026-12-24T00:00:00.000Z",
          nickname: "크리스마스 카드",
          content: "메리 크리스마스",
          event_type: "christmas",
          user_id: null,
        },
      ],
      totalCount: 1,
    });
    await act(async () => listButton?.click());
    await vi.waitFor(() => expect(mockLoadCards).toHaveBeenCalled());
    expect(mockLoadCards.mock.calls[0]?.[1]).toBe("all");
    expect(dialog()?.querySelector('[role="tablist"]')?.textContent).toBe(
      "전체새해 소원크리스마스",
    );
    expect(
      Array.from(dialog()?.querySelectorAll('[role="tab"]') ?? []).map((tab) =>
        tab.className.includes("w-[6.5rem]"),
      ),
    ).toEqual([true, true, true]);
    expect(findTab("전체")?.getAttribute("aria-selected")).toBe("true");
    expect(findButton("신년 카드 작성하기")).not.toBeUndefined();

    const allTab = findTab("전체") as HTMLButtonElement;
    await act(async () => {
      allTab.focus();
      allTab.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true }));
    });
    expect(dialog()).not.toBeNull();
    expect(findTab("전체")?.getAttribute("aria-selected")).toBe("true");
    await act(async () => {
      allTab.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    });
    expect(document.activeElement).toBe(findTab("새해 소원"));
    expect(findTab("전체")?.getAttribute("aria-selected")).toBe("true");

    await act(async () => (findTab("크리스마스") as HTMLButtonElement).click());
    await vi.waitFor(() =>
      expect(mockLoadCards.mock.calls.some((call) => call[1] === "christmas")).toBe(true),
    );
    expect(dialog()?.querySelector('[data-slot="dialog-title"]')?.textContent).toBe(
      "크리스마스 카드 목록",
    );
    expect(dialog()?.style.getPropertyValue("--seasonal-card-paper-secondary")).toBe("#fbefdc");
    expect(findTab("크리스마스")?.getAttribute("aria-selected")).toBe("true");
    expect(findButton("신년 카드 작성하기")).not.toBeUndefined();
    await act(async () => (findTab("전체") as HTMLButtonElement).click());
    await vi.waitFor(() =>
      expect(mockLoadCards.mock.calls.some((call) => call[1] === "all")).toBe(true),
    );
    expect(dialog()?.querySelector('[data-slot="dialog-title"]')?.textContent).toBe(
      "전체 카드 목록",
    );
    expect(findTab("전체")?.getAttribute("aria-selected")).toBe("true");
    expect(dialog()?.style.getPropertyValue("--seasonal-card-paper-secondary")).toBe("#f8e2e6");
    const christmasCard = await vi.waitFor(() => {
      const card = dialog()?.querySelector<HTMLButtonElement>(
        'button[aria-label="크리스마스 카드님의 카드 보기"]',
      );
      expect(card).not.toBeNull();
      return card!;
    });
    await act(async () => christmasCard.click());
    const detailListButton = findButton("목록 보기");
    expect(detailListButton?.className).toContain("hover:bg-[#f7e7cf]");
    expect(detailListButton?.className).not.toContain("hover:bg-[#f8e2e6]");
    await act(async () => detailListButton?.click());
    await act(async () => (findTab("새해 소원") as HTMLButtonElement).click());
    await vi.waitFor(() =>
      expect(mockLoadCards.mock.calls.some((call) => call[1] === "newyear")).toBe(true),
    );
    expect(dialog()?.querySelector('[data-slot="dialog-title"]')?.textContent).toBe(
      "새해 소원 카드 목록",
    );
  });

  it("presentation 테마 색상을 공통 카드 화면의 CSS 변수로 적용한다", async () => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () =>
      root!.render(
        <DialogHarness
          onSubmit={vi.fn()}
          presentation={{
            ...CHRISTMAS_CARD_DESIGN,
            theme: { accent: "#123456", text: "#234567" },
          }}
        />,
      ),
    );

    expect(dialog()?.style.getPropertyValue("--seasonal-card-accent")).toBe("#123456");
    expect(dialog()?.style.getPropertyValue("--seasonal-card-text")).toBe("#234567");
    expect(dialog()?.style.getPropertyValue("--seasonal-card-background-image")).toBe(
      'url("/assets/images/christmas_card_bg.webp")',
    );
  });

  it("신년 디자인과 연분홍 편지지 테마를 공통 화면에 적용한다", async () => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () =>
      root!.render(<DialogHarness onSubmit={vi.fn()} presentation={NEW_YEAR_WISH_CARD_DESIGN} />),
    );

    expect(dialog()?.style.getPropertyValue("--seasonal-card-background-image")).toBe(
      'url("/assets/images/wish_card_A.png")',
    );
    expect(dialog()?.style.getPropertyValue("--seasonal-card-paper")).toBe("#fff1f1");
    expect(dialog()?.className).toContain(
      "[&_[data-slot=dialog-close]]:hover:bg-[var(--seasonal-card-paper)]",
    );
    expect(dialog()?.style.getPropertyValue("--seasonal-card-paper-line")).toBe(
      "rgb(190 125 128 / 34%)",
    );
    expect(dialog()?.textContent).toContain("새해 소원 카드");
    await act(async () => findButton("작성하기")?.click());
    expect(dialog()?.querySelector("[data-card-message-placeholder]")?.textContent).toBe(
      "도파민또에서 소원을 빌어보세요. ✨",
    );
  });

  it("새해 영상 다시 보기 버튼에서 오프닝 재생 요청을 전달한다", async () => {
    const onReplayOpening = vi.fn();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () =>
      root!.render(
        <DialogHarness
          onReplayOpening={onReplayOpening}
          onSubmit={vi.fn()}
          presentation={NEW_YEAR_WISH_CARD_DESIGN}
        />,
      ),
    );

    await act(async () => findButton("새해 영상 다시 보기")?.click());

    expect(onReplayOpening).toHaveBeenCalledTimes(1);
  });

  it("갤러리에서 카드 작성하기를 누르면 기존 작성 화면으로 전환한다", async () => {
    await render();
    act(() => useGuestbookDialogStore.getState().setOpen(true));

    const listButton = Array.from(dialog()!.querySelectorAll("button")).find((button) =>
      button.textContent?.includes("목록 보기"),
    );
    await act(async () => listButton?.click());
    await vi.waitFor(() =>
      expect(
        Array.from(dialog()!.querySelectorAll("button")).find((button) =>
          button.textContent?.includes("카드 작성하기"),
        ),
      ).not.toBeUndefined(),
    );

    const writeButton = await waitForEnabled("카드 작성하기");
    expect(writeButton?.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    await act(async () => writeButton?.click());

    expect(dialog()?.querySelector('[data-slot="dialog-title"]')?.textContent).toBe(
      "카드 작성하기",
    );
    expect(dialog()?.querySelector("#seasonal-card-message")).not.toBeNull();
    expect(document.querySelector('[data-slot="dialog-overlay"]')).not.toBeNull();
    const formListButton = Array.from(dialog()!.querySelectorAll("button")).find((button) =>
      button.textContent?.includes("목록 보기"),
    );
    expect(formListButton?.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    expect(formListButton?.className).toContain("hover:bg-[#f8e2e6]");
    await act(async () => formListButton?.click());
    expect(dialog()?.querySelector('[data-slot="dialog-title"]')?.textContent).toBe(
      "전체 카드 목록",
    );
  });

  it("신년 카드 저장 후 목록 보기는 전체 탭 첫 페이지로 이동한다", async () => {
    const savedCard: SeasonalCard = {
      id: 42,
      created_at: "2026-12-26T00:00:00.000Z",
      nickname: "테스트 사용자",
      content: "새해 복 많이 받으세요",
      event_type: "newyear",
      user_id: "user-1",
    };
    mockCreateCard.mockResolvedValue(savedCard);
    await render();
    act(() => useGuestbookDialogStore.getState().setOpen(true));

    await act(async () => findButton("목록 보기")?.click());
    await vi.waitFor(() => expect(findTab("새해 소원")).not.toBeUndefined());
    await act(async () => (findTab("전체") as HTMLButtonElement).click());
    await vi.waitFor(() =>
      expect(mockLoadCards.mock.calls.some((call) => call[1] === "all")).toBe(true),
    );
    const allCallsBeforeSave = mockLoadCards.mock.calls.filter((call) => call[1] === "all").length;

    await act(async () => (await waitForEnabled("신년 카드 작성하기")).click());
    const message = dialog()!.querySelector<HTMLTextAreaElement>("#seasonal-card-message")!;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
      setter.call(message, savedCard.content);
      message.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () =>
      dialog()!
        .querySelector<HTMLFormElement>("form")!
        .dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })),
    );
    await vi.waitFor(() => expect(dialog()?.textContent).toContain("카드 작성 완료"));
    await act(async () => findButton("목록 보기")?.click());

    expect(findTab("전체")?.getAttribute("aria-selected")).toBe("true");
    await vi.waitFor(() =>
      expect(mockLoadCards.mock.calls.filter((call) => call[1] === "all").length).toBeGreaterThan(
        allCallsBeforeSave,
      ),
    );
    expect(mockLoadCards.mock.calls.at(-1)?.[2]).toBe(1);
  });

  it("목록 보기는 전체 화면에서 저장된 카드 목록을 열고 상세 보기로 이동한다", async () => {
    await render();
    mockLoadCards.mockResolvedValueOnce({
      cards: [
        {
          id: 1,
          created_at: "2026-11-10T00:00:00.000Z",
          nickname: "눈사람",
          content: "따뜻한 겨울 보내세요!",
          event_type: "newyear",
          user_id: "user-1",
        },
      ],
      totalCount: 1,
    });
    act(() => useGuestbookDialogStore.getState().setOpen(true));

    const listButton = Array.from(dialog()!.querySelectorAll("button")).find((button) =>
      button.textContent?.includes("목록 보기"),
    );

    expect(listButton?.disabled).toBe(false);
    await act(async () => listButton?.click());

    expect(dialog()?.className).toContain("!w-screen");
    expect(document.querySelector(".seasonal-card-menu-scrollbar")).toBeNull();
    const overlay = document.querySelector<HTMLElement>('[data-slot="dialog-overlay"]');
    expect(overlay).not.toBeNull();
    expect(overlay?.className).toContain("bg-black/50");
    expect(dialog()?.className).toContain("!bg-transparent");
    expect(dialog()?.querySelector("section")?.className).toContain("max-w-6xl");
    expect(dialog()?.textContent).toContain("1 / 1");
    expect(dialog()?.textContent).toContain("카드 작성하기");
    const galleryActions = Array.from(dialog()!.querySelectorAll("button")).filter((button) =>
      button.textContent?.includes("카드 작성하기"),
    );
    expect(galleryActions).toHaveLength(1);
    expect(galleryActions[0]?.className).toContain("font-display");
    expect(galleryActions[0]?.className).toContain("w-full");
    expect(galleryActions[0]?.className).toContain("sm:w-auto");
    expect(galleryActions[0]?.className).toContain("has-[>svg]:px-2");
    expect(galleryActions[0]?.className).not.toContain("has-[>svg]:px-3");
    expect(galleryActions[0]?.className).toContain("bg-[#c62026]");
    expect(galleryActions[0]?.querySelector("span")).toBeNull();
    expect(galleryActions[0]?.querySelector("svg")?.classList.contains("absolute")).toBe(false);
    expect(galleryActions[0]?.parentElement?.className).toContain("justify-center");
    await vi.waitFor(() =>
      expect(dialog()?.querySelector('button[aria-label="눈사람님의 카드 보기"]')).not.toBeNull(),
    );
    const cardButton = dialog()?.querySelector<HTMLButtonElement>(
      'button[aria-label="눈사람님의 카드 보기"]',
    );
    expect(cardButton?.textContent).toContain("따뜻한 겨울 보내세요!");
    expect(cardButton?.className).toContain("seasonal-card-tile");
    expect(cardButton?.className).toContain("before:bg-[length:100%_auto]");
    expect(cardButton?.className).toContain("before:bg-no-repeat");
    expect(cardButton?.className).toContain("before:bg-center");
    expect(cardButton?.className).toContain("before:opacity-20");
    expect(cardButton?.className).toContain("border-[#e6d3b4]");
    expect(cardButton?.className).toContain("bg-[#fbddea]");
    expect(cardButton?.className).toContain("shadow-[0_2px_8px_rgba(113,59,32,0.08)]");
    expect(cardButton?.className).toContain("hover:bg-[#f5d5e2]");
    expect(cardButton?.className).toContain("hover:border-[#c8a88b]");
    expect(cardButton?.className).toContain(
      "hover:shadow-[inset_0_0_18px_rgba(255,255,255,0.55),0_4px_18px_rgba(113,59,32,0.16)]",
    );
    expect(cardButton?.className).toContain("focus-visible:outline-2");
    expect(cardButton?.className).toContain("focus-visible:outline-offset-2");
    expect(cardButton?.className).toContain("focus-visible:outline-[#dda65a]");
    const cardGrid = dialog()?.querySelector("ul");
    expect(cardGrid?.className).not.toContain("pr-2");
    expect(cardGrid?.className).toContain("pl-1");
    expect(cardGrid?.className).toContain("pb-3");
    expect(cardGrid?.className).toContain("grid-rows-[repeat(6,minmax(19rem,auto))]");
    expect(cardGrid?.className).toContain("sm:grid-rows-[repeat(3,minmax(19rem,auto))]");
    expect(cardGrid?.className).toContain("lg:grid-rows-[repeat(2,minmax(19rem,auto))]");
    expect(cardGrid?.parentElement?.className).toContain("lg:min-h-[38.75rem]");
    expect(cardGrid?.querySelectorAll("li")).toHaveLength(1);
    expect(cardGrid?.querySelector("span.truncate")?.className).toContain("text-right");
    expect(cardGrid?.querySelector("time")?.className).toContain("text-right");

    await act(async () => cardButton?.click());
    expect(dialog()?.textContent).toContain("카드 상세 보기");
    expect(dialog()?.querySelector("section")?.className).not.toContain(
      "h-[min(calc(100dvh-2rem),53.56rem)]",
    );
    expect(dialog()?.querySelector("section")?.className).not.toContain("lg:h-[min(");
    expect(dialog()?.querySelector("section")?.className).toContain(
      "max-w-[min(72rem,calc((100dvh-18rem)*16/9+4rem))]",
    );
    expect(dialog()?.querySelector("section")?.className).toContain(
      "border-[var(--seasonal-card-text-secondary)]",
    );
    expect(dialog()?.textContent).toContain("From. 눈사람");
    expect(dialog()?.textContent).toContain("따뜻한 겨울 보내세요!");
    const detailButton = Array.from(dialog()!.querySelectorAll("button")).find((button) =>
      button.textContent?.includes("목록 보기"),
    );
    expect(detailButton?.parentElement?.className).toContain("justify-between");
    expect(detailButton?.parentElement?.className).not.toContain("lg:mt-auto");
    expect(detailButton?.parentElement?.className).not.toContain("sm:mt-5");
    expect(detailButton?.parentElement?.parentElement?.className).not.toContain("lg:flex-1");
    expect(detailButton?.parentElement?.parentElement?.className).toContain(
      "seasonal-card-scrollbar",
    );
    expect(detailButton?.className).toContain("font-display");
    expect(detailButton?.hasAttribute("autofocus")).toBe(false);
    expect(detailButton?.className).toContain("w-full");
    expect(detailButton?.className).toContain("sm:w-32");
    expect(detailButton?.className).toContain("border-[var(--seasonal-card-text-secondary)]");
    expect(detailButton?.parentElement?.className).toContain("flex-col");
    expect(detailButton?.querySelector("span")).toBeNull();
    expect(detailButton?.querySelector("svg")?.classList.contains("lucide-list")).toBe(true);
    expect(detailButton?.parentElement?.querySelector("time")?.dateTime).toBe(
      "2026-11-10T00:00:00.000Z",
    );
    await act(async () => detailButton?.click());
    expect(dialog()?.textContent).toContain("1 / 1");

    const closeButton = dialog()?.querySelector<HTMLButtonElement>('button[aria-label="닫기"]');
    await act(async () => closeButton?.click());
    expect(document.querySelector('[data-slot="dialog-overlay"]')).toBeNull();
    expect(useGuestbookDialogStore.getState().isOpen).toBe(false);

    const reopenButton = Array.from(container!.querySelectorAll("button")).find((button) =>
      button.textContent?.includes("다시 열기"),
    );
    await act(async () => reopenButton?.click());
    await act(async () => useGuestbookDialogStore.getState().setOpen(true));
    const reopenListButton = Array.from(dialog()!.querySelectorAll("button")).find((button) =>
      button.textContent?.includes("목록 보기"),
    );
    await act(async () => reopenListButton?.click());
    await act(async () => {
      document
        .querySelector<HTMLElement>('[data-slot="dialog-overlay"]')
        ?.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true }));
    });
    expect(useGuestbookDialogStore.getState().isOpen).toBe(false);
  });

  it("신년 통합 목록에서 선택한 카드의 event_type에 맞는 상세 디자인을 사용한다", async () => {
    await render();
    mockLoadCards.mockResolvedValueOnce({
      cards: [
        {
          id: 1,
          created_at: "2026-12-25T00:00:00.000Z",
          nickname: "크리스마스 작성자",
          content: "메리 크리스마스",
          event_type: "christmas",
          user_id: null,
        },
        {
          id: 2,
          created_at: "2026-12-26T00:00:00.000Z",
          nickname: "신년 작성자",
          content: "새해 복 많이 받으세요",
          event_type: "newyear",
          user_id: null,
        },
      ],
      totalCount: 2,
    });
    act(() => useGuestbookDialogStore.getState().setOpen(true));

    const openListButton = Array.from(dialog()!.querySelectorAll("button")).find((button) =>
      button.textContent?.includes("목록 보기"),
    );
    await act(async () => openListButton?.click());
    await vi.waitFor(() =>
      expect(
        dialog()!.querySelector('button[aria-label="크리스마스 작성자님의 카드 보기"]'),
      ).not.toBeNull(),
    );
    const christmasButton = dialog()!.querySelector<HTMLButtonElement>(
      'button[aria-label="크리스마스 작성자님의 카드 보기"]',
    )!;
    await act(async () => christmasButton?.click());
    expect(dialog()?.style.getPropertyValue("--seasonal-card-paper-secondary")).toBe("#fbefdc");
    expect(dialog()?.querySelector('[data-slot="dialog-title"]')?.textContent).toBe(
      "카드 상세 보기",
    );
    expect(
      dialog()!.querySelector('source[src="/assets/media/christmas_card_A.mp4"]'),
    ).not.toBeNull();

    const detailListButton = Array.from(dialog()!.querySelectorAll("button")).find((button) =>
      button.textContent?.includes("목록 보기"),
    );
    await act(async () => detailListButton?.click());
    await vi.waitFor(() =>
      expect(
        dialog()!.querySelector('button[aria-label="신년 작성자님의 카드 보기"]'),
      ).not.toBeNull(),
    );
    const newYearButton = dialog()!.querySelector<HTMLButtonElement>(
      'button[aria-label="신년 작성자님의 카드 보기"]',
    )!;
    await act(async () => newYearButton?.click());
    expect(dialog()!.querySelector('source[src="/assets/media/wish_card_A.mp4"]')).not.toBeNull();
  });

  it("카드 목록을 불러오는 동안 여섯 장의 스켈레톤을 표시하고 실제 카드로 바꾼다", async () => {
    await render();

    let resolveCards!: (page: SeasonalCardPage) => void;
    mockLoadCards.mockReturnValueOnce(
      new Promise<SeasonalCardPage>((resolve) => {
        resolveCards = resolve;
      }),
    );

    act(() => useGuestbookDialogStore.getState().setOpen(true));
    const listButton = Array.from(dialog()!.querySelectorAll("button")).find((button) =>
      button.textContent?.includes("목록 보기"),
    );
    await act(async () => listButton?.click());

    const loadingStatus = dialog()?.querySelector('[role="status"]');
    expect(loadingStatus?.getAttribute("aria-label")).toBe("카드를 불러오고 있어요.");
    expect(loadingStatus?.querySelectorAll("li")).toHaveLength(6);
    expect(loadingStatus?.querySelector("ul")?.getAttribute("aria-hidden")).toBe("true");

    await act(async () =>
      resolveCards({
        cards: [
          {
            id: 7,
            created_at: "2026-11-11T00:00:00.000Z",
            nickname: "눈사람",
            content: "즐거운 크리스마스!",
            event_type: "newyear",
            user_id: "user-1",
          },
        ],
        totalCount: 1,
      }),
    );

    await vi.waitFor(() =>
      expect(dialog()?.querySelector('button[aria-label="눈사람님의 카드 보기"]')).not.toBeNull(),
    );
    expect(dialog()?.querySelector('[role="status"]')).toBeNull();
  });

  it("상세 보기에서 목록으로 돌아오면 보던 세로 위치를 복원한다", async () => {
    await render();
    mockLoadCards.mockResolvedValue({
      cards: [
        {
          id: 1,
          created_at: "2026-11-10T00:00:00.000Z",
          nickname: "눈사람",
          content: "따뜻한 겨울 보내세요!",
          event_type: "newyear",
          user_id: "user-1",
        },
      ],
      totalCount: 1,
    });
    act(() => useGuestbookDialogStore.getState().setOpen(true));

    const openListButton = Array.from(dialog()!.querySelectorAll("button")).find((button) =>
      button.textContent?.includes("목록 보기"),
    );
    await act(async () => openListButton?.click());
    await vi.waitFor(() =>
      expect(dialog()?.querySelector('button[aria-label="눈사람님의 카드 보기"]')).not.toBeNull(),
    );

    const scrollViewport = dialog()!.querySelector<HTMLElement>('[data-slot="carousel-content"]')!;
    scrollViewport.scrollTop = 240;
    await act(async () => scrollViewport.dispatchEvent(new Event("scroll")));
    const cardButton = dialog()!.querySelector<HTMLButtonElement>(
      'button[aria-label="눈사람님의 카드 보기"]',
    );
    await act(async () => cardButton?.click());
    const detailListButton = Array.from(dialog()!.querySelectorAll("button")).find((button) =>
      button.textContent?.includes("목록 보기"),
    );
    await act(async () => detailListButton?.click());
    await vi.waitFor(() =>
      expect(dialog()?.querySelector('button[aria-label="눈사람님의 카드 보기"]')).not.toBeNull(),
    );

    expect(dialog()!.querySelector<HTMLElement>('[data-slot="carousel-content"]')?.scrollTop).toBe(
      240,
    );
  });

  it("상세 화면의 스크롤 위치를 작성 화면에 이어받지 않는다", async () => {
    await render();
    mockLoadCards.mockResolvedValue({
      cards: [
        {
          id: 1,
          created_at: "2026-11-10T00:00:00.000Z",
          nickname: "눈사람",
          content: "따뜻한 겨울 보내세요!",
          event_type: "newyear",
          user_id: "user-1",
        },
      ],
      totalCount: 1,
    });
    act(() => useGuestbookDialogStore.getState().setOpen(true));

    const openListButton = Array.from(dialog()!.querySelectorAll("button")).find((button) =>
      button.textContent?.includes("목록 보기"),
    );
    await act(async () => openListButton?.click());
    const cardButton = await vi.waitFor(() => {
      const button = dialog()?.querySelector<HTMLButtonElement>(
        'button[aria-label="눈사람님의 카드 보기"]',
      );
      expect(button).not.toBeNull();
      return button!;
    });
    await act(async () => cardButton.click());

    const detailContent = Array.from(
      dialog()!.querySelectorAll<HTMLElement>(".seasonal-card-scrollbar"),
    ).find((element) => element.querySelector("button"))!;
    detailContent.scrollTop = 169;
    const detailListButton = Array.from(dialog()!.querySelectorAll("button")).find((button) =>
      button.textContent?.includes("목록 보기"),
    );
    await act(async () => detailListButton?.click());

    const writeButton = await vi.waitFor(() => {
      const button = Array.from(dialog()!.querySelectorAll("button")).find((candidate) =>
        candidate.textContent?.includes("카드 작성하기"),
      );
      expect(button).toBeDefined();
      return button!;
    });
    await act(async () => writeButton.click());

    expect(dialog()!.querySelector<HTMLElement>("[data-card-writing-content]")?.scrollTop).toBe(0);
  });

  it("닫기 동작은 공유 열림 상태도 초기화한다", async () => {
    await render();
    act(() => useGuestbookDialogStore.getState().setOpen(true, { x: 500, y: 300 }));
    const closeButton = dialog()!.querySelector<HTMLButtonElement>(
      "button[data-slot='dialog-close']",
    );

    await act(async () => closeButton?.click());

    expect(useGuestbookDialogStore.getState().isOpen).toBe(false);
    expect(useGuestbookDialogStore.getState().position).toBeNull();
  });

  it("작성하기는 실제 저장 폼으로 전환하고 Escape는 팝업을 닫는다", async () => {
    await render();
    act(() => useGuestbookDialogStore.getState().setOpen(true));
    const writeButton = await waitForEnabled("작성하기");

    await act(async () => writeButton?.click());
    expect(dialog()?.className).toContain("!w-screen");
    expect(document.querySelector('[data-slot="dialog-overlay"]')?.className).toContain(
      "bg-black/50",
    );
    expect(dialog()?.className).toContain("!bg-transparent");
    expect(dialog()?.querySelector("section")?.className).toContain(
      "max-w-[min(72rem,calc((100dvh-21rem)*16/9+5rem))]",
    );
    expect(dialog()?.querySelector("section")?.className).toContain("max-h-[calc(100dvh-2rem)]");
    expect(dialog()?.querySelector("section")?.className).toContain("overflow-hidden");
    expect(dialog()?.querySelector("section")?.className).not.toContain("h-full");
    // 헤더 닫기 버튼의 세로 가운데 정렬을 공통 dialog-close 위치 클래스가 덮어쓰지 않아야 한다
    expect(dialog()?.className).not.toContain("[&_[data-slot=dialog-close]]:top-1");
    const writingContent = dialog()?.querySelector("[data-card-writing-content]");
    expect(writingContent?.className).toContain("min-h-0");
    expect(writingContent?.className).toContain("flex-1");
    expect(writingContent?.className).toContain("overflow-y-auto");
    expect(writingContent?.className).toContain("seasonal-card-scrollbar");
    expect(dialog()?.querySelector("section")?.className).not.toContain("lg:h-[min(");
    expect(dialog()?.querySelector("#seasonal-card-nickname")).not.toBeNull();
    expect(dialog()?.querySelector("#seasonal-card-message")).not.toBeNull();
    const headerCloseButton =
      dialog()?.querySelector<HTMLButtonElement>('button[aria-label="닫기"]');
    expect(headerCloseButton?.className).toContain("hover:bg-transparent");
    expect(headerCloseButton?.className).not.toContain("hover:bg-[#f7e7cf]");
    const formButtons = Array.from(dialog()!.querySelectorAll("form button"));
    expect(
      formButtons.every(
        (button) =>
          button.className.includes("font-display") &&
          button.className.includes("w-full") &&
          button.className.includes("sm:w-32") &&
          button.className.includes("h-12") &&
          button.querySelector("span") === null,
      ),
    ).toBe(true);
    expect(formButtons[0]?.parentElement?.className).toContain("flex-col");
    expect(formButtons[0]?.parentElement?.className).toContain("sm:flex-row");
    expect(dialog()?.querySelector<HTMLInputElement>("#seasonal-card-nickname")?.value).toBe(
      "테스트 사용자",
    );
    expect(dialog()?.querySelector<HTMLInputElement>("#seasonal-card-nickname")?.readOnly).toBe(
      false,
    );
    expect(dialog()?.textContent).not.toContain("카드 저장 기능은 준비 중이에요.");
    expect(
      Array.from(dialog()!.querySelectorAll("button")).some((button) =>
        button.textContent?.includes("목록 보기"),
      ),
    ).toBe(true);
    expect(dialog()?.querySelector<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(
      true,
    );

    await act(async () => {
      dialog()
        ?.querySelector<HTMLTextAreaElement>("#seasonal-card-message")
        ?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });

    expect(useGuestbookDialogStore.getState().isOpen).toBe(false);
  });

  it("작성 요청 중 닫고 다시 열어도 늦은 응답이 선택 화면을 바꾸지 않는다", async () => {
    let resolveSubmit!: () => void;
    const onSubmit = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveSubmit = resolve;
        }),
    );
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => root!.render(<DialogHarness onSubmit={onSubmit} />));

    const writeButton = Array.from(dialog()!.querySelectorAll("button")).find((button) =>
      button.textContent?.includes("작성하기"),
    );
    await act(async () => writeButton?.click());
    const message = dialog()!.querySelector<HTMLTextAreaElement>("#seasonal-card-message")!;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
      setter.call(message, "따뜻한 겨울 보내세요!");
      message.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () =>
      dialog()!
        .querySelector<HTMLFormElement>("form")!
        .dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })),
    );
    expect(onSubmit).toHaveBeenCalledOnce();

    await act(async () =>
      dialog()!.querySelector<HTMLButtonElement>("button[data-slot='dialog-close']")!.click(),
    );
    await act(async () => container!.querySelector<HTMLButtonElement>("button")!.click());
    expect(dialog()?.textContent).toContain("목록 보기");

    await act(async () => resolveSubmit());
    expect(dialog()?.textContent).toContain("목록 보기");
    expect(dialog()?.textContent).not.toContain("카드를 남겼어요");
  });

  it("저장 완료 화면은 목록 준비 화면과 같은 폭으로 표시한다", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => root!.render(<DialogHarness onSubmit={onSubmit} />));

    const writeButton = Array.from(dialog()!.querySelectorAll("button")).find((button) =>
      button.textContent?.includes("작성하기"),
    );
    await act(async () => writeButton?.click());
    const message = dialog()!.querySelector<HTMLTextAreaElement>("#seasonal-card-message")!;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
      setter.call(message, "따뜻한 겨울 보내세요!");
      message.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () =>
      dialog()!
        .querySelector<HTMLFormElement>("form")!
        .dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })),
    );

    expect(dialog()?.querySelector("section")?.className).toContain("max-w-md");
    expect(dialog()?.querySelector("section")?.className).not.toContain("max-w-6xl");
    expect(dialog()?.querySelector('[role="status"]')?.textContent).toContain("카드를 남겼어요");
  });

  it("카드 저장에 성공하면 작은 완료 팝업을 표시한다", async () => {
    const savedCard: SeasonalCard = {
      id: 2,
      created_at: "2026-11-10T00:00:00.000Z",
      nickname: "눈사람",
      content: "따뜻한 겨울 보내세요!",
      event_type: "christmas",
      user_id: "user-1",
    };
    const onSubmit = vi.fn().mockResolvedValue(savedCard);
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () => root!.render(<DialogHarness onSubmit={onSubmit} />));

    const writeButton = Array.from(dialog()!.querySelectorAll("button")).find((button) =>
      button.textContent?.includes("작성하기"),
    );
    await act(async () => writeButton?.click());
    const message = dialog()!.querySelector<HTMLTextAreaElement>("#seasonal-card-message")!;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
      setter.call(message, savedCard.content);
      message.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () =>
      dialog()!
        .querySelector<HTMLFormElement>("form")!
        .dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })),
    );

    expect(onSubmit).toHaveBeenCalledOnce();
    expect(dialog()?.querySelector("section")?.className).toContain("max-w-md");
    expect(dialog()?.querySelector('[role="status"]')?.textContent).toContain("카드를 남겼어요");
    expect(dialog()?.textContent).toContain("목록 보기");
    expect(dialog()?.textContent).toContain("닫기");
    expect(dialog()?.textContent).not.toContain("카드 상세 보기");
    expect(dialog()?.querySelector('[data-slot="dialog-title"]')?.textContent).toBe(
      "카드 작성 완료",
    );
    expect(
      Array.from(dialog()!.querySelectorAll("[data-card-writing-content] button")).every((button) =>
        button.className.includes("font-display"),
      ),
    ).toBe(true);
  });

  describe("작성 가능 여부", () => {
    // 재진입 시 캐시를 확인하도록 QueryClient를 유지하고, 실패를 바로 확인하도록 재시도를 끈다.
    function LimitHarness({
      onLoadLimitStatus,
      onSubmit,
    }: {
      onLoadLimitStatus: () => Promise<SeasonalCardLimitStatus>;
      onSubmit?: (nickname: string, message: string) => Promise<void | SeasonalCard>;
    }) {
      const [queryClient] = useState(
        () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
      );
      const [open, setOpen] = useState(true);
      const boundaryRef = useRef<HTMLDivElement>(null);
      return (
        <QueryClientProvider client={queryClient}>
          <div ref={boundaryRef}>
            <button onClick={() => setOpen(true)} type="button">
              다시 열기
            </button>
            <SeasonalCardDialog
              boundaryRef={boundaryRef}
              eventType="newyear"
              nickname="눈사람"
              onLoadLimitStatus={onLoadLimitStatus}
              onOpenChange={setOpen}
              onSubmit={onSubmit ?? vi.fn().mockResolvedValue(undefined)}
              open={open}
              position={null}
              presentation={NEW_YEAR_WISH_CARD_DESIGN}
              primaryButtonClassName={newYearSeasonalCardButtonClassNames.primary}
              secondaryButtonClassName={newYearSeasonalCardButtonClassNames.secondary}
            />
          </div>
        </QueryClientProvider>
      );
    }

    async function renderLimit(props: Parameters<typeof LimitHarness>[0]) {
      container = document.createElement("div");
      document.body.appendChild(container);
      root = createRoot(container);
      await act(async () => root!.render(<LimitHarness {...props} />));
    }

    const status = (
      reason: SeasonalCardLimitStatus["reason"],
      retryAfterMs = 0,
    ): SeasonalCardLimitStatus => ({ reason, retryAfterMs });
    const describedText = (button: HTMLButtonElement | undefined) => {
      const id = button?.getAttribute("aria-describedby");
      return id ? (document.getElementById(id)?.textContent ?? "") : "";
    };
    async function writeMessage(value: string) {
      const message = dialog()!.querySelector<HTMLTextAreaElement>("#seasonal-card-message")!;
      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(
          HTMLTextAreaElement.prototype,
          "value",
        )!.set!;
        setter.call(message, value);
        message.dispatchEvent(new Event("input", { bubbles: true }));
      });
    }
    const submitForm = () =>
      act(async () =>
        dialog()!
          .querySelector<HTMLFormElement>("form")!
          .dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })),
      );
    const submitButton = () =>
      dialog()!.querySelector<HTMLButtonElement>('form button[type="submit"]')!;

    it("조회가 끝나기 전에는 문구 없이 메뉴의 작성하기 버튼을 잠근다", async () => {
      await renderLimit({ onLoadLimitStatus: () => new Promise(() => {}) });

      expect(findButton("작성하기")?.disabled).toBe(true);
      expect(findButton("작성하기")?.getAttribute("aria-describedby")).toBeNull();
    });

    it.each([
      ["CARD_EVENT_LIMIT", "이 이벤트에서 작성할 수 있는 카드 수를 모두 사용했어요."],
      ["CARD_GLOBAL_LIMIT", "카드 작성이 마감되었어요."],
      ["CARD_EVENT_CLOSED", "이 이벤트의 카드 작성이 마감되었어요."],
    ] as const)(
      "%s이면 메뉴와 목록의 작성하기 버튼을 잠그고 미리 안내한다",
      async (reason, expected) => {
        const onLoadLimitStatus = vi.fn().mockResolvedValue(status(reason));
        await renderLimit({ onLoadLimitStatus });

        await vi.waitFor(() => expect(describedText(findButton("작성하기"))).toBe(expected));
        expect(findButton("작성하기")?.disabled).toBe(true);
        expect(findButton("작성하기")?.className).toContain("disabled:bg-[#e8dcdc]");
        expect(findButton("작성하기")?.className).toContain("disabled:opacity-100");

        await act(async () => findButton("목록 보기")?.click());
        expect(findButton("카드 작성하기")?.disabled).toBe(true);
        expect(findButton("카드 작성하기")?.className).toContain("disabled:bg-[#e8dcdc]");
        expect(findButton("카드 작성하기")?.className).toContain("disabled:opacity-100");
        expect(describedText(findButton("카드 작성하기"))).toBe(expected);
        // 화면 전환은 같은 조회 결과를 쓰므로 다시 조회하지 않는다.
        expect(onLoadLimitStatus).toHaveBeenCalledOnce();
      },
    );

    it.each([
      ["CARD_EVENT_LIMIT", () => Promise.resolve(status("CARD_EVENT_LIMIT"))],
      ["CARD_GLOBAL_LIMIT", () => Promise.resolve(status("CARD_GLOBAL_LIMIT"))],
      ["조회 실패", () => Promise.reject(new Error("network"))],
    ] as const)(
      "목록의 %s 안내는 카드 작성하기 버튼 바로 왼쪽에 함께 우측 정렬하고 좁은 화면에서는 버튼 위에 둔다",
      async (_label, onLoadLimitStatus) => {
        await renderLimit({ onLoadLimitStatus });
        await act(async () => findButton("목록 보기")?.click());
        await vi.waitFor(() => expect(describedText(findButton("카드 작성하기"))).not.toBe(""));

        const writeButton = findButton("카드 작성하기")!;
        const notice = document.getElementById(writeButton.getAttribute("aria-describedby")!)!;
        const footer = writeButton.parentElement!;
        expect(footer.getAttribute("data-slot")).toBe("dialog-footer");
        expect(notice.parentElement).toBe(footer);
        expect(notice.nextElementSibling).toBe(writeButton);
        // 문서 순서대로 좁은 화면에서는 위아래(flex-col), sm 이상에서는 한 줄로 우측 정렬·수직 중앙 정렬한다.
        expect(footer.className).toContain("flex-col");
        expect(footer.className).not.toContain("flex-col-reverse");
        expect(footer.className).toContain("sm:flex-row");
        expect(footer.className).toContain("sm:justify-end");
        expect(footer.className).toContain("sm:items-center");
        // 기존 경고 문구 스타일(레드 톤·아이콘)을 유지한다.
        expect(notice.className).toContain("text-[#b4232c]");
        expect(notice.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
      },
    );

    it("작성 간격 제한은 작성 화면 진입을 막지 않고 작성 화면에서 남은 시간을 안내한다", async () => {
      await renderLimit({
        onLoadLimitStatus: vi.fn().mockResolvedValue(status("CARD_RATE_LIMIT", 7000)),
      });

      const writeButton = await waitForEnabled("작성하기");
      await act(async () => writeButton.click());
      await writeMessage("메리 크리스마스");

      await vi.waitFor(() =>
        expect(describedText(submitButton())).toMatch(/^[67]초 뒤에 다시 쓸 수 있어요\.$/),
      );
      expect(submitButton().disabled).toBe(true);
    });

    it("조회 실패는 제한 안내와 구분해 재시도 안내를 보여 주고 자동 재조회에 성공하면 버튼을 켠다", async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      try {
        const onLoadLimitStatus = vi
          .fn()
          .mockRejectedValueOnce(new Error("network"))
          .mockResolvedValue(status(null));
        await renderLimit({ onLoadLimitStatus });

        await vi.waitFor(() =>
          expect(describedText(findButton("작성하기"))).toBe(
            "작성 가능 여부를 확인하지 못했어요. 잠시 후 다시 시도해 주세요.",
          ),
        );
        expect(findButton("작성하기")?.disabled).toBe(true);

        await act(async () => vi.advanceTimersByTime(10_000));
        await vi.waitFor(() => expect(findButton("작성하기")?.disabled).toBe(false));
        expect(describedText(findButton("작성하기"))).toBe("");
        expect(onLoadLimitStatus).toHaveBeenCalledTimes(2);
      } finally {
        vi.useRealTimers();
      }
    });

    it.each([
      [
        "CARD_EVENT_LIMIT",
        status("CARD_EVENT_LIMIT"),
        /^이 이벤트에서 작성할 수 있는 카드 수를 모두 사용했어요\.$/,
      ],
      ["CARD_RATE_LIMIT", status("CARD_RATE_LIMIT", 7000), /^[67]초 뒤에 다시 쓸 수 있어요\.$/],
      ["CARD_GLOBAL_LIMIT", status("CARD_GLOBAL_LIMIT"), /^카드 작성이 마감되었어요\.$/],
    ] as const)(
      "조회 후 다른 요청으로 %s에 걸려 저장이 거부되면 다시 조회해 안내를 바꾸고 작성 내용을 유지한다",
      async (reason, refreshed, expected) => {
        const onLoadLimitStatus = vi
          .fn()
          .mockResolvedValueOnce(status(null))
          .mockResolvedValueOnce(refreshed);
        const onSubmit = vi.fn().mockRejectedValueOnce({ code: "P0001", message: reason });
        await renderLimit({ onLoadLimitStatus, onSubmit });

        await act(async () => (await waitForEnabled("작성하기")).click());
        await writeMessage("따뜻한 겨울 보내세요!");
        await submitForm();

        expect(onLoadLimitStatus).toHaveBeenCalledTimes(2);
        await vi.waitFor(() => expect(describedText(submitButton())).toMatch(expected));
        expect(submitButton().disabled).toBe(true);
        expect(dialog()!.querySelector('[role="alert"]')).toBeNull();
        expect(dialog()!.querySelector<HTMLTextAreaElement>("#seasonal-card-message")!.value).toBe(
          "따뜻한 겨울 보내세요!",
        );
        expect(dialog()?.querySelector('[data-slot="dialog-title"]')?.textContent).toBe(
          "카드 작성하기",
        );
      },
    );

    it("모달을 다시 열면 캐시된 상태를 먼저 보여 주고 다시 조회한다", async () => {
      let resolveSecond!: (value: SeasonalCardLimitStatus) => void;
      const onLoadLimitStatus = vi
        .fn()
        .mockResolvedValueOnce(status("CARD_EVENT_LIMIT"))
        .mockReturnValueOnce(
          new Promise<SeasonalCardLimitStatus>((resolve) => {
            resolveSecond = resolve;
          }),
        );
      await renderLimit({ onLoadLimitStatus });
      await vi.waitFor(() =>
        expect(describedText(findButton("작성하기"))).toBe(
          "이 이벤트에서 작성할 수 있는 카드 수를 모두 사용했어요.",
        ),
      );

      await act(async () =>
        dialog()!.querySelector<HTMLButtonElement>("button[data-slot='dialog-close']")!.click(),
      );
      await act(async () => container!.querySelector<HTMLButtonElement>("button")!.click());

      expect(onLoadLimitStatus).toHaveBeenCalledTimes(2);
      expect(findButton("작성하기")?.disabled).toBe(true);
      expect(describedText(findButton("작성하기"))).toBe(
        "이 이벤트에서 작성할 수 있는 카드 수를 모두 사용했어요.",
      );

      await act(async () => resolveSecond(status(null)));
      await vi.waitFor(() => expect(findButton("작성하기")?.disabled).toBe(false));
    });

    it("카드 작성에 성공하면 위젯의 목록 무효화와 함께 작성 가능 여부를 다시 조회한다", async () => {
      mockCreateCard.mockResolvedValueOnce(undefined);
      mockLoadLimitStatus
        .mockResolvedValueOnce(status(null))
        .mockResolvedValueOnce(status("CARD_RATE_LIMIT", 10_000));
      await render();
      act(() => useGuestbookDialogStore.getState().setOpen(true));

      await act(async () => (await waitForEnabled("작성하기")).click());
      await writeMessage("따뜻한 겨울 보내세요!");
      await submitForm();

      expect(mockCreateCard).toHaveBeenCalledOnce();
      expect(mockCreateCard.mock.calls[0]?.[1]).toBe("newyear");
      await vi.waitFor(() => expect(mockLoadLimitStatus).toHaveBeenCalledTimes(2));
      expect(dialog()?.querySelector('[role="status"]')?.textContent).toContain("소원을 남겼어요!");
      const completionImage = dialog()?.querySelector("img");
      expect(completionImage?.getAttribute("src")).toContain("newyear-card-complete-sheep.webp");
      expect(completionImage?.getAttribute("width")).toBe("500");
      expect(completionImage?.getAttribute("height")).toBe("512");
    });
  });
});
