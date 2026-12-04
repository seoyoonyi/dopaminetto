import { useChristmasCardCountStore } from "@/shared/store/useChristmasCardCountStore";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ChristmasTreeEffectsController } from "./ChristmasTreeEffectsController";

describe("ChristmasTreeEffectsController", () => {
  afterEach(() => {
    useChristmasCardCountStore.setState({ count: null });
  });

  it("320×357 트리 본체와 24프레임 장식 시트를 미리 불러온다", () => {
    const image = vi.fn();
    const spritesheet = vi.fn();

    ChristmasTreeEffectsController.preload({ load: { image, spritesheet } } as never);

    expect(image).toHaveBeenCalledWith(
      "christmas-tree-base",
      "/assets/images/christmas-tree-base.png",
    );
    expect(spritesheet).toHaveBeenCalledWith(
      "christmas-tree-decoration",
      "/assets/images/christmas-tree-decoration.png",
      { frameWidth: 320, frameHeight: 357 },
    );
    expect(image).toHaveBeenCalledWith(
      "christmas-tree-card",
      "/assets/images/christmas-tree-card.png",
    );
  });

  it("트리 본체와 첫 장식 프레임을 승인된 바닥 깊이에 배치한다", () => {
    const base = createBase();
    const decoration = {
      setOrigin: vi.fn().mockReturnThis(),
      setDepth: vi.fn().mockReturnThis(),
      play: vi.fn().mockReturnThis(),
    };
    const anims = {
      exists: vi.fn(() => true),
      create: vi.fn(),
      generateFrameNumbers: vi.fn(() => []),
    };
    const image = vi.fn(() => base);
    const sprite = vi.fn(() => decoration);

    new ChristmasTreeEffectsController(
      { add: { image, sprite, ...createTooltipAdds() }, anims } as never,
      { id: 436, name: "christmas-tree", x: 734, y: 857 },
      1000,
    );

    expect(image).toHaveBeenCalledWith(734, 857, "christmas-tree-base");
    expect(base.setOrigin).toHaveBeenCalledWith(0.5, 1);
    expect(sprite).toHaveBeenCalledWith(734, 857, "christmas-tree-decoration", 0);
    expect(decoration.setOrigin).toHaveBeenCalledWith(0.5, 1);
    expect(base.setDepth).toHaveBeenCalledWith(1857);
    expect(decoration.setDepth).toHaveBeenCalledWith(1857);
  });

  it("전구 점등 상태를 짧은 페이드와 함께 무한 반복 재생한다", () => {
    const frames = Array.from({ length: 24 }, (_, index) => index);
    const anims = {
      exists: vi.fn(() => false),
      create: vi.fn(),
      generateFrameNumbers: vi.fn(() => frames),
    };
    const decoration = {
      setOrigin: vi.fn().mockReturnThis(),
      setDepth: vi.fn().mockReturnThis(),
      play: vi.fn().mockReturnThis(),
    };

    new ChristmasTreeEffectsController(
      {
        add: {
          image: vi.fn(() => createBase()),
          sprite: vi.fn(() => decoration),
          ...createTooltipAdds(),
        },
        anims,
      } as never,
      { id: 436, name: "christmas-tree", x: 734, y: 857 },
      1000,
    );

    expect(anims.generateFrameNumbers).toHaveBeenCalledWith("christmas-tree-decoration", {
      start: 0,
      end: 23,
    });
    expect(anims.create).toHaveBeenCalledWith({
      key: "christmas-tree-pulse",
      frames,
      frameRate: 1000 / 30,
      repeat: -1,
    });
    expect(decoration.play).toHaveBeenCalledWith("christmas-tree-pulse");
  });

  it("이미 등록된 전구 애니메이션은 다시 등록하지 않고 재생한다", () => {
    const anims = {
      exists: vi.fn(() => true),
      create: vi.fn(),
      generateFrameNumbers: vi.fn(),
    };
    const decoration = {
      setOrigin: vi.fn().mockReturnThis(),
      setDepth: vi.fn().mockReturnThis(),
      play: vi.fn().mockReturnThis(),
    };

    new ChristmasTreeEffectsController(
      {
        add: {
          image: vi.fn(() => createBase()),
          sprite: vi.fn(() => decoration),
          ...createTooltipAdds(),
        },
        anims,
      } as never,
      { id: 436, name: "christmas-tree", x: 734, y: 857 },
      1000,
    );

    expect(anims.create).not.toHaveBeenCalled();
    expect(anims.generateFrameNumbers).not.toHaveBeenCalled();
    expect(decoration.play).toHaveBeenCalledWith("christmas-tree-pulse");
  });

  it("트리 본체만 픽셀 기준 클릭 영역과 말풍선 호버 안내를 가진다", () => {
    const tree = createTreeHarness();

    new ChristmasTreeEffectsController(
      tree.scene as never,
      { id: 436, name: "christmas-tree", x: 734, y: 857 },
      1000,
      vi.fn(),
    );

    expect(tree.base.setInteractive).toHaveBeenCalledWith({
      pixelPerfect: true,
      cursor: "pointer",
    });
    expect(tree.hint.setVisible).toHaveBeenCalledWith(false);
    expect(tree.hint.setDepth).toHaveBeenCalledWith(1858);
    expect(tree.scene.add.text).toHaveBeenCalledWith(
      0,
      expect.any(Number),
      "트리를 클릭하고\n❤️ 크리스마스 카드를 남겨보세요!",
      expect.objectContaining({
        fontFamily: "galmuri9",
        fontSize: "13px",
        align: "center",
        color: "#5b3a1e",
      }),
    );
    // 말풍선 꼬리 끝이 기존 안내 위치(트리 상단 8px 위)에 오도록 Container를 배치한다.
    expect(tree.scene.add.container).toHaveBeenCalledWith(734, 492, [tree.bubble, tree.label]);
    expect(tree.bubble.fillRoundedRect).toHaveBeenCalled();
    expect(tree.bubble.strokeRoundedRect).toHaveBeenCalled();
    expect(tree.bubble.fillTriangle).toHaveBeenCalled();
    expect(tree.decoration.setInteractive).not.toHaveBeenCalled();
  });

  it("트리 호버 안내를 표시하고 클릭 위치와 무관하게 화면상 트리 중앙을 전달한다", () => {
    const tree = createTreeHarness();
    const onOpenGuestbook = vi.fn();

    new ChristmasTreeEffectsController(
      tree.scene as never,
      { id: 436, name: "christmas-tree", x: 734, y: 857 },
      1000,
      onOpenGuestbook,
    );

    tree.emit("pointerover");
    expect(tree.hint.setVisible).toHaveBeenLastCalledWith(true);

    tree.emit("pointerdown", {
      downElement: tree.scene.game.canvas,
      event: { clientX: 420, clientY: 280 },
    });
    expect(onOpenGuestbook).toHaveBeenCalledTimes(1);
    expect(onOpenGuestbook).toHaveBeenCalledWith({ x: 337, y: 249.25 });
    expect(tree.hint.setVisible).toHaveBeenLastCalledWith(false);
  });

  it("캔버스 밖 DOM을 누른 입력으로 트리 방명록을 열지 않는다", () => {
    const tree = createTreeHarness();
    const onOpenGuestbook = vi.fn();

    new ChristmasTreeEffectsController(
      tree.scene as never,
      { id: 436, name: "christmas-tree", x: 734, y: 857 },
      1000,
      onOpenGuestbook,
    );

    tree.emit("pointerdown", {
      downElement: {},
      event: { clientX: 420, clientY: 280 },
    });

    expect(onOpenGuestbook).not.toHaveBeenCalled();
  });

  it("호버 종료와 destroy에서 리스너·안내·커서를 정리한다", () => {
    const tree = createTreeHarness();
    const controller = new ChristmasTreeEffectsController(
      tree.scene as never,
      { id: 436, name: "christmas-tree", x: 734, y: 857 },
      1000,
      vi.fn(),
    );

    tree.emit("pointerover");
    tree.emit("pointerout");
    expect(tree.hint.setVisible).toHaveBeenLastCalledWith(false);
    expect(tree.input.setDefaultCursor).toHaveBeenCalledWith("default");

    controller.destroy();

    expect(tree.hint.destroy).toHaveBeenCalled();
    expect(tree.base.destroy).toHaveBeenCalled();
    expect(tree.decoration.destroy).toHaveBeenCalled();
  });

  it("트리 몸통 오른쪽에 원본 비율의 대표 카드와 클릭 이벤트 없는 개수 뱃지를 표시한다", () => {
    useChristmasCardCountStore.setState({ count: 0 });
    const tree = createTreeHarness();

    new ChristmasTreeEffectsController(
      tree.scene as never,
      { id: 436, name: "christmas-tree", x: 734, y: 857 },
      1000,
      vi.fn(),
    );

    expect(tree.scene.add.image).toHaveBeenCalledWith(758, 634, "christmas-tree-card");
    expect(tree.card.setOrigin).toHaveBeenCalledWith(0.5, 0);
    expect(tree.card.setScale).toHaveBeenCalledWith(1);
    expect(tree.card.setDepth).toHaveBeenCalledWith(1857);
    expect(tree.card.setInteractive).not.toHaveBeenCalled();

    // 뱃지 왼쪽 아래 모서리가 카드 우측 상단(792, 634) 안쪽으로 28px·12px 겹친다.
    expect(tree.scene.add.graphics).toHaveBeenCalledWith({ x: 764, y: 646 });
    expect(tree.scene.add.text).toHaveBeenCalledWith(
      773,
      640,
      "",
      expect.objectContaining({ fontFamily: "galmuri9", color: "#fff8e7" }),
    );
    expect(tree.countLabel.setOrigin).toHaveBeenCalledWith(0, 1);
    expect(tree.countLabel.setText).toHaveBeenCalledWith("메시지 0개");
    expect(tree.countBox.fillStyle.mock.calls).toEqual([
      [0x2b1608, 0.2],
      [0xc62026, 1],
    ]);
    // 뱃지 그림자는 본체와 같은 크기로 오른쪽 1px·아래 2px에 먼저 그린다.
    expect(tree.countBox.fillRoundedRect.mock.calls[0]).toEqual([1, -46, 238, 48, 6]);
    expect(tree.countBox.lineStyle).toHaveBeenCalledWith(2, 0xfff1cc, 1);
    // 글자 폭(220)과 높이(38)에 좌우 9px·상단 4px·하단 6px 여백을 더한 크기로 그린다.
    expect(tree.countBox.fillRoundedRect).toHaveBeenCalledWith(0, -48, 238, 48, 6);
    expect(tree.countBox.strokeRoundedRect).toHaveBeenCalledWith(0, -48, 238, 48, 6);
  });

  it("카드 실루엣을 따라 오른쪽 1px·아래 2px에 블러 없는 브라운 그림자를 카드 뒤에 만든다", () => {
    const tree = createTreeHarness();

    new ChristmasTreeEffectsController(
      tree.scene as never,
      { id: 436, name: "christmas-tree", x: 734, y: 857 },
      1000,
      vi.fn(),
    );

    const cardCalls = tree.scene.add.image.mock.calls.filter(
      ([, , key]) => key === "christmas-tree-card",
    );
    expect(cardCalls).toEqual([
      [759, 636, "christmas-tree-card"],
      [758, 634, "christmas-tree-card"],
    ]);
    expect(tree.cardShadow.setOrigin).toHaveBeenCalledWith(0.5, 0);
    expect(tree.cardShadow.setTintFill).toHaveBeenCalledWith(0x2b1608);
    expect(tree.cardShadow.setAlpha).toHaveBeenCalledWith(0.3);
    expect(tree.cardShadow.setScale).toHaveBeenCalledWith(1);
    expect(tree.cardShadow.setDepth).toHaveBeenCalledWith(1857);
    expect(tree.cardShadow.setInteractive).not.toHaveBeenCalled();
  });

  it("tintFill을 지원하지 않는 Canvas 렌더러에서는 카드 그림자를 만들지 않는다", () => {
    const tree = createTreeHarness({ withPreFX: false });

    const controller = new ChristmasTreeEffectsController(
      tree.scene as never,
      { id: 436, name: "christmas-tree", x: 734, y: 857 },
      1000,
      vi.fn(),
    );
    controller.destroy();

    expect(tree.scene.add.image).toHaveBeenCalledWith(758, 634, "christmas-tree-card");
    expect(tree.scene.add.image).not.toHaveBeenCalledWith(759, 636, "christmas-tree-card");
    expect(tree.card.destroy).toHaveBeenCalledOnce();
  });

  it("최초 개수 조회 전에는 개수 뱃지를 숨기고 카드는 그대로 표시한다", () => {
    const tree = createTreeHarness();

    new ChristmasTreeEffectsController(
      tree.scene as never,
      { id: 436, name: "christmas-tree", x: 734, y: 857 },
      1000,
      vi.fn(),
    );

    expect(tree.countBox.setVisible).toHaveBeenLastCalledWith(false);
    expect(tree.countLabel.setVisible).toHaveBeenLastCalledWith(false);
    expect(tree.countLabel.setText).not.toHaveBeenCalled();
    expect(tree.countBox.fillRoundedRect).not.toHaveBeenCalled();
    expect(tree.card.destroy).not.toHaveBeenCalled();
  });

  it("개수 스토어가 바뀌면 오브젝트를 새로 만들지 않고 999+ 상한을 적용한 문구와 배경만 다시 그린다", () => {
    const tree = createTreeHarness();
    // 실제 Text처럼 문구 길이에 따라 글자 폭이 달라지게 한다.
    tree.countLabel.setText.mockImplementation(function (this: { width: number }, text: string) {
      this.width = text.length * 10;
      return this;
    });
    new ChristmasTreeEffectsController(
      tree.scene as never,
      { id: 436, name: "christmas-tree", x: 734, y: 857 },
      1000,
      vi.fn(),
    );
    const createdCounts = {
      image: tree.scene.add.image.mock.calls.length,
      text: tree.scene.add.text.mock.calls.length,
      graphics: tree.scene.add.graphics.mock.calls.length,
    };

    // 1,000개 이상은 실제 개수와 관계없이 "999+"로 줄여 뱃지 폭이 계속 늘지 않게 한다.
    for (const [count, text] of [
      [0, "메시지 0개"],
      [60, "메시지 60개"],
      [999, "메시지 999개"],
      [1000, "메시지 999+"],
      [500_000_000, "메시지 999+"],
    ] as const) {
      useChristmasCardCountStore.getState().setCount(count);

      expect(tree.countLabel.setText).toHaveBeenLastCalledWith(text);
      expect(tree.countBox.setVisible).toHaveBeenLastCalledWith(true);
      expect(tree.countLabel.setVisible).toHaveBeenLastCalledWith(true);
      // 글자 폭과 관계없이 좌우 9px, 상단 4px·하단 6px 여백을 유지한다.
      expect(tree.countBox.strokeRoundedRect).toHaveBeenLastCalledWith(
        0,
        -48,
        text.length * 10 + 18,
        48,
        6,
      );
    }
    expect(tree.countBox.clear).toHaveBeenCalledTimes(5);
    expect({
      image: tree.scene.add.image.mock.calls.length,
      text: tree.scene.add.text.mock.calls.length,
      graphics: tree.scene.add.graphics.mock.calls.length,
    }).toEqual(createdCounts);
  });

  it("같은 개수로 다시 저장되면 뱃지를 다시 그리지 않는다", () => {
    useChristmasCardCountStore.setState({ count: 60 });
    const tree = createTreeHarness();
    new ChristmasTreeEffectsController(
      tree.scene as never,
      { id: 436, name: "christmas-tree", x: 734, y: 857 },
      1000,
      vi.fn(),
    );

    useChristmasCardCountStore.getState().setCount(60);

    expect(tree.countLabel.setText).toHaveBeenCalledOnce();
    expect(tree.countBox.clear).toHaveBeenCalledOnce();
  });

  it("destroy 뒤에는 개수 스토어 변경을 구독하지 않는다", () => {
    const tree = createTreeHarness();
    const controller = new ChristmasTreeEffectsController(
      tree.scene as never,
      { id: 436, name: "christmas-tree", x: 734, y: 857 },
      1000,
      vi.fn(),
    );

    controller.destroy();
    useChristmasCardCountStore.getState().setCount(5);

    expect(tree.countLabel.setText).not.toHaveBeenCalled();
  });

  it("destroy에서 대표 카드와 개수 뱃지를 정리한다", () => {
    const tree = createTreeHarness();
    const controller = new ChristmasTreeEffectsController(
      tree.scene as never,
      { id: 436, name: "christmas-tree", x: 734, y: 857 },
      1000,
      vi.fn(),
    );

    controller.destroy();
    controller.destroy();

    expect(tree.cardShadow.destroy).toHaveBeenCalledOnce();
    expect(tree.card.destroy).toHaveBeenCalledOnce();
    expect(tree.countLabel.destroy).toHaveBeenCalledOnce();
    expect(tree.countBox.destroy).toHaveBeenCalledOnce();
  });

  it("호버 glow를 한 번만 만들고 over/out/down에 따라 켜고 끈다", () => {
    const tree = createTreeHarness();

    new ChristmasTreeEffectsController(
      tree.scene as never,
      { id: 436, name: "christmas-tree", x: 734, y: 857 },
      1000,
      vi.fn(),
    );

    expect(tree.preFX.setPadding).toHaveBeenCalledWith(16);
    expect(tree.preFX.addGlow).toHaveBeenCalledWith(0xffd28a, 5);
    expect(tree.glow.setActive).toHaveBeenLastCalledWith(false);

    tree.emit("pointerover");
    expect(tree.glow.setActive).toHaveBeenLastCalledWith(true);
    tree.emit("pointerout");
    expect(tree.glow.setActive).toHaveBeenLastCalledWith(false);

    tree.emit("pointerover");
    tree.emit("pointerdown", { downElement: tree.scene.game.canvas });
    expect(tree.glow.setActive).toHaveBeenLastCalledWith(false);

    expect(tree.preFX.addGlow).toHaveBeenCalledTimes(1);
  });

  it("preFX가 없는 렌더러에서도 호버 안내와 클릭이 그대로 동작한다", () => {
    const tree = createTreeHarness({ withPreFX: false });
    const onOpenGuestbook = vi.fn();

    new ChristmasTreeEffectsController(
      tree.scene as never,
      { id: 436, name: "christmas-tree", x: 734, y: 857 },
      1000,
      onOpenGuestbook,
    );

    tree.emit("pointerover");
    expect(tree.hint.setVisible).toHaveBeenLastCalledWith(true);
    tree.emit("pointerdown", { downElement: tree.scene.game.canvas });
    expect(onOpenGuestbook).toHaveBeenCalledTimes(1);
    expect(tree.glow.setActive).not.toHaveBeenCalled();
  });
});

