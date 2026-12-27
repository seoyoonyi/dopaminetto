import type { SeasonalTreeEffect } from "@/entities/village";
import { useSeasonalCardCountStore } from "@/shared/store/useSeasonalCardCountStore";
import * as Phaser from "phaser";

import type { SeasonalTreeConfig } from "../model/config";

const SEASONAL_TREE_BASE_ASSET_KEY = "christmas-tree-base";
const SEASONAL_TREE_BASE_ASSET_URL = "/assets/images/christmas-tree-base.png";
const SEASONAL_TREE_FRAME_WIDTH = 320;
const SEASONAL_TREE_FRAME_HEIGHT = 357;

// Phaser는 Scene이 종료돼도 텍스처와 애니메이션을 캐시하므로 시즌별로 키를 구분한다.
function getTreeKeys(eventType: SeasonalTreeConfig["eventType"]) {
  return {
    decoration: `${eventType}-tree-decoration`,
    card: `${eventType}-tree-card`,
    countIcon: `${eventType}-tree-card-count-icon`,
    animation: `${eventType}-tree-pulse`,
  };
}

/**
 * 대표 카드 배치값. 트리 기준점(밑동 가운데)에서 카드 윗변 가운데까지의 offset이다.
 * 카드 높이는 원본 비율을 유지하도록 너비 기준 배율로 정한다.
 */
const CARD_OFFSET_X = 24;
const CARD_OFFSET_Y = -223;
const CARD_DISPLAY_WIDTH = 68;
const NEW_YEAR_CARD_OFFSET_X = -14;
const NEW_YEAR_CARD_OFFSET_Y = -5;
/**
 * 개수 뱃지는 카드 가로 중심에 맞춰 카드 위에 두고, 글자가 늘면 좌우로 같은 폭만큼 넓어진다.
 * 카드 윗변 가운데까지 올라온 리본을 가리지 않도록 뱃지 아래 끝을 카드 윗변보다 이만큼 띄운다.
 */
const COUNT_BADGE_GAP_ABOVE_CARD = 4;
/** 뱃지 가장자리에서 아이콘 왼쪽 끝, 마지막 숫자 획의 오른쪽 끝에서 뱃지 가장자리까지의 여백이다. */
const COUNT_BADGE_PADDING_X = 7;
const COUNT_BADGE_PADDING_Y = 4;
const COUNT_BADGE_RADIUS = 4;
const COUNT_BADGE_FILL_COLOR = 0xc62026;
/** 트리 배경과 구분되도록 1px 아이보리 외곽선을 두르되, 숫자·아이콘보다 튀지 않게 살짝 투명하게 그린다. */
const COUNT_BADGE_BORDER_COLOR = 0xfff1cc;
const COUNT_BADGE_BORDER_WIDTH = 1;
const COUNT_BADGE_BORDER_ALPHA = 0.7;
/** 대표 엽서보다 튀지 않으면서 13px보다 또렷하게 읽히는 크기다. stroke·그림자 없이 글꼴 크기로만 굵기를 낸다. */
const COUNT_BADGE_FONT_SIZE = "15px";
/** 숫자 앞 편지 아이콘 PNG의 원본 크기. 픽셀이 번지지 않도록 확대 없이 1배로 그린다. */
const COUNT_BADGE_ICON_WIDTH = 15;
const COUNT_BADGE_ICON_HEIGHT = 11;
const COUNT_BADGE_ICON_GAP = 5;
const NEW_YEAR_POUCH_COUNT_CENTER_OFFSET_Y = 39;
const NEW_YEAR_COUNT_ICON_WIDTH = 15;
const NEW_YEAR_COUNT_ICON_HEIGHT = 11;
const NEW_YEAR_COUNT_ICON_OFFSET_X = -5;
const NEW_YEAR_COUNT_ICON_GAP = 2;
const NEW_YEAR_COUNT_FONT_SIZE = "12px";
const NEW_YEAR_COUNT_SHADOW_COLOR = "rgba(43, 22, 8, 0.45)";
const NEW_YEAR_COUNT_SHADOW_OFFSET = 1;
const NEW_YEAR_POUCH_SHINE_DURATION = 650;
const NEW_YEAR_POUCH_SHINE_PAUSE = 5000;
/** 개수가 아무리 커져도 뱃지 폭이 일정 이상 늘지 않도록 이 값을 넘으면 "999+"로 줄여 표시한다. */
const COUNT_BADGE_MAX_DISPLAY_COUNT = 999;
/**
 * 카드와 뱃지가 함께 쓰는 블러 없는 그림자. 오른쪽 아래로 살짝 내려 트리에서 떨어져 매달린 입체감을 준다.
 * 어두운 초록 가지 위에서도 보이도록 짙은 브라운을 쓰고, 뱃지는 카드보다 약하게 둔다.
 */
