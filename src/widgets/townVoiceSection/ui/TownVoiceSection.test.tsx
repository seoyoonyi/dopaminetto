// @vitest-environment jsdom
import { useTownPresenceStore } from "@/features/presence";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { act } from "react";
import { type Root, createRoot } from "react-dom/client";

import { TownVoiceSection } from "./TownVoiceSection";

const { townVoiceClientMock } = vi.hoisted(() => ({
  townVoiceClientMock: vi.fn(() => null),
}));

vi.mock("@/features/voiceChat", () => ({ TownVoiceClient: townVoiceClientMock }));
vi.mock("@/shared/config/supabase.client", () => ({ supabase: {} }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("TownVoiceSection", () => {
  let root: Root;
  let container: HTMLDivElement;

  beforeEach(() => {
    useTownPresenceStore.setState({ voiceConnectionStatus: "idle", participants: [] });
    townVoiceClientMock.mockClear();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    useTownPresenceStore.setState({ voiceConnectionStatus: "paused" });
  });

  it("방송 중이 아닌 청취자는 음성 클라이언트를 마운트하지 않는다", () => {
    act(() =>
      root.render(
        <TownVoiceSection userNickname="tester" voiceRole={null} onRoleChange={vi.fn()} />,
      ),
    );

    expect(townVoiceClientMock).not.toHaveBeenCalled();
  });

  it("인증된 스피커 후보는 방송을 시작할 수 있도록 최초 연결한다", () => {
    act(() =>
      root.render(
        <TownVoiceSection
          userNickname="방송자"
          isSpeakerCandidate
          voiceRole={null}
          onRoleChange={vi.fn()}
        />,
      ),
    );

    expect(townVoiceClientMock).toHaveBeenCalledOnce();
  });

  it("임시 음성 중단 상태에서는 스피커 후보도 연결하지 않는다", () => {
    useTownPresenceStore.setState({ voiceConnectionStatus: "paused" });

    act(() =>
      root.render(
        <TownVoiceSection
          userNickname="방송자"
          isSpeakerCandidate
          voiceRole={null}
          onRoleChange={vi.fn()}
        />,
      ),
    );

    expect(townVoiceClientMock).not.toHaveBeenCalled();
  });

  it("Presence에서 스피커 송출이 확인되면 청취자를 연결한다", () => {
    useTownPresenceStore.setState({
      participants: [
        {
          userId: "speaker-id",
          nickname: "방송자",
          presenceRef: "speaker-ref",
          villageId: "lobby",
          isSpeaker: true,
          voiceConnected: true,
          audioEnabled: true,
        },
      ],
    });

    act(() =>
      root.render(
        <TownVoiceSection userNickname="listener" voiceRole={null} onRoleChange={vi.fn()} />,
      ),
    );

    expect(townVoiceClientMock).toHaveBeenCalledOnce();
  });

  it("마이크가 꺼진 스피커는 청취자 연결을 시작하지 않는다", () => {
    useTownPresenceStore.setState({
      participants: [
        {
          userId: "speaker-id",
          nickname: "방송자",
          presenceRef: "speaker-ref",
          villageId: "lobby",
          isSpeaker: true,
          audioEnabled: false,
        },
      ],
    });

    act(() =>
      root.render(
        <TownVoiceSection userNickname="listener" voiceRole={null} onRoleChange={vi.fn()} />,
      ),
    );

    expect(townVoiceClientMock).not.toHaveBeenCalled();
  });

  it("클라이언트 cleanup의 idle 상태가 임시 중단을 해제하지 않는다", () => {
    useTownPresenceStore.setState({ voiceConnectionStatus: "paused" });
    useTownPresenceStore.getState().setVoiceConnectionStatus("idle");

    expect(useTownPresenceStore.getState().voiceConnectionStatus).toBe("paused");
  });

  it("중단 상태를 해제해도 방송이 없으면 일반 청취자는 마운트하지 않는다", () => {
    act(() =>
      root.render(
        <TownVoiceSection userNickname="tester" voiceRole={null} onRoleChange={vi.fn()} />,
      ),
    );

    act(() => useTownPresenceStore.setState({ voiceConnectionStatus: "idle" }));

    expect(townVoiceClientMock).not.toHaveBeenCalled();
  });
});
