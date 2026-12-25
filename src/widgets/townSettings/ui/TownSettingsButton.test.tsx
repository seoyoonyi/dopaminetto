// @vitest-environment jsdom
import { usePresenceNotificationStore } from "@/features/presence";
import { useSettingsDialogStore } from "@/shared/store";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { act } from "react";
import { Root, createRoot } from "react-dom/client";

import { TownSettingsButton } from "./TownSettingsButton";

vi.mock("@/shared/config/supabase.client", () => ({
  supabase: {},
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// jsdom에 없는 API를 Radix(Dialog/Tooltip)가 참조하므로 최소 polyfill을 둔다.
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver ??= ResizeObserverStub as unknown as typeof ResizeObserver;
if (!Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = () => {};
}
if (!Element.prototype.hasPointerCapture) {
  Element.prototype.hasPointerCapture = () => false;
}
if (!Element.prototype.setPointerCapture) {
  Element.prototype.setPointerCapture = () => {};
}
if (!Element.prototype.releasePointerCapture) {
  Element.prototype.releasePointerCapture = () => {};
}

let root: Root | null = null;
let container: HTMLDivElement | null = null;

beforeEach(() => {
  useSettingsDialogStore.setState({ isOpen: false });
  localStorage.clear();
  usePresenceNotificationStore.setState({ isPresenceNotificationEnabled: true });
});

afterEach(() => {
  if (root) act(() => root!.unmount());
  container?.remove();
  root = null;
  container = null;
  useSettingsDialogStore.setState({ isOpen: false });
  usePresenceNotificationStore.setState({ isPresenceNotificationEnabled: true });
  localStorage.clear();
  vi.clearAllMocks();
});

async function render() {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root!.render(<TownSettingsButton />);
  });
}

const triggerButton = () =>
  container!.querySelector<HTMLButtonElement>('button[aria-label="설정"]')!;
const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]');

const clickTrigger = async () => {
  await act(async () => {
    triggerButton().dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
};

const pressEscape = async () => {
  await act(async () => {
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  });
  // Radix FocusScope의 focus 복귀는 close 이후 microtask/타이머로 지연될 수 있다.
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
};

// jsdom에는 PageTransitionEvent가 없다. 핸들러가 읽는 것은 event.persisted 뿐이라 최소 형태로 만든다.
async function firePageShow(persisted: boolean) {
  await act(async () => {
    window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted }));
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

const text = () => dialog()!.textContent ?? "";
const notificationCategoryButton = () =>
  Array.from(dialog()!.querySelectorAll<HTMLButtonElement>("nav button")).find(
    (button) => button.textContent === "알림",
  ) ?? null;
const presenceNotificationSwitch = () =>
  dialog()!.querySelector<HTMLButtonElement>('[role="switch"][aria-label="입장·퇴장 알림"]');

describe("TownSettingsButton", () => {
  it("T1: 설정을 열면 shared open 상태가 켜지고 닫으면 해제된다", async () => {
    await render();
    expect(dialog()).toBeNull();
    expect(useSettingsDialogStore.getState().isOpen).toBe(false);
    await clickTrigger();
    expect(dialog()).not.toBeNull();
    expect(useSettingsDialogStore.getState().isOpen).toBe(true);
    for (const label of ["설정", "알림", "타운 환경 설정"]) {
      expect(text()).toContain(label);
    }
    expect(text()).not.toContain("사운드");

    await pressEscape();
    expect(dialog()).toBeNull();
    expect(useSettingsDialogStore.getState().isOpen).toBe(false);
  });

  it("설정 바깥을 누르면 설정을 닫는다", async () => {
    await render();
    await clickTrigger();

    const canvas = document.createElement("canvas");
    const settingsOpenAtCanvasInput: boolean[] = [];
    canvas.addEventListener("pointerdown", () => {
      settingsOpenAtCanvasInput.push(useSettingsDialogStore.getState().isOpen);
    });
    document.body.appendChild(canvas);

    await act(async () => {
      canvas.dispatchEvent(new MouseEvent("pointerdown", { bubbles: true, button: 0 }));
    });

    expect(settingsOpenAtCanvasInput).toEqual([true]);
    expect(useSettingsDialogStore.getState().isOpen).toBe(false);
    expect(dialog()).toBeNull();
    canvas.remove();
  });

  it("T5: bfcache 복원(pageshow persisted)에서만 Settings Dialog를 닫는다", async () => {
    await render();
    await clickTrigger();
    expect(useSettingsDialogStore.getState().isOpen).toBe(true);
    expect(dialog()).not.toBeNull();

    // 최초 load / 단순 탭 복귀에 해당하는 pageshow(persisted=false)는 아무것도 하지 않는다.
    await firePageShow(false);
    expect(useSettingsDialogStore.getState().isOpen).toBe(true);
    expect(dialog()).not.toBeNull();

    // 뒤로가기 bfcache 복원(persisted=true)일 때만 닫는다.
    await firePageShow(true);
    expect(useSettingsDialogStore.getState().isOpen).toBe(false);
    expect(dialog()).toBeNull();
  });

  it("T6: 재진입(재mount)하면 직전 isOpen=true가 남아있어도 닫힌 상태로 시작한다", async () => {
    await render();
    await clickTrigger();
    expect(useSettingsDialogStore.getState().isOpen).toBe(true);

    // SPA 뒤로가기처럼 컴포넌트만 unmount/remount 된다(store 싱글턴은 그대로).
    await act(() => root!.unmount());
    root = null;
    // 이탈 정리가 없었던 최악의 경우까지 가정해 강제로 열림 상태로 되돌린다.
    useSettingsDialogStore.setState({ isOpen: true });

    await render();
    expect(useSettingsDialogStore.getState().isOpen).toBe(false);
    expect(dialog()).toBeNull();
  });

  it("T7: 알림 카테고리에서 입장·퇴장 알림 상태를 확인하고 토글한다", async () => {
    await render();
    await clickTrigger();

    const categoryButton = notificationCategoryButton();
    expect(categoryButton).not.toBeNull();
    if (!categoryButton) return;

    await act(async () => categoryButton.click());

    const toggle = presenceNotificationSwitch();
    expect(toggle).not.toBeNull();
    if (!toggle) return;

    expect(toggle.getAttribute("aria-checked")).toBe("true");
    expect(toggle.textContent).toContain("ON");

    await act(async () => toggle.click());

    expect(usePresenceNotificationStore.getState().isPresenceNotificationEnabled).toBe(false);
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    expect(toggle.textContent).toContain("OFF");
  });
});