const CARD_SHADOW_COLOR = 0x2b1608;
const CARD_SHADOW_OFFSET_X = 1;
const CARD_SHADOW_OFFSET_Y = 2;
const CARD_SHADOW_ALPHA = 0.3;
const COUNT_BADGE_SHADOW_ALPHA = 0.2;

const SEASONAL_TREE_ANIMATION_FRAME_COUNT = 24;
const SEASONAL_TREE_ANIMATION_FRAME_RATE = 1000 / 30;
const SEASONAL_TREE_HOVER_GLOW_COLOR = 0xffd28a;
const SEASONAL_TREE_HOVER_GLOW_STRENGTH = 5;
const SEASONAL_TREE_HOVER_GLOW_PADDING = 16;

const TOOLTIP_GAP_ABOVE_TREE = 8;
const TOOLTIP_PADDING_X = 12;
const TOOLTIP_PADDING_Y = 12;
const TOOLTIP_RADIUS = 10;
const TOOLTIP_TAIL_WIDTH = 14;
const TOOLTIP_TAIL_HEIGHT = 8;
const TOOLTIP_BORDER_WIDTH = 2;
const TOOLTIP_FILL_COLOR = 0xfff8e7;
const NEW_YEAR_TOOLTIP_FILL_COLOR = 0xfff1f1;
const TOOLTIP_BORDER_COLOR = 0x8b5a2b;
const TOOLTIP_SHADOW_COLOR = 0x5a3417;
/** 블러 대신 넓고 옅은 층 위에 좁고 조금 진한 층을 겹쳐 가장자리를 부드럽게 만든다. */
const TOOLTIP_SHADOW_LAYERS = [
  { offsetY: 3, spread: 1, alpha: 0.06 },
  { offsetY: 2, spread: 0, alpha: 0.1 },
];
/**
 * Galmuri9는 10px 격자 폰트라 10px이 가장 날카롭지만 획이 1px로 얇아진다.
 * 13px의 살짝 번진 가장자리가 말풍선에 어울리는 도톰한 픽셀 느낌을 주므로 13px을 유지한다.
 */
const TOOLTIP_FONT_SIZE = "13px";
const TOOLTIP_TEXT_COLOR = "#5b3a1e";

/** 로비 트리 본체와 반복 애니메이션 장식 레이어를 같은 기준점에 렌더링한다. */
export class SeasonalTreeEffectsController {
  static preload(scene: Phaser.Scene, config: SeasonalTreeConfig): void {
    const keys = getTreeKeys(config.eventType);
    scene.load.image(SEASONAL_TREE_BASE_ASSET_KEY, SEASONAL_TREE_BASE_ASSET_URL);
    scene.load.spritesheet(keys.decoration, config.decorationUrl, {
      frameWidth: SEASONAL_TREE_FRAME_WIDTH,
      frameHeight: SEASONAL_TREE_FRAME_HEIGHT,
    });
    if (config.cardUrl) scene.load.image(keys.card, config.cardUrl);
    scene.load.image(keys.countIcon, config.countIconUrl);
  }

