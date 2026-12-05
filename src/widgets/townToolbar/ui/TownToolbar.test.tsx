// @vitest-environment jsdom
import { useTownPresenceStore } from "@/features/presence";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { type ComponentProps, act } from "react";
import { type Root, createRoot } from "react-dom/client";

import { TownToolbar } from "./TownToolbar";

vi.mock("@/shared/config/supabase.client", () => ({ supabase: {} }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("TownToolbar", () => {
  let root: Root;
  let container: HTMLDivElement;

  beforeEach(() => {
    useTownPresenceStore.setState({ voiceConnectionStatus: "error" });
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    useTownPresenceStore.setState({ voiceConnectionStatus: "idle" });
  });

  it("토큰 응답 전 연결에 실패해도 스피커 후보 역할을 표시한다", () => {
    const props: ComponentProps<typeof TownToolbar> = {
      isSpeaker: false,
      isSpeakerCandidate: true,
    };

    act(() => root.render(<TownToolbar {...props} />));

    expect(container.textContent).toContain("방송자");
    expect(container.querySelector('[role="status"]')?.textContent).toBe("음성 연결 실패");
  });
});
