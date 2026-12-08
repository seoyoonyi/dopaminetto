import { usePlayerRenderStore } from "@/entities/player";
import { VillageId } from "@/entities/village";
import { TOWN_MAIN_CHANNEL } from "@/shared/lib/realtime";
import {
  DEPARTURE_GRACE_MS,
  createDepartureGraceController,
} from "@/shared/lib/realtime/departureGrace";
import { getTownChannelStatus } from "@/shared/lib/realtime/townChannelManager";
import { toast } from "sonner";
import { v4 as uuidv4 } from "uuid";
import { create } from "zustand";

import { groupParticipantsByVillage } from "../lib/groupByVillage";
import { PresenceParticipant } from "../types";
import { resolvePresenceParticipants } from "./presenceParticipants";
import { usePresenceNotificationStore } from "./usePresenceNotificationStore";

interface TownPresenceState {
  participants: PresenceParticipant[];
  groupedParticipants: Partial<Record<VillageId, PresenceParticipant[]>>;
  isConnected: boolean;
  lastSyncedAt?: string;
  localJoinedAt: string;
  localSessionId: string;
  previousUserIds: Set<string>;
  isAwaitingInitialJoin: boolean;
  /** 현재 유저의 음성 채널 연결 여부. presence track payload에 포함되어 다른 유저에게 공유된다. */
  voiceConnected: boolean;
  /** 현재 유저에게 표시할 음성 채널 연결 진행 상태 */
  // voiceConnectionStatus: "idle" | "connecting" | "connected" | "error";
  voiceConnectionStatus: "paused" | "idle" | "connecting" | "connected" | "error";
  /** 현재 유저의 발표용 마이크 활성 여부. presence track payload에 포함되어 다른 유저에게 공유된다. */
  audioEnabled: boolean;
  /** 현재 유저가 툴바 음성 제어 UI에서 마이크 토글을 제어할 수 있는지 여부 */
  canToggleAudio: boolean;
  /** 현재 유저의 마이크 토글을 수행하는 로컬 제어 함수 */
  toggleLocalAudio: (() => Promise<void>) | null;
  /**
   * 마이크 토글 SDK 호출이 진행 중인지 여부.
   * true인 동안 버튼을 disabled 처리해 중복 클릭을 막는다.
   */
  isAudioToggling: boolean;

  setParticipants: (participants: PresenceParticipant[], currentUserId: string) => void;
  flushPendingNotifications: () => void;
  clearPendingNotifications: () => void;
  setConnectionState: (isConnected: boolean) => void;
  /**
   * 정상 퇴장(뒤로가기/페이지 이탈) 신호를 받으면 grace 없이 즉시 참여자를 제거한다.
   * 신호가 없는 비정상 종료는 기존 presence leave + grace가 fallback으로 처리한다.
   */
  markParticipantDeparted: (userId: string, sessionId: string) => void;
  /** 음성 연결 상태를 업데이트하고 presence track이 재전송되도록 한다. */
  setVoiceConnected: (voiceConnected: boolean) => void;
  /** 툴바에 표시할 음성 연결 진행 상태를 업데이트한다. */
  setVoiceConnectionStatus: (
    voiceConnectionStatus: "paused" | "idle" | "connecting" | "connected" | "error",
  ) => void;
  /** 발표용 마이크 활성 상태를 업데이트하고 presence track이 재전송되도록 한다. */
  setAudioEnabled: (audioEnabled: boolean) => void;
  /** 툴바 음성 제어 UI에서 사용할 마이크 토글 제어기를 등록한다. */
  setAudioController: (
    canToggleAudio: boolean,
    toggleLocalAudio: (() => Promise<void>) | null,
  ) => void;
  /** 마이크 토글 SDK 호출 진행 상태를 업데이트한다. */
  setAudioToggling: (isAudioToggling: boolean) => void;
  reset: () => void;
}

