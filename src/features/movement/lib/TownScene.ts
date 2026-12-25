/**
 * 마을 화면의 Phaser Scene으로 맵·카메라 초기화와 프레임별 갱신 흐름을 조율한다.
 * 맵·카메라, 로컬 입력·캐릭터 조작, 원격 캐릭터 표시는 전용 컨트롤러에 위임하고 환경음 갱신을 연결한다.
 * 캐릭터 스프라이트는 각 설정의 originY를 기준으로 정렬한다.
 */
import { usePlayerRenderStore } from "@/entities/player";
import { useAmbientSoundStore } from "@/features/ambientSound";
import {
  AMBIENT_AUDIO_KEYS,
  AMBIENT_AUDIO_URLS,
  AmbientSoundController,
  CHRISTMAS_TREE_ENTRY_DELAY_MS,
  CHRISTMAS_TREE_SOUND_CONFIG,
  resolveChristmasTreeSources,
} from "@/features/ambientSound/phaser";
import {
  CHARACTER_OPTIONS,
  CharacterId,
  LOCAL_ACTION_ANIMATIONS,
  LocalActionId,
  getActionFrameNumbers,
  getCharacterActionConfig,
  getCharacterConfig,
  getLocalActionAnimationKey,
  useMovementStore,
} from "@/features/movement";
import { SeasonalTreeEffectsController } from "@/features/movement/lib/SeasonalTreeEffectsController";
import { SnowfallEffectsController } from "@/features/movement/lib/SnowfallEffectsController";
import { TownInputController } from "@/features/movement/lib/TownInputController";
import { TownLocalPlayerController } from "@/features/movement/lib/TownLocalPlayerController";
import { TownMapCameraController } from "@/features/movement/lib/TownMapCameraController";
import { TownRemotePlayersController } from "@/features/movement/lib/TownRemotePlayersController";
import {
  applyCharacterConfig,
  getAnimationKey,
  syncCharacterDepth,
} from "@/features/movement/lib/characterSprite";
import { isEditableElementFocused } from "@/features/movement/lib/domFocus";
import { CHRISTMAS_TREE_CONFIG, type SeasonalTreeConfig } from "@/features/movement/model/config";
import { CHARACTER_ACTION_CONFIGS } from "@/shared/constants";
import { useSettingsDialogStore } from "@/shared/store";
import { useGuestbookDialogStore } from "@/shared/store/useGuestbookDialogStore";
import { useNicknameDialogStore } from "@/shared/store/useNicknameDialogStore";
import * as Phaser from "phaser";

const CHARACTER_DEPTH_BASE = 1000;
const GALMURI_FONT_FAMILY = "galmuri9";

export class TownScene extends Phaser.Scene {
  private player!: Phaser.GameObjects.Sprite;
  private inputController?: TownInputController;
  private localPlayerController?: TownLocalPlayerController;
  private mapCameraController?: TownMapCameraController;
  private unsubscribeStore?: () => void;
  private remotePlayersController?: TownRemotePlayersController;
  private playerNameLabel!: Phaser.GameObjects.Text;
  private localUserId: string = "";
  private localCharacterId: CharacterId = "p-boy";
  private christmasTreeAmbientController?: AmbientSoundController;
  private seasonalTreeEffectsController?: SeasonalTreeEffectsController;
  private snowfallEffectsController?: SnowfallEffectsController;

  /** 스프라이트 변경이 캔버스에 반영된 프레임에서 표시 상태를 공개한다. */
  private publishRenderedPlayers = () => {
    if (!this.localUserId || !this.player?.active) return;

    usePlayerRenderStore
      .getState()
      .publishRenderedPlayers([
        this.localUserId,
        ...(this.remotePlayersController?.getRenderedUserIds() ?? []),
      ]);
  };

