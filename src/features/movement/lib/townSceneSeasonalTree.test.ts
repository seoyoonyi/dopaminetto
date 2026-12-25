// @vitest-environment jsdom
import { MapLoader } from "@/entities/village";
import { useMovementStore } from "@/features/movement/model/useMovementStore";
import { useSettingsDialogStore } from "@/shared/store";
import { useGuestbookDialogStore } from "@/shared/store/useGuestbookDialogStore";
import { useNicknameDialogStore } from "@/shared/store/useNicknameDialogStore";
import { useSeasonalCardCountStore } from "@/shared/store/useSeasonalCardCountStore";
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { makeScene, mockAmbient, shutdownScenes } from "./townSceneTestUtils";

const townMap = new MapLoader(
  JSON.parse(readFileSync("public/assets/images/town-map.tmj", "utf8")),
);
const newYearTree = {
  eventType: "newyear",
  decorationUrl: "/fixtures/ornaments.png",
  cardUrl: "/fixtures/wish.png",
  countIconUrl: "/fixtures/badge.png",
  hoverText: "새해 소원을 남겨보세요!",
} as const;

describe("TownScene 시즌 트리 연동", () => {
  beforeEach(() => {
    useMovementStore.setState({
      mapLoader: null,
      position: { x: 100, y: 200 },
      nickname: "로컬 사용자",
      characterId: "p-boy",
      userId: "local-user",
      remotePlayers: {},
    });
    useSettingsDialogStore.setState({ isOpen: false });
    useNicknameDialogStore.setState({ isOpen: false });
    useGuestbookDialogStore.setState({ isOpen: false });
  });

  afterEach(() => {
    shutdownScenes.splice(0).forEach((shutdown) => shutdown());
    useMovementStore.setState({ mapLoader: null, remotePlayers: {}, userId: "" });
    useSeasonalCardCountStore.setState({ counts: { christmas: null, newyear: null } });
    mockAmbient.resolveSources.mockReturnValue([]);
    vi.restoreAllMocks();
  });

  it("트리 본체와 24프레임 장식 시트를 미리 불러온다", () => {
    const { scene } = makeScene();

    scene.preload();

    expect(scene.load.audio).toHaveBeenCalledOnce();
    expect(scene.load.image).toHaveBeenCalledWith(
      "christmas-tree-base",
      "/assets/images/christmas-tree-base.png",
    );
    expect(scene.load.spritesheet).toHaveBeenCalledWith(
      "christmas-tree-decoration",
      "/assets/images/christmas-tree-decoration.png",
      { frameWidth: 320, frameHeight: 357 },
    );
  });

  it("신년 설정의 장식과 배지를 불러와 같은 트리에 표시하고 소원 안내와 클릭을 유지한다", () => {
    useMovementStore.setState({ mapLoader: townMap });
    const { scene, images, labels } = makeScene(newYearTree);
    scene.preload();
    scene.create();

    expect(scene.load.spritesheet).toHaveBeenCalledWith(
      "newyear-tree-decoration",
      "/fixtures/ornaments.png",
      { frameWidth: 320, frameHeight: 357 },
    );
    expect(scene.load.image).toHaveBeenCalledWith("newyear-tree-card", "/fixtures/wish.png");
    expect(scene.load.image).toHaveBeenCalledWith(
      "newyear-tree-card-count-icon",
      "/fixtures/badge.png",
    );
    expect(scene.add.sprite).toHaveBeenCalledWith(734, 857, "newyear-tree-decoration", 0);
    expect(scene.anims.exists).toHaveBeenCalledWith("newyear-tree-pulse");
    expect(images.map((image) => image.texture?.key)).toEqual(
      expect.arrayContaining(["newyear-tree-card", "newyear-tree-card-count-icon"]),
    );
    expect(labels.some((label) => label.text === "새해 소원을 남겨보세요!")).toBe(true);
    const base = images.find((image) => image.texture?.key === "christmas-tree-base");
    base?.emit("pointerdown", { downElement: scene.game.canvas });
    expect(useGuestbookDialogStore.getState().isOpen).toBe(true);
  });

  it("신년에는 캐럴을 로드하지 않고 캐시에 남아 있어도 재생을 예약하지 않는다", () => {
    useMovementStore.setState({ mapLoader: townMap });
    const { scene } = makeScene(newYearTree);
    const delayedCall = vi.fn();
    Object.assign(scene, {
      cache: { audio: { exists: () => true } },
      sound: {},
      time: { delayedCall },
    });
    mockAmbient.resolveSources.mockReturnValue([
      { id: "christmas-tree-436", villageId: "lobby", x: 734, y: 857 },
    ]);
    scene.preload();
    scene.create();
    expect(scene.load.audio).not.toHaveBeenCalled();
    expect(delayedCall).not.toHaveBeenCalled();
  });

  it("승인된 맵 위치에 트리 본체와 첫 장식 프레임을 표시한다", () => {
    useMovementStore.setState({
      mapLoader: {
        getBackgroundImage: () => ({ visible: false, x: 0, y: 0, width: 1448, height: 1086 }),
        getFrontImage: () => ({ visible: false, x: 0, y: 0, width: 1448, height: 1086 }),
        getMapBounds: () => ({ x: 0, y: 0, width: 1448, height: 1086 }),
        getSeasonalTreeEffect: () => ({ id: 436, name: "christmas-tree", x: 734, y: 857 }),
      } as never,
    });
    const { scene } = makeScene();

    scene.create();

    expect(scene.add.image).toHaveBeenCalledWith(734, 857, "christmas-tree-base");
    expect(scene.add.sprite).toHaveBeenCalledWith(734, 857, "christmas-tree-decoration", 0);
  });

  it("트리 클릭으로 방명록 상태를 열고 Scene 종료 시 상태와 트리 객체를 정리한다", () => {
    useMovementStore.setState({
      mapLoader: {
        getBackgroundImage: () => ({ visible: false, x: 0, y: 0, width: 1448, height: 1086 }),
        getFrontImage: () => ({ visible: false, x: 0, y: 0, width: 1448, height: 1086 }),
        getMapBounds: () => ({ x: 0, y: 0, width: 1448, height: 1086 }),
        getSeasonalTreeEffect: () => ({ id: 436, name: "christmas-tree", x: 734, y: 857 }),
      } as never,
    });
    const { scene, events, images, sprites } = makeScene();

    scene.create();
    const treeBase = images.find((image) => image.texture?.key === "christmas-tree-base");
    const treeDecoration = sprites.find(
      (sprite) => sprite.texture?.key === "christmas-tree-decoration",
    );
    expect(treeBase).toBeDefined();
    expect(treeDecoration).toBeDefined();

    treeBase?.emit("pointerdown", {
      downElement: scene.game.canvas,
      event: { clientX: 734, clientY: 857 },
    });
    expect(useGuestbookDialogStore.getState().isOpen).toBe(true);

    events.emit("shutdown");
    events.emit("destroy");

    expect(useGuestbookDialogStore.getState().isOpen).toBe(false);
    expect(treeBase?.destroy).toHaveBeenCalledOnce();
    expect(treeDecoration?.destroy).toHaveBeenCalledOnce();
    expect(
      images.find((image) => image.texture?.key === "christmas-tree-card")?.destroy,
    ).toHaveBeenCalledOnce();
  });

  it("Scene에 다시 들어가도 개수 구독이 중복되지 않고 종료된 Scene의 뱃지는 갱신하지 않는다", () => {
    const mapLoader = {
      getBackgroundImage: () => ({ visible: false, x: 0, y: 0, width: 1448, height: 1086 }),
      getFrontImage: () => ({ visible: false, x: 0, y: 0, width: 1448, height: 1086 }),
      getMapBounds: () => ({ x: 0, y: 0, width: 1448, height: 1086 }),
      getSeasonalTreeEffect: () => ({ id: 436, name: "christmas-tree", x: 734, y: 857 }),
    } as never;
    useMovementStore.setState({ mapLoader });
    const first = makeScene();
    first.scene.create();
    // 개수 조회 전에는 뱃지 문구가 비어 있으므로 빈 Text가 개수 뱃지다.
    const firstBadge = first.labels.find((label) => label.text === "");
    first.events.emit("shutdown");

    useMovementStore.setState({ mapLoader });
    const second = makeScene();
    second.scene.create();
    const secondBadge = second.labels.find((label) => label.text === "");
    useSeasonalCardCountStore.getState().setCount("christmas", 7);

    expect(firstBadge?.text).toBe("");
    expect(secondBadge?.text).toBe("7");
    expect(
      second.images.filter((image) => image.texture?.key === "christmas-tree-card"),
    ).toHaveLength(1);
  });

  it("입장 직후에는 캐롤 컨트롤러를 만들지 않고 지연 시간이 지난 뒤 한 번만 만든다", () => {
    mockAmbient.create.mockClear();
    mockAmbient.update.mockClear();
    mockAmbient.resolveSources.mockReturnValueOnce([
      { id: "christmas-tree-436", villageId: "lobby", x: 734, y: 857 },
    ]);
    useMovementStore.setState({
      mapLoader: {
        getBackgroundImage: () => ({ visible: false, x: 0, y: 0, width: 1448, height: 1086 }),
        getFrontImage: () => ({ visible: false, x: 0, y: 0, width: 1448, height: 1086 }),
        getMapBounds: () => ({ x: 0, y: 0, width: 1448, height: 1086 }),
        getSeasonalTreeEffect: () => undefined,
      } as never,
    });
    const { scene } = makeScene();
    const delayedCall = vi.fn();
    Object.assign(scene, {
      cache: { audio: { exists: () => true } },
      sound: {},
      time: { delayedCall },
    });

    scene.create();
    scene.update(0, 16);

    expect(delayedCall).toHaveBeenCalledOnce();
    expect(delayedCall).toHaveBeenCalledWith(2000, expect.any(Function));
    expect(mockAmbient.create).not.toHaveBeenCalled();
    expect(mockAmbient.update).not.toHaveBeenCalled();

    delayedCall.mock.calls[0][1]();
    scene.update(16, 16);
    scene.update(32, 16);

    expect(mockAmbient.create).toHaveBeenCalledOnce();
    expect(mockAmbient.update).toHaveBeenCalledTimes(2);
  });

  it("설정 다이얼로그가 열린 동안 트리를 눌러도 방명록을 열지 않는다", () => {
    useMovementStore.setState({
      mapLoader: {
        getBackgroundImage: () => ({ visible: false, x: 0, y: 0, width: 1448, height: 1086 }),
        getFrontImage: () => ({ visible: false, x: 0, y: 0, width: 1448, height: 1086 }),
        getMapBounds: () => ({ x: 0, y: 0, width: 1448, height: 1086 }),
        getSeasonalTreeEffect: () => ({ id: 436, name: "christmas-tree", x: 734, y: 857 }),
      } as never,
    });
    useSettingsDialogStore.setState({ isOpen: true });
    const { scene, images } = makeScene();

    scene.create();
    const treeBase = images.find((image) => image.texture?.key === "christmas-tree-base");
    treeBase?.emit("pointerdown", {
      downElement: scene.game.canvas,
      event: { clientX: 734, clientY: 857 },
    });

    expect(useGuestbookDialogStore.getState().isOpen).toBe(false);
  });
});
