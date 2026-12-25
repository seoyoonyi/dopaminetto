// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { act } from "react";
import { type Root, createRoot } from "react-dom/client";

import { SeasonalCardGallery } from "./SeasonalCardGallery";

const mockUseChristmasCardsQuery = vi.hoisted(() => vi.fn());
vi.mock("../hooks/useSeasonalCardsQuery", () => ({
  useSeasonalCardsQuery: mockUseChristmasCardsQuery,
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let container: HTMLDivElement | null = null;

class ResizeObserverStub {
  static instances: ResizeObserverStub[] = [];
  targets = new Set<Element>();

  constructor(private callback: ResizeObserverCallback) {
    ResizeObserverStub.instances.push(this);
  }

  observe(target: Element) {
    this.targets.add(target);
  }

  unobserve() {}
  disconnect() {}

  notify() {
    this.callback([], this as unknown as ResizeObserver);
  }
}

class IntersectionObserverStub {
  constructor(callback: IntersectionObserverCallback) {
    void callback;
  }

  observe() {}
  unobserve() {}
  disconnect() {}
}

beforeEach(() => {
  ResizeObserverStub.instances = [];
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
  );
  vi.stubGlobal("IntersectionObserver", IntersectionObserverStub);
  vi.stubGlobal("ResizeObserver", ResizeObserverStub);
});

afterEach(() => {
  if (root) act(() => root!.unmount());
  container?.remove();
  root = null;
  container = null;
  vi.unstubAllGlobals();
});

describe("SeasonalCardGallery", () => {
  it.each([
    ["christmas", "크리스마스"],
    ["newyear", "새해 소원"],
  ] as const)("%s 빈 목록 안내를 목록 영역 가운데에 표시한다", async (eventType, eventName) => {
    mockUseChristmasCardsQuery.mockReturnValue({
      data: { cards: [], totalCount: 0 },
      isError: false,
      isPending: false,
      isPlaceholderData: false,
      refetch: vi.fn(),
    });
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () =>
      root!.render(
        <SeasonalCardGallery
          eventType={eventType}
          eventName={eventName}
          onLoadCards={async () => ({ cards: [], totalCount: 0 })}
          onPageChange={vi.fn()}
          onSelect={vi.fn()}
          page={1}
          theme={{ textSecondary: "#224466", textStrong: "#112233" }}
        />,
      ),
    );

    const emptyMessage = container.querySelector<HTMLElement>('[role="status"]');
    expect(emptyMessage?.textContent).toBe("아직 작성된 카드가 없어요.");
    expect(emptyMessage?.className).toContain("flex-1");
    expect(emptyMessage?.className).toContain("text-base");
    expect(emptyMessage?.parentElement?.className).toContain("flex-col");
  });

  it.each([
    {
      eventType: "christmas" as const,
      classes: ["bg-transparent", "before:bg-[length:512px_512px]", "before:bg-repeat"],
      absentClasses: ["bg-[var(--seasonal-card-paper)]", "before:bg-no-repeat"],
    },
    {
      eventType: "newyear" as const,
      classes: [
        "bg-[#fbddea]",
        "hover:bg-[#f5d5e2]",
        "before:bg-[length:100%_auto]",
        "before:bg-no-repeat",
        "before:bg-center",
      ],
      absentClasses: ["bg-transparent", "before:bg-[length:512px_512px]", "before:bg-repeat"],
    },
  ])(
    "$eventType 카드 미리보기 배경을 시즌 설정에 맞춘다",
    async ({ eventType, classes, absentClasses }) => {
      mockUseChristmasCardsQuery.mockReturnValue({
        data: {
          cards: [
            {
              id: 1,
              created_at: "2026-12-25",
              nickname: "QA",
              content: "시즌 카드",
              event_type: eventType,
              user_id: null,
            },
          ],
          totalCount: 1,
        },
        isError: false,
        isPending: false,
        isPlaceholderData: false,
        refetch: vi.fn(),
      });
      container = document.createElement("div");
      document.body.appendChild(container);
      root = createRoot(container);
      await act(async () =>
        root!.render(
          <SeasonalCardGallery
            eventType={eventType}
            onLoadCards={async () => ({ cards: [], totalCount: 1 })}
            onPageChange={vi.fn()}
            onSelect={vi.fn()}
            page={1}
          />,
        ),
      );

      const card = container.querySelector<HTMLButtonElement>(".seasonal-card-tile");
      for (const className of classes) expect(card?.className).toContain(className);
      for (const className of absentClasses) expect(card?.className).not.toContain(className);
    },
  );

  it("신년 카드 목록에서 두 이벤트 카드를 각자 디자인으로 표시한다", async () => {
    mockUseChristmasCardsQuery.mockReturnValue({
      data: {
        cards: [
          {
            id: 1,
            created_at: "2026-12-25",
            nickname: "크리스마스 작성자",
            content: "메리 크리스마스",
            event_type: "christmas",
            user_id: null,
          },
          {
            id: 2,
            created_at: "2026-12-25",
            nickname: "신년 작성자",
            content: "새해 복 많이 받으세요",
            event_type: "newyear",
            user_id: null,
          },
        ],
        totalCount: 2,
      },
      isError: false,
      isPending: false,
      isPlaceholderData: false,
      refetch: vi.fn(),
    });
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () =>
      root!.render(
        <SeasonalCardGallery
          eventType="newyear"
          onLoadCards={async () => ({ cards: [], totalCount: 2 })}
          onPageChange={vi.fn()}
          onSelect={vi.fn()}
          page={1}
        />,
      ),
    );

    const christmasCard = container.querySelector<HTMLButtonElement>(
      'button[aria-label="크리스마스 작성자님의 카드 보기"]',
    );
    const newYearCard = container.querySelector<HTMLButtonElement>(
      'button[aria-label="신년 작성자님의 카드 보기"]',
    );
    expect(christmasCard?.className).toContain("bg-transparent");
    expect(christmasCard?.style.getPropertyValue("--seasonal-card-background-image")).toContain(
      "christmas_card_bg.webp",
    );
    expect(newYearCard?.className).toContain("bg-[#fbddea]");
    expect(newYearCard?.style.getPropertyValue("--seasonal-card-background-image")).toContain(
      "wish_card_A.png",
    );
  });

  it("내 카드에 키보드 포커스하면 소유 설명 툴팁을 표시한다", async () => {
    mockUseChristmasCardsQuery.mockReturnValue({
      data: {
        cards: [
          {
            id: 1,
            created_at: "2026-11-12",
            nickname: "QA_나1",
            content: "내 카드",
            event_type: "christmas",
            user_id: "user-1",
          },
          {
            id: 2,
            created_at: "2026-11-12",
            nickname: "웰컴카드",
            content: "다른 사람 카드",
            event_type: "christmas",
            user_id: null,
          },
        ],
        totalCount: 2,
      },
      isError: false,
      isPending: false,
      isPlaceholderData: false,
      refetch: vi.fn(),
    });
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    await act(async () =>
      root!.render(
        <SeasonalCardGallery
          eventType="christmas"
          userId="user-1"
          onLoadCards={async () => ({ cards: [], totalCount: 2 })}
          onPageChange={vi.fn()}
          onSelect={vi.fn()}
          page={1}
          theme={{ textSecondary: "#224466", textStrong: "#112233" }}
        />,
      ),
    );
    expect(container.querySelectorAll('[data-owned-card="true"]')).toHaveLength(1);
    expect(
      container
        .querySelector('[aria-label^="웰컴카드님의 카드 보기"]')
        ?.getAttribute("data-owned-card"),
    ).toBeNull();
    const ownedCard = container.querySelector<HTMLButtonElement>('[data-owned-card="true"]');
    expect(ownedCard?.querySelector("svg")).toBeTruthy();
    expect(ownedCard?.getAttribute("aria-label")).toBe("QA_나1님의 카드 보기, 내가 작성한 카드");
    vi.spyOn(ownedCard!, "matches").mockImplementation((selector) => selector === ":focus-visible");

    await act(async () => {
      ownedCard?.focus();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    const tooltip = document.body.querySelector<HTMLElement>('[data-slot="tooltip-content"]');
    expect(tooltip?.textContent).toContain("내가 작성한 카드");
    expect(tooltip?.style.getPropertyValue("--seasonal-card-text-secondary")).toBe("#224466");
    expect(tooltip?.style.getPropertyValue("--seasonal-card-text-strong")).toBe("#112233");
  });

  it("프로그램 포커스 복원은 내 카드 툴팁을 열지 않는다", async () => {
    mockUseChristmasCardsQuery.mockReturnValue({
      data: {
        cards: [
          {
            id: 1,
            created_at: "2026-11-12",
            nickname: "QA_나1",
            content: "내 카드",
            event_type: "christmas",
            user_id: "user-1",
          },
        ],
        totalCount: 1,
      },
      isError: false,
      isPending: false,
      isPlaceholderData: false,
      refetch: vi.fn(),
    });
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);

    await act(async () =>
      root!.render(
        <SeasonalCardGallery
          eventType="christmas"
          userId="user-1"
          onLoadCards={async () => ({ cards: [], totalCount: 1 })}
          onPageChange={vi.fn()}
          onSelect={vi.fn()}
          page={1}
        />,
      ),
    );

    const ownedCard = container.querySelector<HTMLButtonElement>('[data-owned-card="true"]')!;
    vi.spyOn(ownedCard, "matches").mockReturnValue(false);

    await act(async () => {
      ownedCard.focus();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(document.body.querySelector('[data-slot="tooltip-content"]')).toBeNull();
  });

  it("내 카드의 일반 영역을 호버할 때는 소유 설명 툴팁을 표시하지 않는다", async () => {
    mockUseChristmasCardsQuery.mockReturnValue({
      data: {
        cards: [
          {
            id: 1,
            created_at: "2026-11-12",
            nickname: "QA_나1",
            content: "내 카드",
            event_type: "christmas",
            user_id: "user-1",
          },
        ],
        totalCount: 1,
      },
      isError: false,
      isPending: false,
      isPlaceholderData: false,
      refetch: vi.fn(),
    });
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);

    await act(async () =>
      root!.render(
        <SeasonalCardGallery
          eventType="christmas"
          userId="user-1"
          onLoadCards={async () => ({ cards: [], totalCount: 1 })}
          onPageChange={vi.fn()}
          onSelect={vi.fn()}
          page={1}
        />,
      ),
    );

    const cardText = container.querySelector('[data-owned-card="true"] span');
    const pointerMove = new Event("pointermove", { bubbles: true });
    Object.defineProperty(pointerMove, "pointerType", { value: "mouse" });

    await act(async () => {
      cardText?.dispatchEvent(pointerMove);
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(document.body.querySelector('[data-slot="tooltip-content"]')).toBeNull();

    const pin = container.querySelector("[data-owned-pin]");
    const pinPointerMove = new Event("pointermove", { bubbles: true });
    Object.defineProperty(pinPointerMove, "pointerType", { value: "mouse" });

    await act(async () => {
      pin?.dispatchEvent(pinPointerMove);
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

    expect(document.body.querySelector('[data-slot="tooltip-content"]')?.textContent).toContain(
      "내가 작성한 카드",
    );
  });

  it("첫째 줄 핀과 스크롤바에 필요한 목록 그리드 여백을 둔다", async () => {
    mockUseChristmasCardsQuery.mockReturnValue({
      data: {
        cards: [
          {
            id: 1,
            created_at: "2026-11-12",
            nickname: "QA_나1",
            content: "내 카드",
            event_type: "christmas",
            user_id: "user-1",
          },
        ],
        totalCount: 1,
      },
      isError: false,
      isPending: false,
      isPlaceholderData: false,
      refetch: vi.fn(),
    });
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);

    await act(async () =>
      root!.render(
        <SeasonalCardGallery
          eventType="christmas"
          userId="user-1"
          onLoadCards={async () => ({ cards: [], totalCount: 1 })}
          onPageChange={vi.fn()}
          onSelect={vi.fn()}
          page={1}
        />,
      ),
    );

    expect(container.querySelector("ul")?.className.split(" ")).toEqual(
      expect.arrayContaining(["pt-1", "pl-1", "pr-1"]),
    );
    expect(container.querySelector("ul")?.className).not.toContain("pr-2");
    expect(container.querySelector("[data-owned-pin]")?.getAttribute("class")).toContain("-top-1");
    const messageArea = container.querySelector<HTMLElement>("[data-owned-card] > span");
    const clampedMessage = messageArea?.querySelector<HTMLElement>("span");
    expect(messageArea?.className).toContain("flex-1");
    expect(clampedMessage?.className).toContain("line-clamp-7");
    expect(clampedMessage?.className).not.toContain("flex-1");
    expect(clampedMessage?.className).toContain("text-base");
    expect(clampedMessage?.className).toContain("sm:text-sm");
    expect(clampedMessage?.className).toContain("lg:text-base");
  });

  it("목록에 세로 스크롤이 생길 때만 오른쪽 여백을 적용한다", async () => {
    mockUseChristmasCardsQuery.mockReturnValue({
      data: {
        cards: [
          {
            id: 1,
            created_at: "2026-11-12",
            nickname: "QA_나1",
            content: "내 카드",
            event_type: "christmas",
            user_id: "user-1",
          },
        ],
        totalCount: 1,
      },
      isError: false,
      isPending: false,
      isPlaceholderData: false,
      refetch: vi.fn(),
    });
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);

    await act(async () =>
      root!.render(
        <SeasonalCardGallery
          eventType="christmas"
          onLoadCards={async () => ({ cards: [], totalCount: 1 })}
          onPageChange={vi.fn()}
          onSelect={vi.fn()}
          page={1}
        />,
      ),
    );

    const scrollViewport = container.querySelector<HTMLElement>('[data-slot="carousel-content"]')!;
    Object.defineProperties(scrollViewport, {
      clientHeight: { configurable: true, value: 400 },
      scrollHeight: { configurable: true, value: 500 },
    });

    await act(async () => {
      ResizeObserverStub.instances
        .filter((observer) => observer.targets.has(scrollViewport))
        .forEach((observer) => observer.notify());
    });

    expect(container.querySelector("ul")?.className).toContain("pr-2");
    expect(container.querySelector("ul")?.className).not.toContain("pr-1");
  });

  it("같은 페이지 리렌더는 위치를 유지하고 페이지가 바뀌면 최상단으로 이동한다", async () => {
    mockUseChristmasCardsQuery.mockReturnValue({
      data: {
        cards: [
          {
            id: 1,
            created_at: "2026-11-12",
            nickname: "QA_나1",
            content: "카드 내용",
            event_type: "christmas",
            user_id: "user-1",
          },
        ],
        totalCount: 12,
      },
      isError: false,
      isPending: false,
      isPlaceholderData: false,
      refetch: vi.fn(),
    });
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    const renderPage = (page: number) =>
      root!.render(
        <SeasonalCardGallery
          eventType="christmas"
          onLoadCards={async () => ({ cards: [], totalCount: 12 })}
          onPageChange={vi.fn()}
          onSelect={vi.fn()}
          page={page}
        />,
      );

    await act(async () => renderPage(1));
    const scrollViewport = container.querySelector<HTMLElement>('[data-slot="carousel-content"]')!;
    scrollViewport.scrollTop = 240;

    await act(async () => renderPage(1));
    expect(scrollViewport.scrollTop).toBe(240);

    await act(async () => renderPage(2));
    expect(scrollViewport.scrollTop).toBe(0);
  });

  it("페이지 데이터가 준비된 뒤 저장한 스크롤 위치를 복원한다", async () => {
    const savedScrollTopRef = { current: 240 };
    mockUseChristmasCardsQuery.mockReturnValue({
      data: undefined,
      isError: false,
      isPending: true,
      isPlaceholderData: false,
      refetch: vi.fn(),
    });
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    const renderGallery = () =>
      root!.render(
        <SeasonalCardGallery
          eventType="christmas"
          onLoadCards={async () => ({ cards: [], totalCount: 1 })}
          onPageChange={vi.fn()}
          onSelect={vi.fn()}
          page={1}
          getScrollTop={() => savedScrollTopRef.current}
          onScrollTopChange={(scrollTop) => {
            savedScrollTopRef.current = scrollTop;
          }}
        />,
      );

    await act(async () => renderGallery());
    const scrollViewport = container.querySelector<HTMLElement>('[data-slot="carousel-content"]')!;
    expect(scrollViewport.scrollTop).toBe(0);

    mockUseChristmasCardsQuery.mockReturnValue({
      data: { cards: [], totalCount: 1 },
      isError: false,
      isPending: false,
      isPlaceholderData: false,
      refetch: vi.fn(),
    });
    await act(async () => renderGallery());

    expect(scrollViewport.scrollTop).toBe(240);
  });

  it("현재 페이지에만 스켈레톤 여섯 장을 표시한다", async () => {
    mockUseChristmasCardsQuery.mockReturnValue({
      data: undefined,
      isError: false,
      isPending: true,
      isPlaceholderData: false,
      refetch: vi.fn(),
    });

    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);

    await act(async () =>
      root!.render(
        <SeasonalCardGallery
          eventType="christmas"
          onLoadCards={async () => ({ cards: [], totalCount: 12 })}
          onPageChange={vi.fn()}
          onSelect={vi.fn()}
          page={2}
        />,
      ),
    );

    expect(container.querySelectorAll('[role="status"]')).toHaveLength(1);
    expect(container.querySelectorAll('[role="status"] li')).toHaveLength(6);
    expect(
      container.querySelector('[data-slot="carousel-item"][aria-label="1페이지"]')
        ?.childElementCount,
    ).toBe(0);
  });
});