function createTreeHarness({ withPreFX = true } = {}) {
  const handlers = new Map<string, (...args: unknown[]) => void>();
  const glow = { setActive: vi.fn().mockReturnThis() };
  const preFX = {
    setPadding: vi.fn(),
    addGlow: vi.fn(() => glow),
  };
  const base = {
    preFX: withPreFX ? preFX : null,
    setOrigin: vi.fn().mockReturnThis(),
    setDepth: vi.fn().mockReturnThis(),
    setInteractive: vi.fn().mockReturnThis(),
    getCenter: vi.fn(() => ({ x: 734, y: 678.5 })),
    on: vi.fn((event: string, handler: (...args: unknown[]) => void) => {
      handlers.set(event, handler);
      return base;
    }),
    off: vi.fn((event: string) => {
      handlers.delete(event);
      return base;
    }),
    disableInteractive: vi.fn().mockReturnThis(),
    destroy: vi.fn(),
  };
  const { text, graphics, container, label, bubble, hint } = createTooltipParts();
  const card = createCard();
  const cardShadow = createCard();
  // WebGL(preFX)에서는 그림자를 카드보다 먼저 만든다.
  const cardImages = withPreFX ? [cardShadow, card] : [card];
  const countLabel = createCountLabel();
  const countBox = createBubble();
  const decoration = {
    setOrigin: vi.fn().mockReturnThis(),
    setDepth: vi.fn().mockReturnThis(),
    play: vi.fn().mockReturnThis(),
    setInteractive: vi.fn(),
    destroy: vi.fn(),
  };
  const input = { setDefaultCursor: vi.fn() };

  return {
    base,
    glow,
    preFX,
    hint,
    label,
    bubble,
    decoration,
    card,
    cardShadow,
    countLabel,
    countBox,
    input,
    emit: (event: string, ...args: unknown[]) => handlers.get(event)?.(...args),
    scene: {
      add: {
        image: vi.fn((_x: number, _y: number, key: string) =>
          key === "christmas-tree-card" ? cardImages.shift() : base,
        ),
        sprite: vi.fn(() => decoration),
        text: vi.fn((_x: number, _y: number, content: string) =>
          content === "" ? countLabel : text(),
        ),
        graphics: vi.fn((config?: unknown) => (config ? countBox : graphics())),
        container,
      },
      cameras: { main: { x: 0, y: 0, zoom: 1, worldView: { x: 100, y: 200 } } },
      game: {
        canvas: {
          getBoundingClientRect: () => ({ left: 20, top: 10, width: 400, height: 300 }),
        },
      },
      scale: { width: 800, height: 600 },
      input,
      anims: {
        exists: vi.fn(() => true),
        create: vi.fn(),
        generateFrameNumbers: vi.fn(() => []),
      },
    },
  };
}