  /**
   * shutdown 또는 destroy 중 먼저 발생한 시점에 Scene 자원을 정리하고,
   * 나머지 종료 콜백을 해제해 중복 정리를 방지한다.
   */
  private cleanupSceneResources = () => {
    this.events.off("shutdown", this.cleanupSceneResources);
    this.events.off("destroy", this.cleanupSceneResources);
    this.events.off("render", this.publishRenderedPlayers);
    usePlayerRenderStore.getState().reset();

    this.unsubscribeStore?.();
    this.unsubscribeStore = undefined;

    this.inputController?.destroy();
    this.inputController = undefined;
    this.localPlayerController?.destroy();
    this.localPlayerController = undefined;
    this.mapCameraController?.destroy();
    this.mapCameraController = undefined;
    this.remotePlayersController?.destroy();
    this.remotePlayersController = undefined;
    this.christmasTreeAmbientController?.destroy();
    this.christmasTreeAmbientController = undefined;
    this.seasonalTreeEffectsController?.destroy();
    this.seasonalTreeEffectsController = undefined;
    this.snowfallEffectsController?.destroy();
    this.snowfallEffectsController = undefined;
    useGuestbookDialogStore.getState().setOpen(false);
  };

  constructor(private readonly treeConfig: SeasonalTreeConfig = CHRISTMAS_TREE_CONFIG) {
    super("TownScene");
  }

  preload = () => {
    const mapLoader = useMovementStore.getState().mapLoader;
    TownMapCameraController.preload(this, mapLoader);

    // 플레이어 캐릭터 스프라이트 시트 로드
    CHARACTER_OPTIONS.forEach((character) => {
      this.load.spritesheet(character.assetKey, character.assetUrl, {
        frameWidth: character.frameWidth,
        frameHeight: character.frameHeight,
      });
    });

    Object.values(CHARACTER_ACTION_CONFIGS).forEach((actionConfig) => {
      this.load.spritesheet(actionConfig.assetKey, actionConfig.assetUrl, {
        frameWidth: actionConfig.frameWidth,
        frameHeight: actionConfig.frameHeight,
      });
    });

    if (this.treeConfig.eventType === "christmas") {
      this.load.audio(AMBIENT_AUDIO_KEYS.CHRISTMAS_TREE, AMBIENT_AUDIO_URLS.CHRISTMAS_TREE);
    }

    SeasonalTreeEffectsController.preload(this, this.treeConfig);
  };