export const useTownPresenceStore = create<TownPresenceState>((set, get) => {
  const pendingNotifications = new Map<
    string,
    { type: "join" | "leave"; nickname: string; playerId?: string }
  >();

  const queueNotification = (participant: PresenceParticipant, type: "join" | "leave") => {
    const pending = pendingNotifications.get(participant.userId);
    // 화면에 반영되기 전에 뒤집힌 입퇴장은 서로 상쇄한다.
    if (pending && pending.type !== type) {
      pendingNotifications.delete(participant.userId);
      return;
    }
    if (!usePresenceNotificationStore.getState().isPresenceNotificationEnabled) return;
    // 구버전 presence에는 캐릭터 ID가 없어 제거 완료 여부를 판정할 수 없다.
    if (type === "leave" && !participant.playerId) return;
    pendingNotifications.set(participant.userId, {
      type,
      nickname: participant.nickname,
      playerId: participant.playerId,
    });
  };

  /**
   * 가장 최근 presence 스냅샷에서 정상 퇴장한 이전 등록을 제외한 userId 집합이다.
   * store의 participants는 departure grace 동안 이탈 후보를 계속 표시(retain)하므로,
   * "지금 실제로 존재하는가"를 판단하려면 store가 아니라 이 원본 스냅샷을 봐야 한다 —
   * get().participants를 쓰면 보류 중인 유저가 항상 "존재함"으로 판정되는 순환 오류가 생긴다.
   */
  let latestRawSnapshotUserIds = new Set<string>();
  // sync-leave 이후 서버가 아직 제거하지 않은 동일 presence 등록의 재등장을 막는다.
  const departedPresenceRefs = new Map<string, Set<string | undefined>>();

  /**
   * 이탈 확정 유예(grace) 정책. Movement의 remote player 제거와 동일한 shared 정책을 쓴다
   * (shared/lib/realtime/departureGrace.ts). town:main 채널이 재연결 중일 때 grace가
   * 만료되면 즉시 확정하지 않고, 신선한 presence 스냅샷이 도착할 때(reconcile) 재검증한다.
   */
  /**
   * 이탈을 최종 확정한다. 참여자 목록에서 제거하고 화면 반영을 기다리는 알림을 등록한다.
   * grace 만료(onConfirmed)와 정상 퇴장 신호(markParticipantDeparted) 양쪽에서 쓴다.
   * 이미 목록에 없으면 아무 것도 하지 않는다.
   */
  const confirmDeparture = (userId: string) => {
    const latestState = get();
    const departedParticipant = latestState.participants.find((p) => p.userId === userId);
    if (!departedParticipant) return;

    const nextParticipants = latestState.participants.filter((p) => p.userId !== userId);

    queueNotification(departedParticipant, "leave");

    set({
      participants: nextParticipants,
      groupedParticipants: groupParticipantsByVillage(nextParticipants),
      lastSyncedAt: new Date().toISOString(),
      previousUserIds: new Set(nextParticipants.map((p) => p.userId)),
    });
    get().flushPendingNotifications();
  };

  const departureController = createDepartureGraceController({
    graceMs: DEPARTURE_GRACE_MS,
    isChannelReconnecting: () => getTownChannelStatus(TOWN_MAIN_CHANNEL) !== "SUBSCRIBED",
    isPresentInSnapshot: (userId) => latestRawSnapshotUserIds.has(userId),
    onConfirmed: (userId) => confirmDeparture(userId),
  });

  return {
    participants: [],
    groupedParticipants: {},
    isConnected: false,
    lastSyncedAt: undefined,
    localJoinedAt: new Date().toISOString(),
    localSessionId: uuidv4(),
    previousUserIds: new Set(),
    isAwaitingInitialJoin: true,
    voiceConnected: false,
    // TownVoiceSection의 마운트를 막아 음성 기능을 임시 중단한다. 재개 시 idle로 되돌린다.
    voiceConnectionStatus: "paused",
    audioEnabled: false,
    canToggleAudio: false,
    toggleLocalAudio: null,
    isAudioToggling: false,

    clearPendingNotifications: () => pendingNotifications.clear(),

    flushPendingNotifications: () => {
      if (!usePresenceNotificationStore.getState().isPresenceNotificationEnabled) {
        pendingNotifications.clear();
        return;
      }
      const { isSceneReady, renderedUserIds } = usePlayerRenderStore.getState();
      if (!isSceneReady) return;

      pendingNotifications.forEach((notification, userId) => {
        const isJoin = notification.type === "join";
        // grace 동안 목록에 남아 있어도 원본 스냅샷에서 사라진 입장은 알리지 않는다.
        if (isJoin && !latestRawSnapshotUserIds.has(userId)) return;
        const participant = get().participants.find((p) => p.userId === userId);
        const playerId = participant?.playerId ?? notification.playerId;
        if (!playerId || renderedUserIds.has(playerId) !== isJoin) return;

        pendingNotifications.delete(userId);
        const nickname = participant?.nickname ?? notification.nickname;
        toast(`${nickname}님이 ${isJoin ? "입장" : "퇴장"}했습니다.`, { duration: 3000 });
      });
    },

    setParticipants: (participants, currentUserId) => {
      departedPresenceRefs.forEach((presenceRefs, userId) => {
        presenceRefs.forEach((presenceRef) => {
          if (!participants.some((p) => p.userId === userId && p.presenceRef === presenceRef)) {
            presenceRefs.delete(presenceRef);
          }
        });
        if (presenceRefs.size === 0) departedPresenceRefs.delete(userId);
      });
      participants = participants.filter(
        (p) => !departedPresenceRefs.get(p.userId)?.has(p.presenceRef),
      );
      latestRawSnapshotUserIds = new Set(participants.map((p) => p.userId));

      const state = get();
      const resolvedParticipants = resolvePresenceParticipants({
        currentUserId,
        isAwaitingInitialJoin: state.isAwaitingInitialJoin,
        nextParticipants: participants,
        pendingDepartureUserIds: departureController.getPendingIds(),
        previousParticipants: state.participants,
        previousUserIds: state.previousUserIds,
      });

      resolvedParticipants.recoveredPendingDepartureUserIds.forEach((userId) => {
        departureController.cancel(userId);
      });

      resolvedParticipants.departureCandidates.forEach((previousParticipant) => {
        departureController.schedule(previousParticipant.userId);
      });

      const groupedParticipants = groupParticipantsByVillage(
        resolvedParticipants.displayParticipants,
      );
      const initialJoinParticipant = resolvedParticipants.initialJoinParticipant;
      if (initialJoinParticipant) {
        set({
          participants: resolvedParticipants.displayParticipants,
          groupedParticipants,
          lastSyncedAt: new Date().toISOString(),
          previousUserIds: resolvedParticipants.currentUserIdSet,
          isAwaitingInitialJoin: false,
        });

        departureController.reconcile();
        get().flushPendingNotifications();
        return;
      }

      resolvedParticipants.joinToastParticipants.forEach((participant) => {
        queueNotification(participant, "join");
      });

      set({
        participants: resolvedParticipants.displayParticipants,
        groupedParticipants,
        lastSyncedAt: new Date().toISOString(),
        previousUserIds: resolvedParticipants.currentUserIdSet,
      });

      // 신선한 presence 스냅샷이 반영된 뒤, 재연결 중이라 확정을 보류해뒀던 이탈을 재검증한다.
      departureController.reconcile();
      get().flushPendingNotifications();
    },

    setConnectionState: (isConnected) => set({ isConnected }),

    markParticipantDeparted: (userId, sessionId) => {
      if (!sessionId) return;
      const participant = get().participants.find((p) => p.userId === userId);
      if (!participant || participant.sessionId !== sessionId) return;
      const presenceRefs = departedPresenceRefs.get(userId) ?? new Set<string | undefined>();
      presenceRefs.add(participant.presenceRef);
      departedPresenceRefs.set(userId, presenceRefs);
      latestRawSnapshotUserIds.delete(userId);
      departureController.cancel(userId);
      confirmDeparture(userId);
    },

    setVoiceConnected: (voiceConnected) => set({ voiceConnected }),

    setVoiceConnectionStatus: (voiceConnectionStatus) => {
      // 임시 중단으로 해제된 TownVoiceClient의 cleanup이 idle로 상태를 되돌리지 않게 한다.
      if (get().voiceConnectionStatus === "paused" && voiceConnectionStatus !== "paused") return;
      set({ voiceConnectionStatus });
    },

    /**
     * 발표용 마이크 활성 상태를 업데이트하고 presence track이 재전송되도록 한다.
     */
    setAudioEnabled: (audioEnabled) => set({ audioEnabled }),

    /**
     * 툴바 음성 제어 UI에서 사용할 마이크 토글 제어기를 등록한다.
     */
    setAudioController: (canToggleAudio, toggleLocalAudio) =>
      set({
        canToggleAudio,
        toggleLocalAudio,
      }),

    setAudioToggling: (isAudioToggling) => set({ isAudioToggling }),

    reset: () => {
      departureController.cancelAll();
      pendingNotifications.clear();
      latestRawSnapshotUserIds.clear();
      departedPresenceRefs.clear();

      set({
        participants: [],
        groupedParticipants: {},
        isConnected: false,
        lastSyncedAt: undefined,
        localSessionId: uuidv4(),
        previousUserIds: new Set(),
        isAwaitingInitialJoin: true,
        voiceConnected: false,
        voiceConnectionStatus: "paused",
        audioEnabled: false,
        canToggleAudio: false,
        toggleLocalAudio: null,
        isAudioToggling: false,
      });
    },
  };
});