  private readonly scene: Phaser.Scene;
  private readonly base: Phaser.GameObjects.Image;
  private readonly decoration: Phaser.GameObjects.Sprite;
  private readonly hint: Phaser.GameObjects.Container;
  /** 장식 전용 대표 카드와 개수 뱃지. interactive가 아니므로 트리 입력 판정을 가리지 않는다. */
  private readonly card?: Phaser.GameObjects.Image;
  private readonly cardShadow?: Phaser.GameObjects.Image;
  private readonly countBadgeBox?: Phaser.GameObjects.Graphics;
  private readonly countBadgeIcon: Phaser.GameObjects.Image;
  private readonly countBadgeIconShadow?: Phaser.GameObjects.Image;
  private readonly countBadgeCenterX: number;
  private readonly countBadgeBottom: number;
  private readonly countBadgeCenterY?: number;
  private readonly pouchShine?: Phaser.GameObjects.Image;
  private readonly pouchShineMask?: Phaser.Display.Masks.BitmapMask;
  private readonly pouchShineMaskSource?: Phaser.GameObjects.Image;
  private readonly pouchShineTween?: Phaser.Tweens.TweenChain;
  private readonly countBadgeText: Phaser.GameObjects.Text;
  private readonly unsubscribeMessageCount: () => void;
  /** WebGL이 아니면 preFX가 없으므로 glow 없이 기존 인터랙션만 유지한다. */
  private readonly glow?: Phaser.FX.Glow;
  private readonly onOpenGuestbook: (position: { x: number; y: number }) => void;
  private destroyed = false;

  private readonly onPointerOver = () => {
    this.glow?.setActive(true);
    this.hint.setVisible(true);
  };

  private readonly onPointerOut = () => {
    this.glow?.setActive(false);
    this.hint.setVisible(false);
    this.scene.input.setDefaultCursor("default");
  };

  private readonly onPointerDown = (pointer: Phaser.Input.Pointer) => {
    if (pointer.downElement !== this.scene.game.canvas) return;

    this.glow?.setActive(false);
    this.hint.setVisible(false);
    this.scene.input.setDefaultCursor("default");
    const camera = this.scene.cameras.main;
    const canvasBounds = this.scene.game.canvas.getBoundingClientRect();
    const center = this.base.getCenter();
    const screenX = camera.x + (center.x - camera.worldView.x) * camera.zoom;
    const screenY = camera.y + (center.y - camera.worldView.y) * camera.zoom;
    this.onOpenGuestbook({
      x: canvasBounds.left + screenX * (canvasBounds.width / this.scene.scale.width),
      y: canvasBounds.top + screenY * (canvasBounds.height / this.scene.scale.height),
    });
  };