  create = () => {
    usePlayerRenderStore.getState().reset();
    this.events.once("shutdown", this.cleanupSceneResources);
    this.events.once("destroy", this.cleanupSceneResources);

    const store = useMovementStore.getState();
    const mapLoader = store.mapLoader;
    const initialPos = store.position;
    // MovementStore에서 유저 ID 가져오기 (동기화됨)
    this.localUserId = store.userId;
    this.localCharacterId = store.characterId;
    const localCharacterConfig = getCharacterConfig(store.characterId);

    this.mapCameraController = new TownMapCameraController(this, mapLoader);

    // 방향별 걷기 애니메이션 등록 (가로 3열, 세로 4행 기준)
    // 프레임 순서: 왼발 → 양발 → 오른발 → 양발 (걷는 발부터 시작하여 짧은 입력에도 발 움직임이 보임)
    const animConfig = [
      { key: "walk-down", frames: [1, 0, 2, 0] }, // 1행 (아래)
      { key: "walk-left", frames: [4, 3, 5, 3] }, // 2행 (왼쪽)
      { key: "walk-right", frames: [7, 6, 8, 6] }, // 3행 (오른쪽)
      { key: "walk-up", frames: [10, 9, 11, 9] }, // 4행 (위)
    ];

    CHARACTER_OPTIONS.forEach((character) => {
      animConfig.forEach((anim) => {
        this.anims.create({
          key: getAnimationKey(character, anim.key),
          frames: this.anims.generateFrameNumbers(character.assetKey, { frames: anim.frames }),
          frameRate: 6,
          repeat: -1,
        });
      });
    });

    CHARACTER_OPTIONS.forEach((character) => {
      const actionConfig = getCharacterActionConfig(character.id);
      const actionIds = Object.keys(LOCAL_ACTION_ANIMATIONS) as LocalActionId[];

      actionIds.forEach((actionId) => {
        const action = LOCAL_ACTION_ANIMATIONS[actionId];
        const animationKey = getLocalActionAnimationKey(character.id, actionId);

        if (!this.anims.exists(animationKey)) {
          this.anims.create({
            key: animationKey,
            frames: this.anims.generateFrameNumbers(actionConfig.assetKey, {
              frames: getActionFrameNumbers(actionId),
            }),
            frameRate: action.fps,
            repeat: action.repeat,
          });
        }
      });
    });

    this.player = this.add.sprite(initialPos.x, initialPos.y, localCharacterConfig.assetKey, 0); // 기본 정지 프레임(정면, 양발)
    applyCharacterConfig(this.player, localCharacterConfig);

    this.playerNameLabel = this.add.text(
      initialPos.x,
      initialPos.y - localCharacterConfig.labelOffsetY,
      store.nickname,
      {
        fontFamily: GALMURI_FONT_FAMILY,
        fontSize: "12px",
        color: "#ffffff",
        backgroundColor: "#00000088",
        padding: { x: 4, y: 2 },
      },
    );
    this.playerNameLabel.setOrigin(0.5, 1); // 이름표의 바닥을 기준점으로 설정
    syncCharacterDepth(this.player, this.playerNameLabel);

    if (mapLoader) this.snowfallEffectsController = new SnowfallEffectsController(this, mapLoader);

    this.inputController = new TownInputController(this.input.keyboard!);
    this.localPlayerController = new TownLocalPlayerController(this.player, {
      updatePosition: (delta) => useMovementStore.getState().updatePosition(delta),
      startLocalAction: (actionId) => useMovementStore.getState().startLocalAction(actionId),
      stopLocalAction: () => useMovementStore.getState().stopLocalAction(),
    });

    this.mapCameraController.renderFrontLayer();

    // 배경색 설정 (맵 이미지 로드 실패/바깥 영역용)
    this.cameras.main.setBackgroundColor(
      getComputedStyle(this.game.canvas).getPropertyValue("--winter-town-canvas-background").trim(),
    );

    const christmasTreeSources =
      mapLoader && this.treeConfig.eventType === "christmas"
        ? resolveChristmasTreeSources(mapLoader)
        : [];
    if (
      christmasTreeSources.length > 0 &&
      this.cache?.audio?.exists(AMBIENT_AUDIO_KEYS.CHRISTMAS_TREE)
    ) {
      // 지연 대기 중 blur로 AudioContext가 suspend되지 않도록 먼저 끈다.
      this.sound.pauseOnBlur = false;

      // 입장 직후 캐롤이 갑자기 들리지 않도록 컨트롤러 생성을 한 번만 지연한다.
      // 생성 전에는 update()가 no-op이고, 생성 후에는 기존 거리·마을·음소거 조건을 그대로 따른다.
      // 대기 중인 타이머는 Scene shutdown/destroy 시 Phaser Clock이 함께 제거한다.
      this.time.delayedCall(CHRISTMAS_TREE_ENTRY_DELAY_MS, () => {
        this.christmasTreeAmbientController = new AmbientSoundController(
          this,
          AMBIENT_AUDIO_KEYS.CHRISTMAS_TREE,
          christmasTreeSources,
          CHRISTMAS_TREE_SOUND_CONFIG,
        );
      });
    }

    if (mapLoader) {
      const seasonalTreeEffect = mapLoader.getSeasonalTreeEffect();
      if (seasonalTreeEffect) {
        this.seasonalTreeEffectsController = new SeasonalTreeEffectsController(
          this,
          seasonalTreeEffect,
          CHARACTER_DEPTH_BASE,
          this.treeConfig,
          (position) => {
            if (useSettingsDialogStore.getState().isOpen) return;
            useGuestbookDialogStore.getState().setOpen(true, position);
          },
        );
      }
    }

    this.remotePlayersController = new TownRemotePlayersController(this);
    this.remotePlayersController.sync(store.remotePlayers, this.localUserId);

    // Zustand 스토어 구독: 필요한 필드만 선택하여 불필요한 리렌더링 방지
    this.unsubscribeStore = useMovementStore.subscribe(
      (state) => ({
        position: state.position,
        nickname: state.nickname,
        remotePlayers: state.remotePlayers,
        userId: state.userId,
        characterId: state.characterId,
      }),
      (next, prev) => {
        if (!this.player || !this.playerNameLabel || !this.player.active) return;

        // 유저 ID가 뒤늦게 설정된 경우를 대비해 업데이트
        if (!this.localUserId && next.userId) {
          this.localUserId = next.userId;
          this.remotePlayersController?.sync(next.remotePlayers, this.localUserId);
        }

        // 로컬 플레이어 위치 업데이트 (변경된 경우만)
        if (next.position !== prev.position) {
          this.player.setPosition(next.position.x, next.position.y);
          // 이름표 위치는 update() 루프에서 매 프레임 갱신하므로 여기서 중복 처리하지 않음
        }

        // 로컬 닉네임 업데이트 (변경된 경우만)
        if (next.nickname !== prev.nickname) {
          this.playerNameLabel.setText(next.nickname || "익명");
        }

        if (next.characterId !== prev.characterId) {
          this.localCharacterId = next.characterId;
          if (!this.localPlayerController?.isActionActive()) {
            applyCharacterConfig(this.player, getCharacterConfig(next.characterId));
          }
        }

        // 타 플레이어 위치 업데이트 (참조가 변경된 경우에만)
        if (next.remotePlayers !== prev.remotePlayers) {
          this.remotePlayersController?.sync(next.remotePlayers, this.localUserId);
        }
      },
      {
        equalityFn: (a, b) =>
          a.position === b.position &&
          a.nickname === b.nickname &&
          a.remotePlayers === b.remotePlayers &&
          a.userId === b.userId &&
          a.characterId === b.characterId,
      },
    );

    // 카메라가 플레이어를 화면 중앙에 오도록 고정
    this.mapCameraController.follow(this.player);
    this.events.on("render", this.publishRenderedPlayers);
  };