function createTooltipParts() {
  const label = createCountLabel();
  const bubble = createBubble();
  const hint = {
    setDepth: vi.fn().mockReturnThis(),
    setVisible: vi.fn().mockReturnThis(),
    destroy: vi.fn(),
  };

  return {
    label,
    bubble,
    hint,
    text: vi.fn(() => label),
    graphics: vi.fn(() => bubble),
    container: vi.fn(() => hint),
  };
}

function createTooltipAdds() {
  const { text, graphics, container } = createTooltipParts();
  return { text, graphics, container };
}

function createBubble() {
  return {
    clear: vi.fn().mockReturnThis(),
    setDepth: vi.fn().mockReturnThis(),
    setVisible: vi.fn().mockReturnThis(),
    fillStyle: vi.fn().mockReturnThis(),
    lineStyle: vi.fn().mockReturnThis(),
    fillRoundedRect: vi.fn().mockReturnThis(),
    strokeRoundedRect: vi.fn().mockReturnThis(),
    fillTriangle: vi.fn().mockReturnThis(),
    lineBetween: vi.fn().mockReturnThis(),
    destroy: vi.fn(),
  };
}

function createCountLabel() {
  return {
    width: 220,
    height: 38,
    setOrigin: vi.fn().mockReturnThis(),
    setDepth: vi.fn().mockReturnThis(),
    setVisible: vi.fn().mockReturnThis(),
    setText: vi.fn().mockReturnThis(),
    destroy: vi.fn(),
  };
}

function createCard() {
  return {
    width: 68,
    setOrigin: vi.fn().mockReturnThis(),
    setScale: vi.fn().mockReturnThis(),
    setTintFill: vi.fn().mockReturnThis(),
    setAlpha: vi.fn().mockReturnThis(),
    setDepth: vi.fn().mockReturnThis(),
    setInteractive: vi.fn().mockReturnThis(),
    destroy: vi.fn(),
  };
}

function createBase() {
  return {
    width: 320,
    setScale: vi.fn().mockReturnThis(),
    setOrigin: vi.fn().mockReturnThis(),
    setDepth: vi.fn().mockReturnThis(),
    setInteractive: vi.fn().mockReturnThis(),
    on: vi.fn().mockReturnThis(),
    off: vi.fn().mockReturnThis(),
    disableInteractive: vi.fn().mockReturnThis(),
    destroy: vi.fn(),
  };
}