  constructor(
    scene: Phaser.Scene,
    effect: SeasonalTreeEffect,
    characterDepthBase: number,
    config: SeasonalTreeConfig,
    onOpenGuestbook: (position: { x: number; y: number }) => void = () => undefined,
  ) {
    this.scene = scene;
    this.onOpenGuestbook = onOpenGuestbook;

    const keys = getTreeKeys(config.eventType);
    if (!scene.anims.exists(keys.animation)) {
      scene.anims.create({
        key: keys.animation,
        frames: scene.anims.generateFrameNumbers(keys.decoration, {
          start: 0,
          end: SEASONAL_TREE_ANIMATION_FRAME_COUNT - 1,
        }),
        frameRate: SEASONAL_TREE_ANIMATION_FRAME_RATE,
        repeat: -1,
      });
    }

    const depth = characterDepthBase + effect.y;

    this.base = scene.add
      .image(effect.x, effect.y, SEASONAL_TREE_BASE_ASSET_KEY)
      .setOrigin(0.5, 1)
      .setDepth(depth);
    // 호버마다 만들지 않도록 glow는 한 번만 생성하고 활성 상태만 토글한다.
    this.base.preFX?.setPadding(SEASONAL_TREE_HOVER_GLOW_PADDING);
    this.glow = this.base.preFX?.addGlow(
      SEASONAL_TREE_HOVER_GLOW_COLOR,
      SEASONAL_TREE_HOVER_GLOW_STRENGTH,
    );
    this.glow?.setActive(false);
    this.base.setInteractive({ pixelPerfect: true, cursor: "pointer" });
    this.base.on("pointerover", this.onPointerOver);
    this.base.on("pointerout", this.onPointerOut);
    this.base.on("pointerdown", this.onPointerDown);

    this.hint = createHoverTooltip(
      scene,
      effect.x,
      effect.y - SEASONAL_TREE_FRAME_HEIGHT - TOOLTIP_GAP_ABOVE_TREE,
      config.hoverText,
      config.eventType,
    )
      .setDepth(depth + 1)
      .setVisible(false);

    this.decoration = scene.add.sprite(effect.x, effect.y, keys.decoration, 0);
    this.decoration.setOrigin(0.5, 1).setDepth(depth);
    this.decoration.play(keys.animation);

    // 트리와 같은 depth로 장식 뒤에 생성해 가지에 매달린 장식처럼 트리와 장식 위에 그린다.
    const isNewYear = config.eventType === "newyear";
    const cardX = effect.x + CARD_OFFSET_X + (isNewYear ? NEW_YEAR_CARD_OFFSET_X : 0);
    const cardTop = effect.y + CARD_OFFSET_Y + (isNewYear ? NEW_YEAR_CARD_OFFSET_Y : 0);
    // 같은 텍스처를 단색으로 칠해 투명 영역을 뺀 실루엣 그림자를 만들고, 카드보다 먼저 생성해 뒤에 그린다.
    // Canvas 렌더러는 tintFill을 지원하지 않아 반투명 카드 잔상이 되므로 WebGL(preFX 존재)에서만 만든다.
    if (config.cardUrl && this.base.preFX) {
      this.cardShadow = scene.add
        .image(cardX + CARD_SHADOW_OFFSET_X, cardTop + CARD_SHADOW_OFFSET_Y, keys.card)
        .setOrigin(0.5, 0)
        .setTintFill(CARD_SHADOW_COLOR)
        .setAlpha(CARD_SHADOW_ALPHA)
        .setDepth(depth);
      this.cardShadow.setScale(CARD_DISPLAY_WIDTH / this.cardShadow.width);
    }
    if (config.cardUrl) {
      this.card = scene.add.image(cardX, cardTop, keys.card).setOrigin(0.5, 0).setDepth(depth);
      this.card.setScale(CARD_DISPLAY_WIDTH / this.card.width);
    }

    const badgeBottom = cardTop - COUNT_BADGE_GAP_ABOVE_CARD;
    this.countBadgeCenterX = cardX;
    this.countBadgeBottom = badgeBottom;
    this.countBadgeCenterY = isNewYear ? cardTop + NEW_YEAR_POUCH_COUNT_CENTER_OFFSET_Y : undefined;
    if (
      isNewYear &&
      this.card &&
      scene.game.renderer.type === Phaser.WEBGL &&
      !(
        typeof window !== "undefined" &&
        window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
      )
    ) {
      const pouchWidth = this.card.displayWidth;
      const pouchHeight = this.card.displayHeight;
      const pouchCenterX = cardX;
      const pouchCenterY = cardTop + this.card.displayHeight / 2;
      const shineTextureKey = "newyear-pouch-badge-shine";
      if (!scene.textures.exists(shineTextureKey)) {
        const texture = scene.textures.createCanvas(shineTextureKey, pouchWidth, pouchHeight);
        if (texture) {
          const context = texture.context;
          const gradient = context.createLinearGradient(0, pouchHeight, pouchWidth, 0);
          gradient.addColorStop(0, "rgba(255, 255, 245, 0)");
          gradient.addColorStop(0.05, "rgba(255, 255, 245, 0)");
          gradient.addColorStop(0.2, "rgba(255, 245, 208, 0.06)");
          gradient.addColorStop(0.35, "rgba(255, 240, 190, 0.22)");
          gradient.addColorStop(0.5, "rgba(255, 255, 245, 0.42)");
          gradient.addColorStop(0.65, "rgba(255, 230, 166, 0.26)");
          gradient.addColorStop(0.8, "rgba(255, 238, 180, 0.08)");
          gradient.addColorStop(0.95, "rgba(255, 255, 245, 0)");
          gradient.addColorStop(1, "rgba(255, 255, 245, 0)");
          context.fillStyle = gradient;
          context.fillRect(0, 0, pouchWidth, pouchHeight);
          texture.refresh();
        }
      }
      this.pouchShineMaskSource = scene.make
        .image({
          key: keys.card,
          x: pouchCenterX,
          y: pouchCenterY,
          add: false,
        })
        .setOrigin(0.5);
      this.pouchShineMask = this.pouchShineMaskSource.createBitmapMask();
      this.pouchShine = scene.add
        .image(pouchCenterX - pouchWidth, pouchCenterY, shineTextureKey)
        .setOrigin(0.5)
        .setDepth(depth + 0.5)
        .setMask(this.pouchShineMask);
      this.pouchShineTween = scene.tweens.chain({
        targets: this.pouchShine,
        loop: -1,
        tweens: [
          {
            x: pouchCenterX + pouchWidth,
            duration: NEW_YEAR_POUCH_SHINE_DURATION,
            ease: "Sine.easeInOut",
          },
          { x: pouchCenterX + pouchWidth, duration: NEW_YEAR_POUCH_SHINE_PAUSE },
          { x: pouchCenterX - pouchWidth, duration: 0 },
        ],
      });
    }
    if (!isNewYear) {
      this.countBadgeBox = scene.add.graphics({ x: cardX, y: badgeBottom }).setDepth(depth);
    }
    // 같은 depth에서는 생성 순서대로 그려지므로 배경 → 아이콘 → 숫자 순으로 만든다.
    // 가로·세로 위치는 숫자 폭과 높이에 맞춰 setMessageCount에서 정한다.
    scene.textures.get(keys.countIcon).setFilter(Phaser.Textures.FilterMode.NEAREST);
    if (isNewYear) {
      this.countBadgeIconShadow = scene.add
        .image(cardX, badgeBottom, keys.countIcon)
        .setOrigin(0, 0)
        .setTint(CARD_SHADOW_COLOR)
        .setAlpha(COUNT_BADGE_SHADOW_ALPHA)
        .setDepth(depth);
    }
    this.countBadgeIcon = scene.add
      .image(cardX, badgeBottom, keys.countIcon)
      .setOrigin(0, 0)
      .setDepth(depth);
    this.countBadgeText = scene.add
      .text(cardX, badgeBottom, "", {
        fontFamily: "galmuri9",
        fontSize: isNewYear ? NEW_YEAR_COUNT_FONT_SIZE : COUNT_BADGE_FONT_SIZE,
        color: config.countTextColor,
      })
      .setOrigin(0, 1)
      .setDepth(depth);
    if (isNewYear) {
      this.countBadgeText.setShadow(
        NEW_YEAR_COUNT_SHADOW_OFFSET,
        NEW_YEAR_COUNT_SHADOW_OFFSET,
        NEW_YEAR_COUNT_SHADOW_COLOR,
        1,
      );
    }
    // 오브젝트는 다시 만들지 않고, 개수가 바뀔 때 뱃지 문구와 배경만 다시 그린다.
    const getMessageCount = (counts: { christmas: number | null; newyear: number | null }) => {
      if (config.eventType !== "newyear") return counts.christmas;
      if (counts.christmas === null || counts.newyear === null) return null;
      return counts.christmas + counts.newyear;
    };

    this.setMessageCount(getMessageCount(useSeasonalCardCountStore.getState().counts));
    this.unsubscribeMessageCount = useSeasonalCardCountStore.subscribe((state, previous) => {
      const count = getMessageCount(state.counts);
      if (count !== getMessageCount(previous.counts)) this.setMessageCount(count);
    });
  }

