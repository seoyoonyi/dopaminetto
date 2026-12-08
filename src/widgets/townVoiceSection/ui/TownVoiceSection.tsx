"use client";

import { useListeningVolumeStore, useTownPresenceStore } from "@/features/presence";
import { TownVoiceClient } from "@/features/voiceChat";
import type { VoiceRole } from "@/features/voiceChat";

interface TownVoiceSectionProps {
  userNickname: string;
  isSpeakerCandidate?: boolean;
  voiceRole: VoiceRole | null;
  onRoleChange: (role: VoiceRole | null) => void;
}

export function TownVoiceSection({
  userNickname,
  isSpeakerCandidate = false,
  voiceRole,
  onRoleChange,
}: TownVoiceSectionProps) {
  const voiceConnectionStatus = useTownPresenceStore((state) => state.voiceConnectionStatus);
  const participants = useTownPresenceStore((state) => state.participants);
  const setVoiceConnected = useTownPresenceStore((state) => state.setVoiceConnected);
  const setVoiceConnectionStatus = useTownPresenceStore((state) => state.setVoiceConnectionStatus);
  const setAudioEnabled = useTownPresenceStore((state) => state.setAudioEnabled);
  const setAudioController = useTownPresenceStore((state) => state.setAudioController);
  const listeningVolume = useListeningVolumeStore((state) => state.listeningVolume);
  const setAudioToggling = useTownPresenceStore((state) => state.setAudioToggling);

  // 클라이언트 마운트가 토큰 발급과 모든 자동 재연결 경로를 시작하므로 임시 중단 중에는 마운트하지 않는다.
  const isBroadcasting = participants.some(
    (participant) =>
      participant.isSpeaker && participant.voiceConnected && participant.audioEnabled,
  );

  return voiceConnectionStatus === "paused" || (!isSpeakerCandidate && !isBroadcasting) ? null : (
    <TownVoiceClient
      nickname={userNickname}
      voiceRole={voiceRole}
      listeningVolume={listeningVolume}
      onRoleChange={onRoleChange}
      onConnectionChange={setVoiceConnected}
      onConnectionStatusChange={setVoiceConnectionStatus}
      onAudioEnabledChange={setAudioEnabled}
      onAudioControllerChange={setAudioController}
      onAudioTogglingChange={setAudioToggling}
    />
  );
}
