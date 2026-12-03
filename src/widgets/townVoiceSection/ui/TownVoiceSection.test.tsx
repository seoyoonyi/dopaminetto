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
    useTownPresenceStore.setState({ voiceConnectionStatus: "paused" });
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

  it("임시 중단 중에는 음성 클라이언트를 마운트하지 않는다", () => {
    act(() =>
      root.render(
        <TownVoiceSection userNickname="tester" voiceRole={null} onRoleChange={vi.fn()} />,
      ),
    );

    expect(townVoiceClientMock).not.toHaveBeenCalled();
  });

  it("클라이언트 cleanup의 idle 상태가 임시 중단을 해제하지 않는다", () => {
    useTownPresenceStore.getState().setVoiceConnectionStatus("idle");

    expect(useTownPresenceStore.getState().voiceConnectionStatus).toBe("paused");
  });

  it("중단 상태를 해제하면 보존된 음성 클라이언트를 마운트한다", () => {
    act(() =>
      root.render(
        <TownVoiceSection userNickname="tester" voiceRole={null} onRoleChange={vi.fn()} />,
      ),
    );

    act(() => useTownPresenceStore.setState({ voiceConnectionStatus: "idle" }));

    expect(townVoiceClientMock).toHaveBeenCalledOnce();
  });
});