  /** 최초 조회 전(null)에는 뱃지를 숨기고, 개수가 있으면 숫자 폭에 맞춰 배경을 다시 그리고 아이콘·숫자를 세로 가운데에 둔다. */
  private setMessageCount(count: number | null): void {
    const visible = count !== null;
    this.countBadgeBox?.setVisible(visible);
    this.countBadgeIconShadow?.setVisible(visible);
    this.countBadgeIcon.setVisible(visible);
    this.countBadgeText.setVisible(visible);
    if (!visible) return;

    const label =
      count > COUNT_BADGE_MAX_DISPLAY_COUNT ? `${COUNT_BADGE_MAX_DISPLAY_COUNT}+` : String(count);
    this.countBadgeText.setText(label);

    const textHeight = Math.ceil(this.countBadgeText.height);
    // Text.width는 measureText().width(advance)라 마지막 글자 오른쪽의 글자 간격까지 포함한다.
    // 그만큼 오른쪽 여백이 넓어 보이므로 실제 획이 끝나는 위치로 너비를 잡아 좌우 여백을 맞춘다.
    const inkWidth = Math.ceil(
      this.countBadgeText.context.measureText(label).actualBoundingBoxRight,
    );
    if (!this.countBadgeBox && this.countBadgeCenterY !== undefined) {
      const width = NEW_YEAR_COUNT_ICON_WIDTH + NEW_YEAR_COUNT_ICON_GAP + inkWidth;
      const left = Math.round(this.countBadgeCenterX - width / 2);
      this.countBadgeIcon.setDisplaySize(NEW_YEAR_COUNT_ICON_WIDTH, NEW_YEAR_COUNT_ICON_HEIGHT);
      this.countBadgeIcon.x = left + NEW_YEAR_COUNT_ICON_OFFSET_X;
      this.countBadgeIcon.y = Math.round(this.countBadgeCenterY - NEW_YEAR_COUNT_ICON_HEIGHT / 2);
      if (this.countBadgeIconShadow) {
        this.countBadgeIconShadow.setDisplaySize(
          NEW_YEAR_COUNT_ICON_WIDTH,
          NEW_YEAR_COUNT_ICON_HEIGHT,
        );
        this.countBadgeIconShadow.x = this.countBadgeIcon.x + NEW_YEAR_COUNT_SHADOW_OFFSET;
        this.countBadgeIconShadow.y = this.countBadgeIcon.y + NEW_YEAR_COUNT_SHADOW_OFFSET;
      }
      this.countBadgeText.x = left + NEW_YEAR_COUNT_ICON_WIDTH + NEW_YEAR_COUNT_ICON_GAP;
      this.countBadgeText.y = this.countBadgeIcon.y + NEW_YEAR_COUNT_ICON_HEIGHT;
      return;
    }

    const width =
      COUNT_BADGE_PADDING_X * 2 + COUNT_BADGE_ICON_WIDTH + COUNT_BADGE_ICON_GAP + inkWidth;
    // 숫자가 아이콘보다 낮아도 아이콘이 상하 여백을 침범하지 않도록 둘 중 큰 높이를 기준으로 한다.
    const height = Math.max(textHeight, COUNT_BADGE_ICON_HEIGHT) + COUNT_BADGE_PADDING_Y * 2;
    const box = this.countBadgeBox!;
    box.clear();
    box.fillStyle(CARD_SHADOW_COLOR, COUNT_BADGE_SHADOW_ALPHA);
    box.fillRoundedRect(
      CARD_SHADOW_OFFSET_X,
      CARD_SHADOW_OFFSET_Y - height,
      width,
      height,
      COUNT_BADGE_RADIUS,
    );
    box.fillStyle(COUNT_BADGE_FILL_COLOR, 1);
    box.fillRoundedRect(0, -height, width, height, COUNT_BADGE_RADIUS);
    // 1px 선은 경로 중심에 그려지므로 0.5px 안쪽 경로로 뱃지 가장자리 한 픽셀만 칠해 번짐과 크기 변화를 막는다.
    const borderInset = COUNT_BADGE_BORDER_WIDTH / 2;
    box.lineStyle(COUNT_BADGE_BORDER_WIDTH, COUNT_BADGE_BORDER_COLOR, COUNT_BADGE_BORDER_ALPHA);
    box.strokeRoundedRect(
      borderInset,
      -height + borderInset,
      width - COUNT_BADGE_BORDER_WIDTH,
      height - COUNT_BADGE_BORDER_WIDTH,
      COUNT_BADGE_RADIUS,
    );

    // 카드 가로 중심에서 좌우로 같은 폭만큼 펼치고, 아이콘과 숫자는 뱃지 세로 가운데에 맞춘다.
    // 픽셀이 번지지 않도록 모두 정수 좌표에 둔다.
    const left = Math.round(this.countBadgeCenterX - width / 2);
    box.x = left;
    this.countBadgeIcon.x = left + COUNT_BADGE_PADDING_X;
    this.countBadgeText.x =
      left + COUNT_BADGE_PADDING_X + COUNT_BADGE_ICON_WIDTH + COUNT_BADGE_ICON_GAP;
    const centerY = this.countBadgeBottom - height / 2;
    this.countBadgeIcon.y = Math.round(centerY - COUNT_BADGE_ICON_HEIGHT / 2);
    this.countBadgeText.y = Math.round(centerY + textHeight / 2);
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;

    // scene shutdown 시 DisplayList가 먼저 오브젝트를 파괴하므로 base.scene이 없을 수 있다.
    // Container.destroy()는 말풍선 Graphics·Text 자식까지 함께 파괴한다.
    // GameObject.destroy()가 리스너·인터랙션·커서·preFX(glow) 정리를 담당하고, 중복 호출은 무시된다.
    this.unsubscribeMessageCount();
    this.pouchShineTween?.stop();
    this.pouchShine?.destroy();
    this.pouchShineMask?.destroy();
    this.pouchShineMaskSource?.destroy();
    this.hint.destroy();
    this.base.destroy();
    this.decoration.destroy();
    this.cardShadow?.destroy();
    this.card?.destroy();
    this.countBadgeBox?.destroy();
    this.countBadgeIconShadow?.destroy();
    this.countBadgeIcon.destroy();
    this.countBadgeText.destroy();
  }
}