  /**
   * 매 프레임 호출되는 게임 루프
   * 타 플레이어 위치 보간(LERP), 애니메이션 처리 및 로컬 플레이어 입력 처리
   */
  update = (_time: number, delta: number) => {
    const store = useMovementStore.getState();

    /**
     * 1. 타 플레이어 위치 보간 및 애니메이션 처리
     * 네트워크 지연 고려하여 목표 위치까지 부드럽게 이동(LERP) 및 방향에 맞는 애니메이션 재생
     */
    this.remotePlayersController?.update(store.remotePlayers, delta, this.localCharacterId);

    // 2. 로컬 플레이어 입력 처리
    // 입력 차단은 로컬 입력에만 적용해 원격 표시와 환경음 갱신은 계속한다.
    const isInputFocused = isEditableElementFocused();
    const isSettingsOpen = useSettingsDialogStore.getState().isOpen;
    const isNicknameOpen = useNicknameDialogStore.getState().isOpen;
    const isGuestbookOpen = useGuestbookDialogStore.getState().isOpen;
    const isInputBlocked = isInputFocused || isSettingsOpen || isNicknameOpen || isGuestbookOpen;

    const localInput = this.inputController?.read(isInputBlocked);
    if (localInput) {
      this.localPlayerController?.update(localInput, this.localCharacterId);
    }

    /**
     * 3. 로컬 플레이어 이름표 실시간 동기화
     * 캐릭터 애니메이션 프레임 변화나 이동에 상관없이 이름표가 항상 머리 위 정해진 위치에 오도록 강제
     * 이름표 기준점(setOrigin)이 하단 중앙(0.5, 1)이므로 겹침 없이 렌더링
     */
    if (this.playerNameLabel && this.player) {
      this.playerNameLabel.setPosition(
        this.player.x,
        this.player.y - getCharacterConfig(this.localCharacterId).labelOffsetY,
      );
      syncCharacterDepth(this.player, this.playerNameLabel);
    }

    // 4. 캐롤의 거리 기반 볼륨 갱신
    // villageId는 이번 프레임 입력 처리(updatePosition) 이후의 최신 값을 다시 조회해 사용한다.
    // 사용자 볼륨/음소거 설정은 매 프레임 store snapshot을 pull해 출력 배율로 반영한다(별도 구독 없음).
    const ambientSettings = useAmbientSoundStore.getState();
    this.christmasTreeAmbientController?.update(
      this.player,
      useMovementStore.getState().villageId,
      ambientSettings.isChristmasTreeMuted ? 0 : ambientSettings.christmasTreeVolume,
    );
  };
}
