// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { act } from "react";
import { type Root, createRoot } from "react-dom/client";

import { useTownPresenceStore } from "../model/useTownPresenceStore";
import { PresenceToolbarButton } from "./PresenceToolbarButton";

vi.mock("@/shared/config/supabase.client", () => ({ supabase: {} }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("PresenceToolbarButton", () => {
  let root: Root;
  let container: HTMLDivElement;

  beforeEach(() => {
    useTownPresenceStore.setState({ voiceConnectionStatus: "connecting" });
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    useTownPresenceStore.setState({ voiceConnectionStatus: "idle" });
  });

  it("연결 중에는 음량 조절기 대신 상태를 보이고 연결 후 조절기를 보여준다", () => {
    act(() => root.render(<PresenceToolbarButton isSpeaker={false} />));

    expect(container.querySelector('[aria-label="방송 음량"]')).toBeNull();
    expect(container.querySelector('[role="status"]')?.textContent).toBe("음성 연결 중…");

    act(() => useTownPresenceStore.setState({ voiceConnectionStatus: "connected" }));

    expect(container.querySelector('[aria-label="방송 음량"]')).not.toBeNull();
    expect(container.querySelector('[role="status"]')).toBeNull();
  });

  it("연결 실패 시에도 조절기를 숨기고 실패 상태를 보여준다", () => {
    useTownPresenceStore.setState({ voiceConnectionStatus: "error" });
    act(() => root.render(<PresenceToolbarButton isSpeaker={false} />));

    expect(container.querySelector('[aria-label="방송 음량"]')).toBeNull();
    expect(container.querySelector('[role="status"]')?.textContent).toBe("음성 연결 실패");
  });

  it("방송자 연결 오류 문구는 왼쪽 정렬한다", () => {
    useTownPresenceStore.setState({ voiceConnectionStatus: "error" });
    act(() => root.render(<PresenceToolbarButton isSpeaker />));

    const status = container.querySelector('[role="status"]');
    const statusClasses = status?.className.split(/\s+/) ?? [];
    expect(statusClasses).toContain("text-left");
    expect(statusClasses).not.toContain("text-center");
  });

  it("방송자 연결 중 문구도 왼쪽 정렬한다", () => {
    useTownPresenceStore.setState({ voiceConnectionStatus: "connecting" });
    act(() => root.render(<PresenceToolbarButton isSpeaker />));

    const statusClasses = container.querySelector('[role="status"]')?.className.split(/\s+/) ?? [];
    expect(statusClasses).toContain("text-left");
    expect(statusClasses).not.toContain("text-center");
  });

  it("방송이 없을 때는 방송 시작 시 음성이 연결된다고 안내한다", () => {
    useTownPresenceStore.setState({ voiceConnectionStatus: "idle" });
    act(() => root.render(<PresenceToolbarButton isSpeaker={false} />));

    expect(container.querySelector('[role="status"]')?.textContent).toBe(
      "방송이 시작되면 음성이 연결됩니다.",
    );
  });

  it("음성 기능이 임시 중단되면 중단 상태를 표시한다", () => {
    useTownPresenceStore.setState({ voiceConnectionStatus: "paused" });
    act(() => root.render(<PresenceToolbarButton isSpeaker={false} />));

    expect(container.querySelector('[aria-label="방송 음량"]')).toBeNull();
    expect(container.querySelector('[role="status"]')?.textContent).toBe("음성 기능 일시 중단");
  });
});