/**
 * 트리 위에 뜨는 시즌별 말풍선 안내를 만든다.
 * Container 원점(x, y)이 꼬리 끝이며, 말풍선은 그 위쪽으로 그려진다.
 */
function createHoverTooltip(
  scene: Phaser.Scene,
  x: number,
  y: number,
  hoverText: string,
  eventType: SeasonalTreeConfig["eventType"],
) {
  const bottom = -TOOLTIP_TAIL_HEIGHT;
  const text = scene.add
    .text(0, bottom - TOOLTIP_PADDING_Y, hoverText, {
      fontFamily: "galmuri9",
      fontSize: TOOLTIP_FONT_SIZE,
      align: "center",
      color: TOOLTIP_TEXT_COLOR,
      lineSpacing: 4,
    })
    .setOrigin(0.5, 1);

  const width = Math.ceil(text.width) + TOOLTIP_PADDING_X * 2;
  const height = Math.ceil(text.height) + TOOLTIP_PADDING_Y * 2;
  const left = -width / 2;
  const top = bottom - height;
  const tailHalf = TOOLTIP_TAIL_WIDTH / 2;

  const bubble = scene.add.graphics();
  for (const { offsetY, spread, alpha } of TOOLTIP_SHADOW_LAYERS) {
    bubble.fillStyle(TOOLTIP_SHADOW_COLOR, alpha);
    bubble.fillRoundedRect(
      left - spread,
      top + offsetY - spread,
      width + spread * 2,
      height + spread * 2,
      TOOLTIP_RADIUS + spread,
    );
    bubble.fillTriangle(
      -tailHalf - spread,
      bottom + offsetY,
      tailHalf + spread,
      bottom + offsetY,
      0,
      offsetY + spread,
    );
  }
  // 이벤트별 배경색을 쓰고 테두리와 글자색은 공유한다.
  bubble.fillStyle(eventType === "newyear" ? NEW_YEAR_TOOLTIP_FILL_COLOR : TOOLTIP_FILL_COLOR, 1);
  bubble.lineStyle(TOOLTIP_BORDER_WIDTH, TOOLTIP_BORDER_COLOR, 1);
  bubble.fillRoundedRect(left, top, width, height, TOOLTIP_RADIUS);
  bubble.strokeRoundedRect(left, top, width, height, TOOLTIP_RADIUS);
  // 꼬리: 박스 아래 테두리를 덮어 이음새를 없앤 뒤 양 옆 선만 다시 긋는다.
  bubble.fillTriangle(
    -tailHalf,
    bottom - TOOLTIP_BORDER_WIDTH,
    tailHalf,
    bottom - TOOLTIP_BORDER_WIDTH,
    0,
    0,
  );
  bubble.lineBetween(-tailHalf, bottom, 0, 0);
  bubble.lineBetween(tailHalf, bottom, 0, 0);

  return scene.add.container(x, y, [bubble, text]);
}
