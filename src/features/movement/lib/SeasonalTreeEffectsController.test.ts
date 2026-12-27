import { useSeasonalCardCountStore } from "@/shared/store/useSeasonalCardCountStore";
import * as Phaser from "phaser";
import { afterEach, describe, expect, it, vi } from "vitest";

import { CHRISTMAS_TREE_CONFIG, NEW_YEAR_TREE_CONFIG } from "../model/config";
import { SeasonalTreeEffectsController } from "./SeasonalTreeEffectsController";

// 실제 phaser는 window가 필요하므로 컨트롤러가 런타임에 쓰는 텍스처 필터 상수만 둔다.
vi.mock("phaser", () => ({
  WEBGL: 2,
  Textures: { FilterMode: { LINEAR: 0, NEAREST: 1 } },
}));

describe("SeasonalTreeEffectsController", () => {
  afterEach(() => {
    useSeasonalCardCountStore.setState({ counts: { christmas: null, newyear: null } });
  });

  it("320×357 트리 본체와 24프레임 장식 시트를 미리 불러온다", () => {
    const image = vi.fn();
    const spritesheet = vi.fn();

    SeasonalTreeEffectsController.preload(
      { load: { image, spritesheet } } as never,
      CHRISTMAS_TREE_CONFIG,
    );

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
    expect(image).toHaveBeenCalledWith(
      "christmas-tree-card-count-icon",
      "/assets/images/christmas-tree-card-count-icon.png",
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

    new SeasonalTreeEffectsController(
      { add: { image, sprite, ...createTooltipAdds() }, anims, textures } as never,
      { id: 436, name: "christmas-tree", x: 734, y: 857 },
      1000,
      CHRISTMAS_TREE_CONFIG,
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

    new SeasonalTreeEffectsController(
      {
        add: {
          image: vi.fn(() => createBase()),
          sprite: vi.fn(() => decoration),
          ...createTooltipAdds(),
        },
        anims,
        textures,
      } as never,
      { id: 436, name: "christmas-tree", x: 734, y: 857 },
      1000,
      CHRISTMAS_TREE_CONFIG,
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

    new SeasonalTreeEffectsController(
      {
        add: {
          image: vi.fn(() => createBase()),
          sprite: vi.fn(() => decoration),
          ...createTooltipAdds(),
        },
        anims,
        textures,
      } as never,
      { id: 436, name: "christmas-tree", x: 734, y: 857 },
      1000,
      CHRISTMAS_TREE_CONFIG,
    );

    expect(anims.create).not.toHaveBeenCalled();
    expect(anims.generateFrameNumbers).not.toHaveBeenCalled();
    expect(decoration.play).toHaveBeenCalledWith("christmas-tree-pulse");
  });

  it("트리 본체만 픽셀 기준 클릭 영역과 말풍선 호버 안내를 가진다", () => {
    const tree = createTreeHarness();

    new SeasonalTreeEffectsController(
      tree.scene as never,
      { id: 436, name: "christmas-tree", x: 734, y: 857 },
      1000,
      CHRISTMAS_TREE_CONFIG,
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
    expect(tree.bubble.fillStyle).toHaveBeenCalledWith(0xfff8e7, 1);
    expect(tree.bubble.lineStyle).toHaveBeenCalledWith(2, 0x8b5a2b, 1);
    expect(tree.scene.tweens.chain).not.toHaveBeenCalled();
    expect(tree.decoration.setInteractive).not.toHaveBeenCalled();
  });

  it("신년 복주머니 실루엣 안에서 CodePen 방식의 사선 샤인을 반복하고 정리한다", () => {
    const tree = createTreeHarness({ eventType: "newyear" });
    const controller = new SeasonalTreeEffectsController(
      tree.scene as never,
      { id: 436, name: "christmas-tree", x: 734, y: 857 },
      1000,
      NEW_YEAR_TREE_CONFIG,
      vi.fn(),
    );

    expect(tree.scene.textures.createCanvas).toHaveBeenCalledWith(
      "newyear-pouch-badge-shine",
      68,
      59,
    );
    expect(tree.scene.make.image).toHaveBeenCalledWith({
      key: "newyear-tree-card",
      x: 744,
      y: 658.5,
      add: false,
    });
    expect(tree.pouchShine.setMask).toHaveBeenCalledWith(tree.shineMask);
    expect(tree.pouchShine.setDepth).toHaveBeenCalledWith(1857.5);
    expect(tree.scene.add.text).toHaveBeenCalledWith(
      expect.any(Number),
      expect.any(Number),
      "",
      expect.objectContaining({ fontSize: "12px" }),
    );
    expect(tree.shineContext.createLinearGradient).toHaveBeenCalledWith(0, 59, 68, 0);
    expect(tree.shineGradient.addColorStop).toHaveBeenCalledWith(0.5, "rgba(255, 255, 245, 0.42)");
    expect(tree.scene.tweens.chain).toHaveBeenCalledWith(
      expect.objectContaining({
        targets: tree.pouchShine,
        loop: -1,
        tweens: [
          expect.objectContaining({ x: 812, duration: 650, ease: "Sine.easeInOut" }),
          expect.objectContaining({ x: 812, duration: 5000 }),
          expect.objectContaining({ x: 676, duration: 0 }),
        ],
      }),
    );

    controller.destroy();

    expect(tree.shineTween.stop).toHaveBeenCalledOnce();
    expect(tree.pouchShine.destroy).toHaveBeenCalledOnce();
    expect(tree.shineMask.destroy).toHaveBeenCalledOnce();
    expect(tree.shineMaskSource.destroy).toHaveBeenCalledOnce();
  });

  it("Canvas 렌더러에서는 BitmapMask 샤인을 만들지 않는다", () => {
    const tree = createTreeHarness({ withPreFX: false, eventType: "newyear" });

    const controller = new SeasonalTreeEffectsController(
      tree.scene as never,
      { id: 436, name: "christmas-tree", x: 734, y: 857 },
      1000,
      NEW_YEAR_TREE_CONFIG,
      vi.fn(),
    );

    expect(tree.scene.textures.createCanvas).not.toHaveBeenCalled();
    expect(tree.scene.tweens.chain).not.toHaveBeenCalled();
    controller.destroy();
  });

  it("신년 트리 호버 말풍선은 신년 카드 배경색과 공통 테두리·글자색을 사용한다", () => {
    const tree = createTreeHarness({ withPreFX: false, eventType: "newyear" });

    new SeasonalTreeEffectsController(
      tree.scene as never,
      { id: 436, name: "christmas-tree", x: 734, y: 857 },
      1000,
      NEW_YEAR_TREE_CONFIG,
      vi.fn(),
    );

    expect(tree.bubble.fillStyle).toHaveBeenCalledWith(0xfff1f1, 1);
    expect(tree.bubble.lineStyle).toHaveBeenCalledWith(2, 0x8b5a2b, 1);
    expect(tree.scene.add.text).toHaveBeenCalledWith(
      0,
      expect.any(Number),
      NEW_YEAR_TREE_CONFIG.hoverText,
      expect.objectContaining({ color: "#5b3a1e" }),
    );
  });

  it("트리 호버 안내를 표시하고 클릭 위치와 무관하게 화면상 트리 중앙을 전달한다", () => {
    const tree = createTreeHarness();
    const onOpenGuestbook = vi.fn();

    new SeasonalTreeEffectsController(
      tree.scene as never,
      { id: 436, name: "christmas-tree", x: 734, y: 857 },
      1000,
      CHRISTMAS_TREE_CONFIG,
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

    new SeasonalTreeEffectsController(
      tree.scene as never,
      { id: 436, name: "christmas-tree", x: 734, y: 857 },
      1000,
      CHRISTMAS_TREE_CONFIG,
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
    const controller = new SeasonalTreeEffectsController(
      tree.scene as never,
      { id: 436, name: "christmas-tree", x: 734, y: 857 },
      1000,
      CHRISTMAS_TREE_CONFIG,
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
    useSeasonalCardCountStore.setState({ counts: { christmas: 0, newyear: null } });
    const tree = createTreeHarness();

    new SeasonalTreeEffectsController(
      tree.scene as never,
      { id: 436, name: "christmas-tree", x: 734, y: 857 },
      1000,
      CHRISTMAS_TREE_CONFIG,
      vi.fn(),
    );

    expect(tree.scene.add.image).toHaveBeenCalledWith(758, 634, "christmas-tree-card");
    expect(tree.card.setOrigin).toHaveBeenCalledWith(0.5, 0);
    expect(tree.card.setScale).toHaveBeenCalledWith(1);
    expect(tree.card.setDepth).toHaveBeenCalledWith(1857);
    expect(tree.card.setInteractive).not.toHaveBeenCalled();

    // 뱃지 아래 끝은 카드 윗변(634)보다 4px 위에 두어 윗변 가운데까지 올라온 리본을 가리지 않는다.
    // 아래로 2px 내려 그리는 그림자도 카드 윗변에 닿지 않는다.
    expect(tree.scene.add.graphics).toHaveBeenCalledWith({ x: 758, y: 630 });
    expect(tree.scene.add.text).toHaveBeenCalledWith(
      758,
      630,
      "",
      expect.objectContaining({ fontFamily: "galmuri9", fontSize: "15px", color: "#fff8e7" }),
    );
    expect(tree.countLabel.setOrigin).toHaveBeenCalledWith(0, 1);
    expect(tree.countLabel.setText).toHaveBeenCalledWith("0");
    // 그림자 → 크리스마스 레드 배경 순서로 칠한다.
    expect(tree.countBox.fillStyle.mock.calls).toEqual([
      [0x2b1608, 0.2],
      [0xc62026, 1],
    ]);
    // 뱃지 그림자는 본체와 같은 크기로 오른쪽 1px·아래 2px에 먼저 그린다.
    expect(tree.countBox.fillRoundedRect.mock.calls[0]).toEqual([1, -44, 43, 46, 4]);
    // 여백 7px + 아이콘 15px + 간격 5px + "0"의 실제 획 너비(ceil 8.5 = 9) + 여백 7px, 글자 높이(38) + 상하 4px.
    // 글자 영역 너비(advance 220)는 오른쪽 글자 간격까지 포함하므로 쓰지 않는다.
    expect(tree.countLabel.context.measureText).toHaveBeenLastCalledWith("0");
    expect(tree.countBox.fillRoundedRect).toHaveBeenCalledWith(0, -46, 43, 46, 4);
    // 아이보리 1px 외곽선은 0.7 알파로 은은하게, 0.5px 안쪽 경로로 뱃지 가장자리 한 픽셀에 맞춘다.
    expect(tree.countBox.lineStyle).toHaveBeenCalledWith(1, 0xfff1cc, 0.7);
    expect(tree.countBox.strokeRoundedRect).toHaveBeenCalledWith(0.5, -45.5, 42, 45, 4);
    expect(tree.countBox.strokeRoundedRect.mock.invocationCallOrder[0]).toBeGreaterThan(
      tree.countBox.fillRoundedRect.mock.invocationCallOrder[1],
    );
    // 너비 43을 카드 가로 중심(758)에서 좌우로 펼친다: round(758 - 21.5) = 737.
    expect(tree.countBox.x).toBe(737);
    // 숫자는 왼쪽 여백 7px + 편지 아이콘 15px + 간격 5px 뒤에 놓는다.
    expect(tree.countLabel.x).toBe(737 + 27);
    // 뱃지 높이 46의 가운데(607)에 숫자를 맞춘다: origin(0, 1)이므로 아래 끝은 607 + 38 / 2.
    expect(tree.countLabel.y).toBe(626);
  });

  it("신년 트리 뱃지는 두 시즌 값이 모두 준비되기 전까지 숨긴다", () => {
    useSeasonalCardCountStore.setState({ counts: { christmas: 12, newyear: null } });
    const tree = createTreeHarness({ withPreFX: false, eventType: "newyear" });
    const newYearConfig = { ...CHRISTMAS_TREE_CONFIG, eventType: "newyear" } as const;

    new SeasonalTreeEffectsController(
      tree.scene as never,
      { id: 436, name: "christmas-tree", x: 734, y: 857 },
      1000,
      newYearConfig,
      vi.fn(),
    );
    expect(tree.countLabel.setVisible).toHaveBeenLastCalledWith(false);

    useSeasonalCardCountStore.getState().setCount("christmas", 13);
    expect(tree.countLabel.setVisible).toHaveBeenLastCalledWith(false);

    useSeasonalCardCountStore.getState().setCount("newyear", 4);
    expect(tree.countLabel.setText).toHaveBeenCalledWith("17");
    expect(tree.countLabel.setVisible).toHaveBeenLastCalledWith(true);
  });

  it("편지 아이콘 PNG를 NEAREST 필터로 1배 크기 그대로 배경과 숫자 사이에 표시한다", () => {
    useSeasonalCardCountStore.setState({ counts: { christmas: 63, newyear: null } });
    const tree = createTreeHarness();

    new SeasonalTreeEffectsController(
      tree.scene as never,
      { id: 436, name: "christmas-tree", x: 734, y: 857 },
      1000,
      CHRISTMAS_TREE_CONFIG,
      vi.fn(),
    );

    expect(tree.scene.textures.get).toHaveBeenCalledWith("christmas-tree-card-count-icon");
    expect(tree.iconTexture.setFilter).toHaveBeenCalledWith(Phaser.Textures.FilterMode.NEAREST);
    expect(tree.scene.add.image).toHaveBeenCalledWith(758, 630, "christmas-tree-card-count-icon");
    expect(tree.countIcon.setOrigin).toHaveBeenCalledWith(0, 0);
    expect(tree.countIcon.setDepth).toHaveBeenCalledWith(1857);
    expect(tree.countIcon.setScale).not.toHaveBeenCalled();
    // 같은 depth에서 생성 순서대로 그려지므로 배경 → 아이콘 → 숫자 순으로 만든다.
    const iconOrder = tree.scene.add.image.mock.invocationCallOrder.at(-1)!;
    expect(iconOrder).toBeGreaterThan(tree.scene.add.graphics.mock.invocationCallOrder.at(-1)!);
    expect(iconOrder).toBeLessThan(tree.scene.add.text.mock.invocationCallOrder.at(-1)!);
    // 뱃지 높이 46의 가운데(607)에 11px 아이콘 가운데를 맞추고 정수 좌표로 반올림한다.
    // "63"의 실제 획 너비 19로 너비 53, round(758 - 26.5) = 732에서 시작한다.
    expect(tree.countIcon.x).toBe(732 + 7);
    expect(tree.countIcon.y).toBe(602);
  });

  it("신년 메시지 개수는 두 시즌 합계로 표시하고 양쪽 개수 변경을 반영한다", () => {
    useSeasonalCardCountStore.setState({ counts: { christmas: 6, newyear: 3 } });
    const tree = createTreeHarness({ eventType: "newyear" });
    tree.countLabel.height = 14;
    const config = { ...NEW_YEAR_TREE_CONFIG, cardUrl: "" };

    new SeasonalTreeEffectsController(
      tree.scene as never,
      { id: 436, name: "christmas-tree", x: 734, y: 857 },
      1000,
      config,
      vi.fn(),
    );

    expect(tree.scene.add.text).toHaveBeenCalledWith(
      744,
      625,
      "",
      expect.objectContaining({ color: "#92532c", fontSize: "12px" }),
    );
    expect(tree.scene.add.graphics).not.toHaveBeenCalledWith(
      expect.objectContaining({ x: 752, y: 630 }),
    );
    expect(tree.countIcon.setDisplaySize).toHaveBeenCalledWith(15, 11);
    expect(tree.countIconShadow.setTint).toHaveBeenCalledWith(0x2b1608);
    expect(tree.countIconShadow.setAlpha).toHaveBeenCalledWith(0.2);
    expect(tree.countIconShadow.setDisplaySize).toHaveBeenCalledWith(15, 11);
    expect(tree.countIconShadow.x).toBe(tree.countIcon.x + 1);
    expect(tree.countIconShadow.y).toBe(tree.countIcon.y + 1);
    expect(tree.countLabel.setShadow).toHaveBeenCalledWith(1, 1, "rgba(43, 22, 8, 0.45)", 1);
    expect(tree.countIcon.x).toBe(726);
    expect(tree.countLabel.x).toBe(748);
    expect(tree.countIcon.y).toBe(663);
    expect(tree.countLabel.y).toBe(674);
    expect(tree.countLabel.y).toBe(tree.countIcon.y + 11);
    expect(tree.countLabel.setText).toHaveBeenLastCalledWith("9");
    expect(tree.countLabel.setVisible).toHaveBeenLastCalledWith(true);

    useSeasonalCardCountStore.getState().setCount("newyear", 5);
    expect(tree.countLabel.setText).toHaveBeenLastCalledWith("11");

    useSeasonalCardCountStore.getState().setCount("christmas", 7);
    expect(tree.countLabel.setText).toHaveBeenLastCalledWith("12");
  });

  it("글자 높이가 홀수여도 아이콘과 숫자를 정수 좌표에 두고 세로 가운데를 맞춘다", () => {
    useSeasonalCardCountStore.setState({ counts: { christmas: 63, newyear: null } });
    const tree = createTreeHarness();
    tree.countLabel.height = 15;

    new SeasonalTreeEffectsController(
      tree.scene as never,
      { id: 436, name: "christmas-tree", x: 734, y: 857 },
      1000,
      CHRISTMAS_TREE_CONFIG,
      vi.fn(),
    );

    // 높이 15 + 상하 4px = 23이므로 뱃지 세로 가운데는 630 - 11.5 = 618.5이다.
    expect(tree.countBox.fillRoundedRect).toHaveBeenLastCalledWith(0, -23, 53, 23, 4);
    expect(Number.isInteger(tree.countIcon.y)).toBe(true);
    expect(Number.isInteger(tree.countLabel.y)).toBe(true);
    expect(tree.countIcon.y + 11 / 2).toBe(618.5);
    expect(tree.countLabel.y - 15 / 2).toBe(618.5);
  });

  it("글자 높이가 아이콘보다 낮아도 아이콘이 상하 여백 4px 안에 들어가도록 뱃지 높이를 정한다", () => {
    useSeasonalCardCountStore.setState({ counts: { christmas: 63, newyear: null } });
    const tree = createTreeHarness();
    tree.countLabel.height = 10;

    new SeasonalTreeEffectsController(
      tree.scene as never,
      { id: 436, name: "christmas-tree", x: 734, y: 857 },
      1000,
      CHRISTMAS_TREE_CONFIG,
      vi.fn(),
    );

    // 아이콘 높이 11 + 상하 4px = 19.
    expect(tree.countBox.fillRoundedRect).toHaveBeenLastCalledWith(0, -19, 53, 19, 4);
    expect(tree.countIcon.y).toBe(630 - 19 + 4);
  });

  it("카드 실루엣을 따라 오른쪽 1px·아래 2px에 블러 없는 브라운 그림자를 카드 뒤에 만든다", () => {
    const tree = createTreeHarness();

    new SeasonalTreeEffectsController(
      tree.scene as never,
      { id: 436, name: "christmas-tree", x: 734, y: 857 },
      1000,
      CHRISTMAS_TREE_CONFIG,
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

    const controller = new SeasonalTreeEffectsController(
      tree.scene as never,
      { id: 436, name: "christmas-tree", x: 734, y: 857 },
      1000,
      CHRISTMAS_TREE_CONFIG,
      vi.fn(),
    );
    controller.destroy();

    expect(tree.scene.add.image).toHaveBeenCalledWith(758, 634, "christmas-tree-card");
    expect(tree.scene.add.image).not.toHaveBeenCalledWith(759, 636, "christmas-tree-card");
    expect(tree.card.destroy).toHaveBeenCalledOnce();
  });

  it("최초 개수 조회 전에는 개수 뱃지를 숨기고 카드는 그대로 표시한다", () => {
    const tree = createTreeHarness();

    new SeasonalTreeEffectsController(
      tree.scene as never,
      { id: 436, name: "christmas-tree", x: 734, y: 857 },
      1000,
      CHRISTMAS_TREE_CONFIG,
      vi.fn(),
    );

    expect(tree.countBox.setVisible).toHaveBeenLastCalledWith(false);
    expect(tree.countIcon.setVisible).toHaveBeenLastCalledWith(false);
    expect(tree.countLabel.setVisible).toHaveBeenLastCalledWith(false);
    expect(tree.countLabel.setText).not.toHaveBeenCalled();
    expect(tree.countBox.fillRoundedRect).not.toHaveBeenCalled();
    expect(tree.card.destroy).not.toHaveBeenCalled();
  });

  it("개수 스토어가 바뀌면 오브젝트를 새로 만들지 않고 999+ 상한을 적용한 숫자와 배경만 다시 그린다", () => {
    const tree = createTreeHarness();
    // 실제 Text처럼 글자 영역 너비(advance)는 실제 획 너비보다 오른쪽 글자 간격(1.5)만큼 넓다.
    tree.countLabel.setText.mockImplementation(function (this: { width: number }, text: string) {
      this.width = text.length * 10;
      return this;
    });
    new SeasonalTreeEffectsController(
      tree.scene as never,
      { id: 436, name: "christmas-tree", x: 734, y: 857 },
      1000,
      CHRISTMAS_TREE_CONFIG,
      vi.fn(),
    );
    const createdCounts = {
      image: tree.scene.add.image.mock.calls.length,
      text: tree.scene.add.text.mock.calls.length,
      graphics: tree.scene.add.graphics.mock.calls.length,
    };

    // 1,000개 이상은 실제 개수와 관계없이 "999+"로 줄여 뱃지 폭이 계속 늘지 않게 한다.
    const widths: number[] = [];
    for (const [count, text] of [
      [0, "0"],
      [68, "68"],
      [100, "100"],
      [999, "999"],
      [1000, "999+"],
      [500_000_000, "999+"],
    ] as const) {
      useSeasonalCardCountStore.getState().setCount("christmas", count);

      expect(tree.countLabel.setText).toHaveBeenLastCalledWith(text);
      expect(tree.countBox.setVisible).toHaveBeenLastCalledWith(true);
      expect(tree.countIcon.setVisible).toHaveBeenLastCalledWith(true);
      expect(tree.countLabel.setVisible).toHaveBeenLastCalledWith(true);
      // 자릿수에 따라 실제 획 너비만큼만 넓어지고, 여백·아이콘·간격(7 + 15 + 5 + 7)은 유지한다.
      const inkRight = text.length * 10 - 1.5;
      expect(tree.countBox.fillRoundedRect).toHaveBeenLastCalledWith(
        0,
        -46,
        Math.ceil(inkRight) + 34,
        46,
        4,
      );
      const width = tree.countBox.fillRoundedRect.mock.lastCall![2];
      widths.push(width);
      // 카드 가로 중심(758)을 기준으로 좌우 대칭으로 넓어진다. 홀수 폭은 정수 좌표로 반 픽셀 반올림한다.
      expect(Number.isInteger(tree.countBox.x)).toBe(true);
      expect(Math.abs(tree.countBox.x + width / 2 - 758)).toBeLessThanOrEqual(0.5);
      expect(tree.countIcon.x).toBe(tree.countBox.x + 7);
      expect(tree.countLabel.x).toBe(tree.countBox.x + 27);
      // 마지막 숫자 획 오른쪽 여백이 아이콘 왼쪽 여백(7)과 같다. 정수 너비 올림으로 1px 미만만 더해진다.
      const rightGap = tree.countBox.x + width - (tree.countLabel.x + inkRight);
      expect(rightGap).toBeGreaterThanOrEqual(7);
      expect(rightGap).toBeLessThan(8);
    }
    expect(widths).toEqual([43, 53, 63, 63, 73, 73]);
    expect(tree.countBox.clear).toHaveBeenCalledTimes(6);
    expect({
      image: tree.scene.add.image.mock.calls.length,
      text: tree.scene.add.text.mock.calls.length,
      graphics: tree.scene.add.graphics.mock.calls.length,
    }).toEqual(createdCounts);
  });

  it("같은 개수로 다시 저장되면 뱃지를 다시 그리지 않는다", () => {
    useSeasonalCardCountStore.setState({ counts: { christmas: 60, newyear: null } });
    const tree = createTreeHarness();
    new SeasonalTreeEffectsController(
      tree.scene as never,
      { id: 436, name: "christmas-tree", x: 734, y: 857 },
      1000,
      CHRISTMAS_TREE_CONFIG,
      vi.fn(),
    );

    useSeasonalCardCountStore.getState().setCount("christmas", 60);

    expect(tree.countLabel.setText).toHaveBeenCalledOnce();
    expect(tree.countBox.clear).toHaveBeenCalledOnce();
  });

  it("destroy 뒤에는 개수 스토어 변경을 구독하지 않는다", () => {
    const tree = createTreeHarness();
    const controller = new SeasonalTreeEffectsController(
      tree.scene as never,
      { id: 436, name: "christmas-tree", x: 734, y: 857 },
      1000,
      CHRISTMAS_TREE_CONFIG,
      vi.fn(),
    );

    controller.destroy();
    useSeasonalCardCountStore.getState().setCount("christmas", 5);

    expect(tree.countLabel.setText).not.toHaveBeenCalled();
  });

  it("destroy에서 대표 카드와 개수 뱃지를 정리한다", () => {
    const tree = createTreeHarness();
    const controller = new SeasonalTreeEffectsController(
      tree.scene as never,
      { id: 436, name: "christmas-tree", x: 734, y: 857 },
      1000,
      CHRISTMAS_TREE_CONFIG,
      vi.fn(),
    );

    controller.destroy();
    controller.destroy();

    expect(tree.cardShadow.destroy).toHaveBeenCalledOnce();
    expect(tree.card.destroy).toHaveBeenCalledOnce();
    expect(tree.countLabel.destroy).toHaveBeenCalledOnce();
    expect(tree.countIcon.destroy).toHaveBeenCalledOnce();
    expect(tree.countBox.destroy).toHaveBeenCalledOnce();
  });

  it("호버 glow를 한 번만 만들고 over/out/down에 따라 켜고 끈다", () => {
    const tree = createTreeHarness();

    new SeasonalTreeEffectsController(
      tree.scene as never,
      { id: 436, name: "christmas-tree", x: 734, y: 857 },
      1000,
      CHRISTMAS_TREE_CONFIG,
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

    new SeasonalTreeEffectsController(
      tree.scene as never,
      { id: 436, name: "christmas-tree", x: 734, y: 857 },
      1000,
      CHRISTMAS_TREE_CONFIG,
      onOpenGuestbook,
    );

    tree.emit("pointerover");
    expect(tree.hint.setVisible).toHaveBeenLastCalledWith(true);
    tree.emit("pointerdown", { downElement: tree.scene.game.canvas });
    expect(onOpenGuestbook).toHaveBeenCalledTimes(1);
    expect(tree.glow.setActive).not.toHaveBeenCalled();
  });
});

function createTreeHarness({ withPreFX = true, eventType = "christmas" } = {}) {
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
  const pouchShine = {
    ...createBubble(),
    setOrigin: vi.fn().mockReturnThis(),
    setMask: vi.fn().mockReturnThis(),
  };
  const shineMask = { destroy: vi.fn() };
  const shineMaskSource = {
    createBitmapMask: vi.fn(() => shineMask),
    destroy: vi.fn(),
  };
  const shineTween = { stop: vi.fn() };
  const shineGradient = { addColorStop: vi.fn() };
  const shineContext = {
    createLinearGradient: vi.fn(() => shineGradient),
    fillRect: vi.fn(),
    fillStyle: undefined,
  };
  const shineTexture = { context: shineContext, refresh: vi.fn() };
  const card = createCard();
  const cardShadow = createCard();
  // WebGL(preFX)에서는 그림자를 카드보다 먼저 만든다.
  const cardImages = withPreFX ? [cardShadow, card] : [card];
  const countLabel = createCountLabel();
  const countBox = createBubble();
  const countIcon = {
    x: 0,
    y: 0,
    setOrigin: vi.fn().mockReturnThis(),
    setDepth: vi.fn().mockReturnThis(),
    setScale: vi.fn().mockReturnThis(),
    setDisplaySize: vi.fn().mockReturnThis(),
    setVisible: vi.fn().mockReturnThis(),
    destroy: vi.fn(),
  };
  const countIconShadow = {
    x: 0,
    y: 0,
    setOrigin: vi.fn().mockReturnThis(),
    setDepth: vi.fn().mockReturnThis(),
    setTint: vi.fn().mockReturnThis(),
    setAlpha: vi.fn().mockReturnThis(),
    setDisplaySize: vi.fn().mockReturnThis(),
    setVisible: vi.fn().mockReturnThis(),
    destroy: vi.fn(),
  };
  let newYearCountIconCalls = 0;
  const iconTexture = { setFilter: vi.fn() };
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
    countIcon,
    countIconShadow,
    pouchShine,
    shineMask,
    shineMaskSource,
    shineTween,
    shineContext,
    shineGradient,
    iconTexture,
    input,
    emit: (event: string, ...args: unknown[]) => handlers.get(event)?.(...args),
    scene: {
      add: {
        image: vi.fn((_x: number, _y: number, key: string) => {
          if (key === `${eventType}-tree-card`) return cardImages.shift();
          if (key === "newyear-pouch-badge-shine") return pouchShine;
          if (key === `${eventType}-tree-card-count-icon` && eventType === "newyear") {
            return newYearCountIconCalls++ === 0 ? countIconShadow : countIcon;
          }
          return key === `${eventType}-tree-card-count-icon` ? countIcon : base;
        }),
        sprite: vi.fn(() => decoration),
        text: vi.fn((_x: number, _y: number, content: string) =>
          content === "" ? countLabel : text(),
        ),
        graphics: vi.fn((config?: unknown) => (config ? countBox : graphics())),
        container,
      },
      make: {
        image: vi.fn(() => ({
          ...shineMaskSource,
          setOrigin: vi.fn().mockReturnThis(),
        })),
      },
      tweens: { chain: vi.fn(() => shineTween) },
      cameras: { main: { x: 0, y: 0, zoom: 1, worldView: { x: 100, y: 200 } } },
      game: {
        canvas: {
          getBoundingClientRect: () => ({ left: 20, top: 10, width: 400, height: 300 }),
        },
        renderer: { type: withPreFX ? 2 : 1 },
      },
      scale: { width: 800, height: 600 },
      textures: {
        get: vi.fn(() => iconTexture),
        exists: vi.fn(() => false),
        createCanvas: vi.fn(() => shineTexture),
      },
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

const textures = { get: () => ({ setFilter: vi.fn() }) };

function createTooltipAdds() {
  const { text, graphics, container } = createTooltipParts();
  return { text, graphics, container };
}

function createBubble() {
  return {
    x: 0,
    clear: vi.fn().mockReturnThis(),
    setDepth: vi.fn().mockReturnThis(),
    setPosition: vi.fn().mockReturnThis(),
    setAlpha: vi.fn().mockReturnThis(),
    setVisible: vi.fn().mockReturnThis(),
    fillStyle: vi.fn().mockReturnThis(),
    fillGradientStyle: vi.fn().mockReturnThis(),
    lineStyle: vi.fn().mockReturnThis(),
    beginPath: vi.fn().mockReturnThis(),
    moveTo: vi.fn().mockReturnThis(),
    lineTo: vi.fn().mockReturnThis(),
    closePath: vi.fn().mockReturnThis(),
    fillPath: vi.fn().mockReturnThis(),
    fillRoundedRect: vi.fn().mockReturnThis(),
    strokeRoundedRect: vi.fn().mockReturnThis(),
    fillTriangle: vi.fn().mockReturnThis(),
    lineBetween: vi.fn().mockReturnThis(),
    destroy: vi.fn(),
  };
}

function createCountLabel() {
  return {
    x: 0,
    y: 0,
    width: 220,
    // 실제 획의 오른쪽 끝은 글자 영역 너비(글자당 10)보다 오른쪽 글자 간격 1.5만큼 안쪽이다.
    context: {
      measureText: vi.fn((text: string) => ({ actualBoundingBoxRight: text.length * 10 - 1.5 })),
    },
    height: 38,
    setOrigin: vi.fn().mockReturnThis(),
    setDepth: vi.fn().mockReturnThis(),
    setVisible: vi.fn().mockReturnThis(),
    setText: vi.fn().mockReturnThis(),
    setShadow: vi.fn().mockReturnThis(),
    destroy: vi.fn(),
  };
}

function createCard() {
  return {
    width: 68,
    displayWidth: 68,
    displayHeight: 59,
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
    setVisible: vi.fn().mockReturnThis(),
    setInteractive: vi.fn().mockReturnThis(),
    on: vi.fn().mockReturnThis(),
    off: vi.fn().mockReturnThis(),
    disableInteractive: vi.fn().mockReturnThis(),
    destroy: vi.fn(),
  };
}
