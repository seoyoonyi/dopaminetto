// @vitest-environment jsdom
import { useMovementStore } from "@/features/movement/model/useMovementStore";
import { useSettingsDialogStore } from "@/shared/store";
import { useChristmasCardCountStore } from "@/shared/store/useChristmasCardCountStore";
import { useGuestbookDialogStore } from "@/shared/store/useGuestbookDialogStore";
import { useNicknameDialogStore } from "@/shared/store/useNicknameDialogStore";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { makeScene, mockAmbient, shutdownScenes } from "./townSceneTestUtils";

describe("TownScene 크리스마스 트리 연동", () => {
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
    useMovementStore.setState({ remotePlayers: {}, userId: "" });
    useChristmasCardCountStore.setState({ count: null });
    vi.restoreAllMocks();
  });

  it("트리 본체와 24프레임 장식 시트를 미리 불러온다", () => {
    const { scene } = makeScene();

    scene.preload();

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

  it("승인된 맵 위치에 트리 본체와 첫 장식 프레임을 표시한다", () => {
    useMovementStore.setState({
      mapLoader: {
        getBackgroundImage: () => ({ visible: false, x: 0, y: 0, width: 1448, height: 1086 }),
        getFrontImage: () => ({ visible: false, x: 0, y: 0, width: 1448, height: 1086 }),
        getMapBounds: () => ({ x: 0, y: 0, width: 1448, height: 1086 }),
        getChristmasTreeEffect: () => ({ id: 436, name: "christmas-tree", x: 734, y: 857 }),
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
        getChristmasTreeEffect: () => ({ id: 436, name: "christmas-tree", x: 734, y: 857 }),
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
      getChristmasTreeEffect: () => ({ id: 436, name: "christmas-tree", x: 734, y: 857 }),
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
    useChristmasCardCountStore.getState().setCount(7);

    expect(firstBadge?.text).toBe("");
    expect(secondBadge?.text).toBe("메시지 7개");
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
        getChristmasTreeEffect: () => undefined,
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
        getChristmasTreeEffect: () => ({ id: 436, name: "christmas-tree", x: 734, y: 857 }),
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
