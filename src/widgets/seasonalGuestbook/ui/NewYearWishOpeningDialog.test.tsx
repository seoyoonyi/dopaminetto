// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { act } from "react";
import { type Root, createRoot } from "react-dom/client";

import { NewYearWishOpeningDialog } from "./NewYearWishOpeningDialog";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("NewYearWishOpeningDialog", () => {
  let container: HTMLDivElement | null = null;
  let root: Root | null = null;
  let play: ReturnType<typeof vi.spyOn>;
  let pause: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    pause = vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    if (root) act(() => root!.unmount());
    container?.remove();
    container = null;
    root = null;
    play.mockRestore();
    pause.mockRestore();
  });

  async function render(onFinish = vi.fn()) {
    await act(async () => {
      root!.render(<NewYearWishOpeningDialog onFinish={onFinish} />);
      await Promise.resolve();
    });
    return onFinish;
  }

  it("소리 포함 단회 재생을 시도하고 영상 종료 시 완료 처리한다", async () => {
    const onFinish = await render();
    const video = document.body.querySelector<HTMLVideoElement>("video")!;
    const dialog = document.body.querySelector<HTMLElement>('[role="dialog"]')!;
    expect(dialog.className).toContain("h-auto");
    expect(dialog.className).toContain("max-h-[calc(100dvh-2rem)]");
    expect(dialog.className).not.toContain("!");
    expect(video.getAttribute("muted")).toBeNull();
    expect(video.loop).toBe(false);
    expect(video.getAttribute("playsinline")).not.toBeNull();
    expect(play).toHaveBeenCalledTimes(1);

    await act(async () => {
      video.dispatchEvent(new Event("ended"));
      await Promise.resolve();
    });
    expect(onFinish).toHaveBeenCalledTimes(1);
  });

  it("건너뛰기를 누르면 완료 처리하고 후속 종료 이벤트는 무시한다", async () => {
    const onFinish = await render();
    const video = document.body.querySelector<HTMLVideoElement>("video")!;
    const skipButton = Array.from(document.body.querySelectorAll("button")).find((button) =>
      button.textContent?.includes("영상 건너뛰기"),
    )!;

    await act(async () => {
      skipButton.click();
      video.dispatchEvent(new Event("ended"));
    });

    expect(onFinish).toHaveBeenCalledTimes(1);
  });

  it("자동재생이 차단되면 사용자가 재생 버튼을 눌러 재시도할 수 있다", async () => {
    play.mockRejectedValueOnce(new DOMException("Blocked", "NotAllowedError"));
    await render();
    await act(async () => Promise.resolve());

    const retryButton = Array.from(document.body.querySelectorAll("button")).find(
      (button) => button.getAttribute("aria-label") === "새해 영상 재생",
    );
    expect(retryButton).toBeDefined();

    await act(async () => {
      retryButton!.click();
      await Promise.resolve();
    });
    expect(play).toHaveBeenCalledTimes(2);
  });
});
