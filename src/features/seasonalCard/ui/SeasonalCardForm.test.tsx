// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { act } from "react";
import { type Root, createRoot } from "react-dom/client";

import { CHRISTMAS_CARD_DESIGN } from "../model/christmasCardDesign";
import { NEW_YEAR_WISH_CARD_DESIGN } from "../model/newYearWishCardDesign";
import { SeasonalCardForm } from "./SeasonalCardForm";
import { seasonalCardButtonClassNames } from "./seasonalCardButtonStyles";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let container: HTMLDivElement | null = null;

afterEach(() => {
  if (root) act(() => root!.unmount());
  container?.remove();
  root = null;
  container = null;
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    value: vi.fn(() => ({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  });
});

beforeEach(() => {
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
});

Object.defineProperty(window, "matchMedia", {
  configurable: true,
  value: vi.fn(() => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })),
});

async function render(props: Partial<React.ComponentProps<typeof SeasonalCardForm>> = {}) {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => {
    root!.render(
      <SeasonalCardForm
        nickname="눈사람"
        presentation={CHRISTMAS_CARD_DESIGN}
        primaryButtonClassName={seasonalCardButtonClassNames.primary}
        secondaryButtonClassName={seasonalCardButtonClassNames.secondary}
        onBack={vi.fn()}
        onClose={vi.fn()}
        onComplete={vi.fn()}
        onViewList={vi.fn()}
        {...props}
      />,
    );
  });
}

const form = () => container!.querySelector<HTMLFormElement>("form")!;
const messageField = () => container!.querySelector<HTMLTextAreaElement>("#seasonal-card-message")!;
const submitButton = () => form().querySelector<HTMLButtonElement>('button[type="submit"]')!;
// 경고 높이를 잡는 숨은 문구가 있으므로 경고 표시 여부는 상태 영역 내용으로 확인한다.
const limitFeedback = () => form().querySelector('[role="status"]')?.textContent ?? "";
const limitGuide = () =>
  container!.querySelector<HTMLLabelElement>('label[for="seasonal-card-message"]')!;

async function setMessage(value: string, inputType = "") {
  await act(async () => {
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    setter.call(messageField(), value);
    messageField().dispatchEvent(new InputEvent("input", { bubbles: true, inputType }));
  });
}

async function typeText(text: string) {
  const field = messageField();
  const start = field.selectionStart;
  const end = field.selectionEnd;

  await act(async () => {
    field.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: text }));
    const beforeInput = new InputEvent("beforeinput", {
      bubbles: true,
      cancelable: true,
      data: text,
      inputType: "insertText",
    });
    field.dispatchEvent(beforeInput);
    if (beforeInput.defaultPrevented) return;

    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    setter.call(field, `${field.value.slice(0, start)}${text}${field.value.slice(end)}`);
    field.setSelectionRange(start + text.length, start + text.length);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function submit() {
  await act(async () => {
    form().dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });
}

async function compose(type: "compositionstart" | "compositionend", data = "") {
  await act(async () => {
    messageField().dispatchEvent(new CompositionEvent(type, { bubbles: true, data }));
  });
}

describe("SeasonalCardForm", () => {
  it("모션 감소 설정이 켜지면 영상을 빼고 설정 변경을 따라 다시 렌더링한다", async () => {
    let matches = true;
    let changeListener: ((event: MediaQueryListEvent) => void) | undefined;
    const mediaQuery = {
      get matches() {
        return matches;
      },
      addEventListener: (_type: string, listener: EventListenerOrEventListenerObject) => {
        changeListener = listener as (event: MediaQueryListEvent) => void;
      },
      removeEventListener: vi.fn(),
    } as unknown as MediaQueryList;
    vi.spyOn(window, "matchMedia").mockReturnValue(mediaQuery);

    await render();
    expect(container!.querySelector("video")).toBeNull();
    expect(container!.querySelector("video source")).toBeNull();
    expect(container!.querySelector("img")?.getAttribute("alt")).toBe("");

    matches = false;
    await act(async () => changeListener?.(new Event("change") as MediaQueryListEvent));
    expect(container!.querySelector("video source")?.getAttribute("src")).toBe(
      "/assets/media/christmas_card_A.mp4",
    );

    matches = true;
    await act(async () => changeListener?.(new Event("change") as MediaQueryListEvent));
    expect(container!.querySelector("video")).toBeNull();
  });

  it("신년 영상의 실제 재생 시간에 맞춰 연도와 인사 이미지를 순서대로 표시한다", async () => {
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    let currentTime = 0;
    await render({ presentation: NEW_YEAR_WISH_CARD_DESIGN });

    const face = container!.querySelector<HTMLElement>("[data-seasonal-greeting='true']")!;
    const video = container!.querySelector<HTMLVideoElement>("video")!;
    const year = face.querySelector<HTMLElement>("[data-card-greeting-year]")!;
    const greeting = face.querySelector<HTMLElement>("[data-card-greeting-message]")!;
    Object.defineProperty(video, "currentTime", { configurable: true, get: () => currentTime });

    expect(year.getAttribute("src")).toContain("new_year_2027.svg");
    expect(year.getAttribute("alt")).toBe("2027");
    expect(greeting.getAttribute("src")).toContain("new_year_greeting_text.svg");
    expect(greeting.getAttribute("alt")).toBe("새해 복 많이 받으세요");
    expect(video.loop).toBe(false);
    expect(video.muted).toBe(true);
    expect(video.playsInline).toBe(true);

    await act(async () => {
      video.dispatchEvent(new Event("canplay", { bubbles: true }));
      await Promise.resolve();
    });
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalled();

    currentTime = 1.5;
    await act(async () => video.dispatchEvent(new Event("timeupdate")));
    expect(year.dataset.revealed).toBe("true");
    expect(greeting.dataset.revealed).toBeUndefined();

    currentTime = 1.8;
    await act(async () => video.dispatchEvent(new Event("timeupdate")));
    expect(greeting.dataset.revealed).toBe("true");

    await act(async () => video.dispatchEvent(new Event("waiting")));
    expect(face.dataset.videoBuffering).toBe("true");
    await act(async () => video.dispatchEvent(new Event("playing")));
    expect(face.dataset.videoBuffering).toBe("false");
  });

  it("신년 영상 로드 또는 자동 재생에 실패하면 인사 이미지를 최종 상태로 표시한다", async () => {
    vi.spyOn(HTMLMediaElement.prototype, "play").mockRejectedValue(new Error("autoplay blocked"));
    await render({ presentation: NEW_YEAR_WISH_CARD_DESIGN });

    const face = container!.querySelector<HTMLElement>("[data-seasonal-greeting='true']")!;
    const video = container!.querySelector<HTMLVideoElement>("video")!;
    await act(async () => {
      video.dispatchEvent(new Event("canplay", { bubbles: true }));
      await Promise.resolve();
    });
    expect(face.dataset.greetingFallback).toBe("true");

    await act(async () => video.dispatchEvent(new Event("error")));
    expect(face.dataset.greetingFallback).toBe("true");
    expect(
      face.querySelectorAll("[data-card-greeting-year], [data-card-greeting-message]"),
    ).toHaveLength(2);
  });

  it("메시지가 비어 있을 때 안내 문구를 입력 시작 위치에 표시하고 입력하면 숨긴다", async () => {
    await render();

    expect(form().querySelector('label[for="seasonal-card-message"]')?.textContent).toBe(
      "최대 7줄까지 작성할 수 있어요.",
    );
    expect(container!.textContent).toContain("0 / 180자");

    const listButton = Array.from(form().querySelectorAll("button")).find((button) =>
      button.textContent?.includes("목록 보기"),
    );
    const cardButton = submitButton();
    for (const button of [listButton, cardButton]) {
      expect(button?.className).toContain("w-full");
      expect(button?.className).toContain("sm:w-32");
      // 선택 팝업 버튼처럼 아이콘과 글자를 버튼 가운데에 붙여 배치한다
      expect(button?.firstElementChild?.tagName.toLowerCase()).toBe("svg");
      expect(button?.querySelector("span")).toBeNull();
    }

    const placeholder = container!.querySelector<HTMLElement>("[data-card-message-placeholder]");
    expect(placeholder?.textContent).toBe("도파민또에 남기고 싶은 이야기를 담아보세요. 🎄");
    expect(placeholder?.className).toContain("items-start");
    expect(placeholder?.className).toContain("justify-center");
    expect(placeholder?.className).toContain("max-[501px]:!text-[0.8125rem]");
    expect(placeholder?.className.split(" ")).toContain(
      "[@media(min-width:501px)_and_(max-width:540px)]:!text-[0.84375rem]",
    );
    expect(placeholder?.className.split(" ")).toContain(
      "[@media(min-width:541px)_and_(max-width:711px)]:!text-[0.875rem]",
    );
    expect(placeholder?.className.split(" ")).toContain(
      "[@media(min-width:712px)_and_(max-width:920px)]:!text-[1rem]",
    );
    expect(messageField().className.split(" ")).toContain("max-[501px]:!text-[0.8125rem]");
    expect(messageField().className.split(" ")).toContain(
      "[@media(min-width:501px)_and_(max-width:540px)]:!text-[0.84375rem]",
    );
    expect(messageField().className.split(" ")).toContain(
      "[@media(min-width:541px)_and_(max-width:711px)]:!text-[0.875rem]",
    );
    expect(messageField().className.split(" ")).toContain(
      "[@media(min-width:712px)_and_(max-width:920px)]:!text-[1rem]",
    );

    await setMessage("메리 크리스마스!");
    expect(container!.querySelector("[data-card-message-placeholder]")).toBeNull();
  });

  it("입력한 메시지는 짧거나 길어도 같은 위쪽 여백에서 시작한다", async () => {
    await render();
    const field = messageField();

    await setMessage("짧은 메시지");
    expect(field.style.paddingTop).toBe("");

    await setMessage("긴 메시지".repeat(25));
    expect(field.style.paddingTop).toBe("");
  });

  it("7줄까지 허용하고 8번째 줄을 만드는 입력은 이전 값으로 복원한다", async () => {
    await render();
    const sevenLines = Array(7).fill("내용").join("\n");
    await setMessage(sevenLines);
    expect(messageField().value).toBe(sevenLines);

    await setMessage(`${sevenLines}\n내용`);
    expect(messageField().value).toBe(sevenLines);
    expect(limitFeedback()).toBe("좁은 화면에서도 읽을 수 있도록 최대 7줄로 제한해요.");
  });

  it("세 줄 문자열은 명시적 줄바꿈도 문자 수에 포함한다", async () => {
    await render();
    await setMessage("ㅎ\nㅎ\nㅎ");

    expect(container!.textContent).toContain("5 / 180자");
    expect(container!.textContent).not.toContain("현재 3 / 7줄");
  });

  it("7행을 채워도 초과 입력을 시도하기 전에는 경고 없이 기본 안내를 유지한다", async () => {
    await render();
    await setMessage(Array(7).fill("ㅎ").join("\n"));

    expect(container!.textContent).toContain("13 / 180자");
    expect(container!.textContent).not.toContain("현재 7 / 7줄");
    expect(limitFeedback()).toBe("");
    expect(limitGuide().className).not.toContain("invisible");
  });

  it("넓은 화면에서는 현재 줄 수를 표시하면서 좁은 화면 기준 제한은 유지한다", async () => {
    const candidate = "ㅎ".repeat(150);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(140);
    vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockImplementation(function (
      this: HTMLElement,
    ) {
      if (!(this instanceof HTMLTextAreaElement) || this.value !== candidate) return 140;
      return this.style.width.startsWith("calc(") ? 140 : 80;
    });

    await render();
    await setMessage(candidate);

    expect(messageField().value).toBe(candidate);
    expect(container!.textContent).toContain("150 / 180자");
    expect(container!.textContent).not.toContain("현재 4 / 7줄");
    expect(limitFeedback()).toBe("");
  });

  it("실제 줄바꿈을 포함한 180자는 허용하고 181자는 거절한다", async () => {
    await render();
    const original = `${"a".repeat(59)}\n${"b".repeat(59)}\n${"c".repeat(60)}`;
    await setMessage(original);
    messageField().setSelectionRange(original.length, original.length);

    await typeText("c");

    expect(messageField().value).toBe(original);
    expect(container!.textContent).toContain("180 / 180자");
  });

  it("붙여넣기에서 줄 전환을 추가 계산하지 않고 입력 문자열 길이만 센다", async () => {
    await render();
    const field = messageField();
    const pastedText = `${"a".repeat(59)}\n${"b".repeat(59)}\n${"c".repeat(59)}`;
    const pasteEvent = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(pasteEvent, "clipboardData", {
      value: { getData: () => pastedText },
    });

    await act(async () => field.dispatchEvent(pasteEvent));

    expect(field.value).toBe(pastedText);
    expect(container!.textContent).toContain("179 / 180자");
  });

  it.each(["직접 입력", "붙여넣기", "조합 확정"])(
    "자동 줄바꿈이 8행이 되는 후보(%s)는 7행 원문과 커서를 유지한다",
    async (method) => {
      // jsdom에 없는 브라우저 레이아웃 측정값만 모의한다.
      const original = `ㅎ\nㅎ\nㅎ\n${"ㅎ".repeat(108)}`;
      const candidate = `${original}ㅎ`;
      vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(140);
      vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockImplementation(function (
        this: HTMLElement,
      ) {
        return this instanceof HTMLTextAreaElement && this.value === candidate ? 160 : 140;
      });

      await render();
      await setMessage(original);
      const field = messageField();
      field.setSelectionRange(original.length, original.length);
      if (method === "직접 입력") {
        await typeText("ㅎ");
      } else if (method === "붙여넣기") {
        const pasteEvent = new Event("paste", { bubbles: true, cancelable: true });
        Object.defineProperty(pasteEvent, "clipboardData", { value: { getData: () => "ㅎ" } });
        await act(async () => field.dispatchEvent(pasteEvent));
      } else {
        await compose("compositionstart");
        await setMessage(candidate);
        await compose("compositionend", "ㅎ");
        await setMessage(candidate);
      }

      expect(field.value).toBe(original);
      expect(field.selectionStart).toBe(original.length);
      expect(field.selectionEnd).toBe(original.length);
      expect(container!.textContent).toContain("114 / 180자");
      expect(container!.textContent).not.toContain("/ 7줄");
      expect(limitFeedback()).toBe("좁은 화면에서도 읽을 수 있도록 최대 7줄로 제한해요.");
    },
  );

  it("8줄 붙여넣기는 7줄까지만 반영하고 잘린 사실을 안내한다", async () => {
    await render();
    const pasteEvent = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(pasteEvent, "clipboardData", {
      value: { getData: () => Array(8).fill("가가가").join("\n") },
    });
    await act(async () => messageField().dispatchEvent(pasteEvent));

    expect(messageField().value).toBe(Array(7).fill("가가가").join("\n"));
    expect(container!.textContent).toContain("일부 내용만 붙여넣었어요.");
    expect(container!.textContent).toContain("27 / 180자");
  });

  it("180자를 초과한 붙여넣기는 허용 범위까지만 반영하고 안내한다", async () => {
    await render();
    const pasteEvent = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(pasteEvent, "clipboardData", {
      value: { getData: () => "1".repeat(200) },
    });
    await act(async () => messageField().dispatchEvent(pasteEvent));

    expect(messageField().value).toBe("1".repeat(180));
    expect(container!.textContent).toContain("180 / 180자");
    expect(container!.textContent).toContain("제한에 맞춰 일부 내용만 붙여넣었어요.");
  });

  it("520px에서 sm 기준이 적용되면 최소 폭 측정에도 같은 입력 패딩을 사용한다", async () => {
    const candidate = `가\n나\n다\n라\n마\n바\n${"W".repeat(35)}`;
    // 1024px짜리 jsdom에서 기본 글꼴 12px로 계산한 520px의 반응형 조건이다.
    vi.spyOn(window, "matchMedia").mockImplementation(
      (media) =>
        ({
          matches: media.startsWith("(min-width: 78.76"),
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
        }) as unknown as MediaQueryList,
    );
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(140);
    vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockImplementation(function (
      this: HTMLElement,
    ) {
      return this instanceof HTMLTextAreaElement &&
        this.value === candidate &&
        this.style.paddingInline === "0.375rem"
        ? 160
        : 140;
    });
    await render();
    await setMessage("이전 문장");
    await setMessage(candidate);
    expect(messageField().value).toBe("이전 문장");
  });

  it("좁아진 폭에서 기존 초안이 넘치면 저장하지 않고 한 글자씩 줄일 수 있다", async () => {
    let narrowed = false;
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const original = "W".repeat(160);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(140);
    vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockImplementation(function (
      this: HTMLElement,
    ) {
      return narrowed && this instanceof HTMLTextAreaElement && this.value.length >= 159
        ? 160
        : 140;
    });
    await render({ onSubmit });
    await setMessage(original);
    narrowed = true;
    await submit();
    expect(onSubmit).not.toHaveBeenCalled();
    expect(messageField().value).toBe(original);

    await setMessage(original.slice(0, -1), "deleteContentBackward");
    expect(messageField().value).toHaveLength(159);
    await setMessage(original.slice(0, -2), "deleteContentBackward");
    expect(messageField().value).toHaveLength(158);
    await submit();
    expect(onSubmit).toHaveBeenCalledExactlyOnceWith("눈사람", original.slice(0, -2));
  });

  it("179자에서 조합 중 181자가 되어도 자르지 않고 완료된 180자만 제출한다", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    await render({ onSubmit });
    const prefix = "메리 크리스마스! ".repeat(18).slice(0, 179);
    expect(prefix).toHaveLength(179);
    await setMessage(prefix);
    await compose("compositionstart");
    await setMessage(`${prefix}ㅎㅏ`);
    expect(messageField().value).toHaveLength(181);
    expect(container!.textContent).toContain("181 / 180");
    expect(submitButton().disabled).toBe(true);
    await submit();
    expect(onSubmit).not.toHaveBeenCalled();

    await setMessage(`${prefix}하`);
    await compose("compositionend", "하");
    await setMessage(`${prefix}하`);
    expect(messageField().value).toBe(`${prefix}하`);
    expect(container!.textContent).toContain("180 / 180");
    expect(submitButton().disabled).toBe(false);
    await submit();
    expect(onSubmit).toHaveBeenCalledExactlyOnceWith("눈사람", `${prefix}하`.trim());
  });

  it("한글 조합 중에도 입력창에 보이는 글자 수를 카운터에 반영한다", async () => {
    await render({ onSubmit: vi.fn() });
    const prefix = "가".repeat(179);
    await setMessage(prefix);
    await compose("compositionstart");
    await setMessage(`${prefix}ㄱ`);

    expect(messageField().value).toBe(`${prefix}ㄱ`);
    expect(container!.textContent).toContain("180 / 180");
    // 조합 중이어도 보이는 입력값이 유효하면 버튼을 활성화한다.
    expect(submitButton().disabled).toBe(false);

    await setMessage(`${prefix}가`);
    await compose("compositionend", "가");
    expect(container!.textContent).toContain("180 / 180");
    expect(submitButton().disabled).toBe(false);
  });

  it("180자의 중간에서 181자가 되는 조합을 거절하고 뒤 원문과 선택 위치를 보존한다", async () => {
    await render();
    const original = `${"가".repeat(179)}끝`;
    await setMessage(original);
    messageField().setSelectionRange(179, 179);
    await compose("compositionstart");
    await setMessage(`${"가".repeat(179)}한끝`);
    expect(messageField().value).toHaveLength(181);
    await compose("compositionend", "한");
    expect(messageField().value).toBe(original);
    expect(messageField().selectionStart).toBe(179);
    expect(container!.textContent).toContain("180 / 180");
    expect(limitFeedback()).toBe("최대 180자까지 작성할 수 있어요.");
    await setMessage(`${"가".repeat(179)}한끝`);
    expect(messageField().value).toBe(original);
    expect(messageField().selectionStart).toBe(179);
  });

  it("180자에서 선택한 한 글자를 한글 조합으로 교체할 수 있다", async () => {
    await render();
    await setMessage(`${"가".repeat(179)}끝`);
    messageField().setSelectionRange(179, 180);
    await compose("compositionstart");
    await setMessage(`${"가".repeat(179)}한`);
    await compose("compositionend", "한");
    expect(messageField().value).toBe(`${"가".repeat(179)}한`);
    expect(container!.textContent).toContain("180 / 180");
  });

  it("조합 종료 시 8번째 수동 줄은 거절하고 이전 메시지를 유지한다", async () => {
    await render();
    const original = Array(7).fill("가".repeat(20)).join("\n");
    await setMessage(original);
    await compose("compositionstart");
    await setMessage(`${original}\n한`);
    await compose("compositionend", "한");
    expect(messageField().value).toBe(original);
  });

  it.each(["가", "i"])("일반 %s 입력도 180자는 허용하고 181자는 남기지 않는다", async (letter) => {
    await render();
    await setMessage(letter.repeat(180));
    expect(messageField().value).toHaveLength(180);
    await setMessage(letter.repeat(181));
    expect(messageField().value).toBe(letter.repeat(180));
  });

  it("180자에서 중간 입력을 거절해 기존 끝 글자와 커서 위치를 보존한다", async () => {
    await render();
    const original = `${"가".repeat(179)}끝`;
    await setMessage(original);
    messageField().setSelectionRange(90, 90);

    await typeText("나");

    expect(messageField().value).toBe(original);
    expect(messageField().selectionStart).toBe(90);
    expect(messageField().selectionEnd).toBe(90);
  });

  it("710px 이하 글꼴을 적용하면서 한글 180자 입력을 허용한다", async () => {
    await render();
    await setMessage("가".repeat(180));
    expect(messageField().value).toBe("가".repeat(180));
    expect(container!.textContent).toContain("180 / 180");
  });

  it("7행에 들어가는 조합 완료값은 180자까지 반영한다", async () => {
    await render();
    const prefix = "가".repeat(179);
    await setMessage(prefix);
    await compose("compositionstart");
    await setMessage(`${prefix}한`);
    expect(messageField().value).toHaveLength(180);
    await compose("compositionend", "한");
    expect(messageField().value).toBe(`${prefix}한`);
    expect(container!.textContent).toContain("180 / 180");
  });

  it("179자에서 조합 시작과 같은 이벤트 묶음의 submit도 이전 값으로 저장하지 않는다", async () => {
    const onSubmit = vi.fn();
    await render({ onSubmit });
    await setMessage("i".repeat(179));
    await act(async () => {
      messageField().dispatchEvent(new CompositionEvent("compositionstart", { bubbles: true }));
      form().dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("179자에서 조합 중 붙여넣기는 확정값을 덮어쓰지 않고 blur로 180자 조합을 확정한다", async () => {
    await render({ onSubmit: vi.fn() });
    const prefix = "가".repeat(179);
    await setMessage(prefix);
    await act(async () => messageField().focus());
    await compose("compositionstart");
    await setMessage(`${prefix}한`);
    const paste = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(paste, "clipboardData", { value: { getData: () => "붙여넣기" } });
    await act(async () => messageField().dispatchEvent(paste));
    expect(paste.defaultPrevented).toBe(true);
    expect(messageField().value).toBe(`${prefix}한`);
    expect(container!.textContent).toContain("180 / 180");
    await act(async () => messageField().blur());
    await compose("compositionend", "한");
    expect(container!.textContent).toContain("180 / 180");
    expect(submitButton().disabled).toBe(false);
  });

  it("180자 조합 취소 뒤 삭제하고 새 조합을 시작할 수 있다", async () => {
    await render({ onSubmit: vi.fn() });
    const original = "가".repeat(180);
    await setMessage(original);
    await compose("compositionstart");
    await setMessage(`${original}ㅎ`);
    await setMessage(original);
    await compose("compositionend");
    await setMessage(original.slice(0, -1));
    await compose("compositionstart");
    await setMessage(`${original.slice(0, -1)}한`);
    await compose("compositionend", "한");
    expect(messageField().value).toBe(`${original.slice(0, -1)}한`);
    expect(submitButton().disabled).toBe(false);
  });

  it("여러 수동 줄바꿈이 있어도 붙여넣은 내용을 보존한다", async () => {
    await render();
    const prefix = `${Array(5).fill("1").join("\n")}\n`;
    await setMessage(prefix);
    const pasteEvent = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(pasteEvent, "clipboardData", {
      value: { getData: () => "1".repeat(20) },
    });
    await act(async () => messageField().dispatchEvent(pasteEvent));

    expect(messageField().value).toBe(`${prefix}${"1".repeat(20)}`);
    expect(document.querySelector('textarea[aria-hidden="true"]')).toBeNull();
  });

  it("붙여넣은 수동 줄바꿈을 부모 높이와 무관하게 보존한다", async () => {
    await render();
    const field = messageField();
    const pasteEvent = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(pasteEvent, "clipboardData", {
      value: { getData: () => "첫째\n둘째\n셋째\n넷째\n다섯째" },
    });

    await act(async () => field.dispatchEvent(pasteEvent));

    expect(field.value).toBe("첫째\n둘째\n셋째\n넷째\n다섯째");
    expect(container!.textContent).toContain("15 / 180자");
  });

  it("붙여넣은 한 줄 텍스트는 부모 높이와 무관하게 180자까지 반영한다", async () => {
    await render();
    const field = messageField();
    const pasteEvent = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(pasteEvent, "clipboardData", {
      value: { getData: () => "1".repeat(50) },
    });

    await act(async () => field.dispatchEvent(pasteEvent));

    expect(field.value).toBe("1".repeat(50));
    expect(container!.textContent).toContain("50 / 180");
  });

  it("수동 줄바꿈 뒤 붙여넣어도 앞 내용을 유지한다", async () => {
    await render();
    const field = messageField();
    await setMessage("1\n1\n");
    const pasteEvent = new Event("paste", { bubbles: true, cancelable: true });
    Object.defineProperty(pasteEvent, "clipboardData", {
      value: { getData: () => "123456789012345678901234567890" },
    });

    await act(async () => field.dispatchEvent(pasteEvent));

    expect(field.value).toBe("1\n1\n123456789012345678901234567890");
  });

  it("로그인 닉네임을 수정 가능한 기본값으로 표시하고 글자 수와 한 개의 카드 템플릿을 제공한다", async () => {
    await render();

    expect(container!.querySelector<HTMLInputElement>("#seasonal-card-nickname")?.value).toBe(
      "눈사람",
    );
    expect(container!.querySelector<HTMLInputElement>("#seasonal-card-nickname")?.readOnly).toBe(
      false,
    );
    expect(container!.querySelector('label[for="seasonal-card-nickname"]')?.textContent).toBe(
      "From.",
    );
    expect(messageField().maxLength).toBe(-1);
    expect(container!.textContent).toContain("0 / 180");
    expect(container!.querySelector('label[for="seasonal-card-message"]')?.textContent).toBe(
      "최대 7줄까지 작성할 수 있어요.",
    );
    expect(limitGuide().closest(".justify-between")?.className).toContain("justify-between");
    expect(limitGuide().closest(".justify-between")?.className).toContain(
      "text-[var(--seasonal-card-text)]",
    );
    expect(container!.querySelectorAll('[data-card-template="true"]')).toHaveLength(1);
    expect(container!.querySelector('[data-card-template="true"]')?.className).toContain(
      "aspect-video",
    );
    expect(container!.querySelector('[data-card-template="true"]')?.className).toContain("w-full");
    expect(container!.querySelector('[data-card-template="true"]')?.className).not.toContain(
      "max-w-5xl",
    );
    expect(container!.querySelector('[data-card-template="true"]')?.className).toContain(
      "max-w-none",
    );
    expect(container!.querySelector('[data-card-template="true"]')?.className).not.toContain(
      "h-full",
    );
    expect(messageField().className).toContain("text-xl");
    expect(messageField().className.split(" ")).toContain("text-center");
    expect(messageField().className).not.toContain("min-[641px]:text-left");
    expect(messageField().className).toContain("text-sm");
    expect(messageField().className.split(" ")).not.toContain("text-xs");
    expect(messageField().className).toContain("sm:text-base");
    expect(messageField().className).toContain("md:text-lg");
    expect(messageField().className).toContain("lg:text-xl");
    expect(messageField().className).not.toContain("lg:text-2xl");
    expect(messageField().className).toContain("max-[920px]:text-sm");
    expect(messageField().className).toContain("max-[501px]:!text-[0.8125rem]");
    expect(messageField().className).toContain(
      "[@media(min-width:501px)_and_(max-width:540px)]:!text-[0.84375rem]",
    );
    expect(messageField().className).toContain("max-[920px]:leading-5");
    expect(messageField().className).toContain("leading-5");
    expect(messageField().className).toContain("sm:leading-6");
    expect(messageField().className).toContain("md:leading-7");
    expect(messageField().className).toContain("lg:leading-8");
    expect(messageField().className).toContain("overflow-hidden");
    expect(messageField().className).not.toContain("overflow-y-auto");
    expect(messageField().className).toContain("field-sizing-fixed");
    expect(messageField().className.split(" ")).toContain("h-full");
    expect(messageField().className).toContain("max-h-[calc(var(--card-message-lines)*1lh)]");
    expect(messageField().className).not.toContain("min-[921px]:h-full");
    expect(messageField().className).not.toContain("size-full");
    expect(messageField().parentElement?.className).toContain("seasonal-card-message-focus");
    expect(messageField().parentElement?.className).toContain("seasonal-card-lines");
    expect(container!.querySelector("[data-card-message-placeholder]")?.className).toContain(
      "text-center",
    );
    expect(messageField().parentElement?.className).toContain("top-[24%]");
    expect(messageField().parentElement?.className).toContain("max-[920px]:top-[32%]");
    expect(messageField().parentElement?.className).toContain(
      "[@media(max-width:920px)]:top-[calc(32%_-_0.5lh)]",
    );
    expect(messageField().parentElement?.className).toContain("items-start");
    expect(messageField().parentElement?.className).toContain(
      "-translate-y-[clamp(8px,1.5vw,20px)]",
    );
    expect(messageField().parentElement?.className).toContain(
      "h-[calc(var(--card-message-lines)*1lh_+_18px)]",
    );
    expect(messageField().parentElement?.className).toContain(
      "[@media(min-width:500px)_and_(max-width:540px)]:h-[calc(var(--card-message-lines)*1lh_+_22px)]",
    );
    expect(messageField().parentElement?.className).toContain(
      "sm:h-[calc(var(--card-message-lines)*1lh_+_42px)]",
    );
    expect(messageField().parentElement?.className).toContain(
      "lg:h-[calc(var(--card-message-lines)*1lh_+_50px)]",
    );
    expect(messageField().parentElement?.getAttribute("style")).toContain(
      "--card-message-lines: 7",
    );
    expect(messageField().parentElement?.className).toContain("min-[921px]:top-[28%]");
    expect(messageField().parentElement?.className).not.toContain("bottom-[0.5lh]");
    expect(messageField().parentElement?.className).toContain("p-0");
    expect(messageField().parentElement?.className).toContain("sm:p-3");
    expect(messageField().parentElement?.className).toContain("lg:p-4");
    expect(container!.querySelector("video")?.loop).toBe(true);
    expect(container!.querySelector("video")?.muted).toBe(true);
    expect(container!.querySelector("video")?.playsInline).toBe(true);
    expect(container!.querySelector("video")?.getAttribute("autoplay")).not.toBeNull();
    expect(container!.querySelector("video source")?.getAttribute("src")).toBe(
      "/assets/media/christmas_card_A.mp4",
    );
    expect(container!.querySelector("video")?.className).toContain("min-w-[320px]");
    expect(container!.querySelector("video")?.className).toContain("min-h-[180px]");
    expect(container!.querySelector("img")?.getAttribute("alt")).toBe("");
  });

  it("닉네임을 수정해 메시지와 함께 앞뒤 공백을 정리해 제출한다", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    await render({ onSubmit });

    const nicknameField = container!.querySelector<HTMLInputElement>("#seasonal-card-nickname")!;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
      setter.call(nicknameField, "  별빛  ");
      nicknameField.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await setMessage("  메리 크리스마스!  ");
    await submit();

    expect(onSubmit).toHaveBeenCalledWith("별빛", "메리 크리스마스!");
  });

  it("닉네임이 비었거나 12자를 초과하면 제출할 수 없다", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    await render({ onSubmit });

    const nicknameField = container!.querySelector<HTMLInputElement>("#seasonal-card-nickname")!;
    const setNickname = async (value: string) => {
      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
        setter.call(nicknameField, value);
        nicknameField.dispatchEvent(new Event("input", { bubbles: true }));
      });
    };

    await setNickname("   ");
    expect(submitButton().disabled).toBe(true);
    await setNickname("가".repeat(13));
    expect(submitButton().disabled).toBe(true);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("한글 조합으로 닉네임이 12자를 넘어도 카운터는 12자까지만 표시하고 조합이 끝나면 12자로 자른다", async () => {
    await render({ nickname: "가".repeat(11) });

    const nicknameField = container!.querySelector<HTMLInputElement>("#seasonal-card-nickname")!;
    await act(async () => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
      setter.call(nicknameField, "가".repeat(13));
      nicknameField.dispatchEvent(new Event("input", { bubbles: true }));
    });
    expect(container!.textContent).toContain("12 / 12자");
    expect(container!.textContent).not.toContain("13 / 12자");

    await act(async () => {
      nicknameField.dispatchEvent(
        new CompositionEvent("compositionend", { bubbles: true, data: "가" }),
      );
    });
    expect(nicknameField.value).toBe("가".repeat(12));
  });

  it("작성 콜백이 없으면 메시지를 입력해도 실제 저장처럼 제출할 수 없다", async () => {
    const onSubmit = vi.fn();
    await render({ onSubmit: undefined });
    await setMessage("메리 크리스마스!");

    expect(submitButton().disabled).toBe(true);
    expect(container!.textContent).toContain("카드 저장 기능은 준비 중이에요.");

    await submit();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("닉네임이 준비되지 않으면 제출을 차단하고 안내한다", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    await render({ nickname: "", onSubmit });
    await setMessage("메리 크리스마스!");

    expect(submitButton().disabled).toBe(true);
    expect(container!.textContent).toContain("닉네임을 입력해 주세요.");
    await submit();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("공백 메시지는 제출하지 않고 유효한 문장은 앞뒤 공백을 정리해 제출한다", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    await render({ onSubmit });

    await setMessage("   \n ");
    expect(submitButton().disabled).toBe(true);
    await submit();
    expect(onSubmit).not.toHaveBeenCalled();

    await setMessage("  따뜻한 연말 보내세요!  ");
    expect(container!.textContent).toContain(`${"  따뜻한 연말 보내세요!  ".length} / 180`);
    await submit();

    expect(onSubmit).toHaveBeenCalledWith("눈사람", "따뜻한 연말 보내세요!");
    expect(container!.querySelector('[role="status"]')?.textContent).toContain("카드를 남겼어요");
    expect(container!.textContent).not.toContain("따뜻한 연말 보내세요!");
    expect(container!.querySelector("article")).toBeNull();
    expect(container!.textContent).toContain("목록 보기");
    expect(container!.textContent).toContain("닫기");
    const actionButtons = Array.from(container!.querySelectorAll("button"));
    const listButton = actionButtons.find((button) => button.textContent?.includes("목록 보기"));
    const closeButton = actionButtons.find((button) => button.textContent?.includes("닫기"));
    expect(listButton?.className).toContain("w-32");
    expect(closeButton?.className).toContain("w-32");
    expect(listButton?.className).toContain("h-12");
    expect(closeButton?.className).toContain("h-12");
    expect(listButton?.querySelector("svg")?.getAttribute("class")).not.toContain(
      "absolute left-3",
    );
    expect(closeButton?.className).not.toContain("pl-10");
    expect(closeButton?.querySelector("svg")).toBeNull();
  });

  it("저장 실패 시 작성 내용을 유지하고 재시도 안내를 표시한다", async () => {
    const onSubmit = vi.fn().mockRejectedValueOnce(new Error("offline"));
    await render({ onSubmit });
    await setMessage("다시 만나요!");

    await submit();

    expect(container!.querySelector('[role="alert"]')?.textContent).toContain(
      "카드를 저장하지 못했어요. 다시 시도해 주세요.",
    );
    expect(messageField().value).toBe("다시 만나요!");
    expect(submitButton().disabled).toBe(false);
  });

  it.each([
    ["CARD_RATE_LIMIT", "잠시 후 다시 써 주세요."],
    ["CARD_EVENT_LIMIT", "이 이벤트에서 작성할 수 있는 카드 수를 모두 사용했어요."],
    ["CARD_GLOBAL_LIMIT", "카드 작성이 마감되었어요."],
    ["CARD_EVENT_CLOSED", "이 이벤트의 카드 작성이 마감되었어요."],
  ])("등록 제한(%s) 시 제한 안내를 표시하고 작성 내용을 유지한다", async (code, expected) => {
    // PostgREST가 트리거 예외를 돌려주는 형태 그대로 전달한다.
    const onSubmit = vi.fn().mockRejectedValueOnce({ code: "P0001", message: code });
    await render({ onSubmit });
    await setMessage("다시 만나요!");

    await submit();

    const alert = container!.querySelector('[role="alert"]')?.textContent;
    expect(alert).toContain(expected);
    expect(alert).not.toContain("다시 시도해 주세요.");
    expect(messageField().value).toBe("다시 만나요!");
    expect(submitButton().disabled).toBe(false);
  });

  it.each([
    { code: "P0001", message: "CARD_LIMIT_UNSUPPORTED_ISOLATION" },
    { code: "P0001", message: "CARD_LIMIT_NO_USER" },
    { code: "P0001", message: "toString" },
    { code: "42501", message: "new row violates row-level security policy" },
    null,
  ])("제한 코드가 아닌 오류(%o)는 기존 재시도 안내를 표시한다", async (rejection) => {
    const onSubmit = vi.fn().mockRejectedValueOnce(rejection);
    await render({ onSubmit });
    await setMessage("다시 만나요!");

    await submit();

    expect(container!.querySelector('[role="alert"]')?.textContent).toContain(
      "카드를 저장하지 못했어요. 다시 시도해 주세요.",
    );
  });

  it("저장이 진행되는 동안 중복 제출을 막고 완료 후 다시 작성할 수 있다", async () => {
    let resolveSubmit!: () => void;
    const pending = new Promise<void>((resolve) => {
      resolveSubmit = resolve;
    });
    const onSubmit = vi.fn(() => pending);
    const onViewList = vi.fn();
    await render({ onSubmit, onViewList });
    await setMessage("행복한 겨울 보내요!");

    await act(async () => {
      form().dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      form().dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });

    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(submitButton().disabled).toBe(true);
    expect(submitButton().textContent).toContain("보내는 중");

    await act(async () => resolveSubmit());
    expect(container!.querySelector('[role="status"]')?.textContent).toContain("카드를 남겼어요");

    const listButton = Array.from(container!.querySelectorAll("button")).find((button) =>
      button.textContent?.includes("목록 보기"),
    );
    await act(async () => listButton?.click());
    expect(onViewList).toHaveBeenCalledOnce();
    expect(container!.querySelector('[role="status"]')?.textContent).toContain("카드를 남겼어요");
    const onClose = vi.fn();
    await render({ onSubmit: vi.fn().mockResolvedValue(undefined), onClose });
    await setMessage("행복한 겨울 보내요!");
    await submit();
    const closeButton = Array.from(container!.querySelectorAll("button")).find((button) =>
      button.textContent?.includes("닫기"),
    );
    await act(async () => closeButton?.click());
    expect(onClose).toHaveBeenCalledOnce();
  });

  describe("한글 조합 중 저장", () => {
    it("조합 중인 마지막 글자까지 유효하면 포커스를 해제하지 않아도 한 번에 저장한다", async () => {
      // 저장 중 상태를 유지해 뒤따르는 조합 이벤트와 중복 제출을 확인한다.
      const onSubmit = vi.fn(() => new Promise<void>(() => {}));
      await render({ onSubmit });
      await setMessage("메리 크리스마");
      await act(async () => messageField().focus());
      await compose("compositionstart");
      await setMessage("메리 크리스마스");
      expect(submitButton().disabled).toBe(false);

      // 버튼 클릭보다 blur가 늦는 브라우저처럼 조합이 끝나지 않은 채 제출한다.
      await submit();
      await submit();
      // 브라우저가 blur 뒤에 보내는 compositionend와 input이 글자를 중복시키지 않아야 한다.
      await compose("compositionend", "스");
      await setMessage("메리 크리스마스");

      expect(messageField().value).toBe("메리 크리스마스");
      expect(onSubmit).toHaveBeenCalledExactlyOnceWith("눈사람", "메리 크리스마스");
    });

    it("버튼을 누르며 먼저 blur된 경우에도 마지막 글자를 포함해 한 번만 저장한다", async () => {
      const onSubmit = vi.fn().mockResolvedValue(undefined);
      await render({ onSubmit });
      await act(async () => messageField().focus());
      await compose("compositionstart");
      await setMessage("안녕");
      await act(async () => messageField().blur());
      await compose("compositionend", "녕");
      expect(messageField().value).toBe("안녕");
      await submit();

      expect(onSubmit).toHaveBeenCalledExactlyOnceWith("눈사람", "안녕");
    });

    it("조합 중 보이는 값이 제한을 넘으면 버튼을 비활성화하고 저장하지 않는다", async () => {
      const onSubmit = vi.fn().mockResolvedValue(undefined);
      await render({ onSubmit });
      await setMessage("가".repeat(180));
      await act(async () => messageField().focus());
      await compose("compositionstart");
      await setMessage(`${"가".repeat(180)}ㅎ`);
      expect(submitButton().disabled).toBe(true);

      await submit();
      expect(onSubmit).not.toHaveBeenCalled();
    });

    it("닉네임 한글 조합을 확정하는 Enter는 제출로 이어지지 않는다", async () => {
      await render({ onSubmit: vi.fn() });
      const nicknameField = container!.querySelector<HTMLInputElement>("#seasonal-card-nickname")!;
      const composingEnter = new KeyboardEvent("keydown", {
        bubbles: true,
        cancelable: true,
        isComposing: true,
        key: "Enter",
      });
      const plainEnter = new KeyboardEvent("keydown", {
        bubbles: true,
        cancelable: true,
        key: "Enter",
      });
      await act(async () => {
        nicknameField.dispatchEvent(composingEnter);
        nicknameField.dispatchEvent(plainEnter);
      });

      expect(composingEnter.defaultPrevented).toBe(true);
      expect(plainEnter.defaultPrevented).toBe(false);
    });
  });

  describe("입력 제한 경고", () => {
    const sevenLines = Array(7).fill("내용").join("\n");
    const attemptEighthLine = () => setMessage(`${sevenLines}\n내용`);

    const linesWarning = "좁은 화면에서도 읽을 수 있도록 최대 7줄로 제한해요.";
    const charactersWarning = "최대 180자까지 작성할 수 있어요.";

    it("초과 상태가 이어지면 시간이 지나도 경고를 유지하고 제한도 유지한다", async () => {
      vi.useFakeTimers();
      await render();
      await setMessage(sevenLines);
      await attemptEighthLine();
      expect(limitFeedback()).toBe(linesWarning);
      expect(limitGuide().className).toContain("invisible");

      await act(async () => vi.advanceTimersByTime(10_000));
      expect(limitFeedback()).toBe(linesWarning);

      await attemptEighthLine();
      expect(messageField().value).toBe(sevenLines);
      expect(limitFeedback()).toBe(linesWarning);
    });

    it("유효한 내용으로 수정하면 경고를 즉시 지운다", async () => {
      await render();
      await setMessage(sevenLines);
      await attemptEighthLine();
      expect(limitFeedback()).not.toBe("");

      await setMessage(Array(6).fill("내용").join("\n"));
      expect(limitFeedback()).toBe("");
      expect(limitGuide().className).not.toContain("invisible");
    });

    it("한글 조합 중 180자를 넘으면 조합이 끝나기 전에 경고를 표시하고 버튼을 비활성화한다", async () => {
      await render({ onSubmit: vi.fn() });
      await setMessage("가".repeat(180));
      await compose("compositionstart");
      expect(limitFeedback()).toBe("");

      await setMessage(`${"가".repeat(180)}ㅎ`);
      expect(limitFeedback()).toBe(charactersWarning);
      expect(submitButton().disabled).toBe(true);
    });

    it("한글 조합 중 8번째 줄이 생기면 조합이 끝나기 전에 줄 수 경고를 표시한다", async () => {
      await render({ onSubmit: vi.fn() });
      await setMessage(sevenLines);
      await compose("compositionstart");
      await setMessage(`${sevenLines}\nㅎ`);

      expect(limitFeedback()).toBe(linesWarning);
      expect(submitButton().disabled).toBe(true);
    });

    it("조합 초과 입력이 차단돼도 경고를 유지하고, 반복 시도와 시간 경과에도 사라지지 않다가 삭제하면 지운다", async () => {
      vi.useFakeTimers();
      await render({ onSubmit: vi.fn() });
      const original = "가".repeat(180);
      await setMessage(original);

      for (const syllable of ["한", "글"]) {
        await compose("compositionstart");
        await setMessage(`${original}${syllable}`);
        expect(limitFeedback()).toBe(charactersWarning);
        await compose("compositionend", syllable);
        expect(messageField().value).toBe(original);
        expect(limitFeedback()).toBe(charactersWarning);
        // 조합 종료 뒤 브라우저가 거절된 후보를 다시 보내도 경고를 유지한다.
        await setMessage(`${original}${syllable}`);
        expect(messageField().value).toBe(original);
        expect(limitFeedback()).toBe(charactersWarning);
      }
      // 차단 뒤 남은 180자는 유효하므로 저장할 수 있다.
      expect(submitButton().disabled).toBe(false);

      await act(async () => vi.advanceTimersByTime(10_000));
      expect(limitFeedback()).toBe(charactersWarning);

      await setMessage(original.slice(0, -1), "deleteContentBackward");
      expect(limitFeedback()).toBe("");
      expect(limitGuide().className).not.toContain("invisible");
      expect(submitButton().disabled).toBe(false);
    });

    it("조합 중 초과했다가 조합 글자를 지워 정상 범위로 돌아오면 경고를 지우고 버튼을 활성화한다", async () => {
      await render({ onSubmit: vi.fn() });
      const original = "가".repeat(180);
      await setMessage(original);
      await compose("compositionstart");
      await setMessage(`${original}ㅎ`);
      expect(limitFeedback()).toBe(charactersWarning);

      await setMessage(original);
      expect(limitFeedback()).toBe("");
      expect(submitButton().disabled).toBe(false);
    });
  });
});

describe("SeasonalCardForm 작성 제한 상태", () => {
  // 남은 시간은 performance.now() 기준이므로 타이머와 함께 단조 시계도 가짜로 둔다.
  const useFakeClock = () =>
    vi.useFakeTimers({
      toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "performance", "Date"],
    });
  const ready = (
    reason: "CARD_GLOBAL_LIMIT" | "CARD_EVENT_LIMIT" | "CARD_RATE_LIMIT" | null,
    waitMs = 0,
  ) => ({ status: "ready" as const, reason, availableAt: performance.now() + waitMs });
  // 등록 버튼의 aria-describedby로 연결된 안내 문구를 읽는다.
  const limitNotice = () => {
    const id = submitButton().getAttribute("aria-describedby");
    return id ? (document.getElementById(id)?.textContent ?? "") : "";
  };
  const alertText = () => container!.querySelector('[role="alert"]')?.textContent ?? "";
  // 남은 시간은 렌더 직후 첫 타이머에서 잰다.
  const measure = () => act(async () => vi.advanceTimersByTime(0));
  async function rerender(props: Partial<React.ComponentProps<typeof SeasonalCardForm>>) {
    await act(async () => {
      root!.render(
        <SeasonalCardForm
          nickname="눈사람"
          presentation={CHRISTMAS_CARD_DESIGN}
          primaryButtonClassName={seasonalCardButtonClassNames.primary}
          secondaryButtonClassName={seasonalCardButtonClassNames.secondary}
          onBack={vi.fn()}
          onClose={vi.fn()}
          onComplete={vi.fn()}
          onViewList={vi.fn()}
          {...props}
        />,
      );
    });
  }

  it("작성 간격 제한이면 남은 시간을 1초 단위로 줄이고 0초가 되면 등록 버튼을 자동으로 켠다", async () => {
    useFakeClock();
    await render({ onSubmit: vi.fn(), limitStatus: ready("CARD_RATE_LIMIT", 2500) });
    await setMessage("메리 크리스마스");
    // 재기 전에도 등록 버튼은 막혀 있다.
    expect(submitButton().disabled).toBe(true);
    await measure();

    expect(limitNotice()).toBe("3초 뒤에 다시 쓸 수 있어요.");
    expect(submitButton().disabled).toBe(true);

    await act(async () => vi.advanceTimersByTime(1000));
    expect(limitNotice()).toBe("2초 뒤에 다시 쓸 수 있어요.");
    await act(async () => vi.advanceTimersByTime(1000));
    expect(limitNotice()).toBe("1초 뒤에 다시 쓸 수 있어요.");

    await act(async () => vi.advanceTimersByTime(600));
    expect(limitNotice()).toBe("");
    expect(submitButton().getAttribute("aria-describedby")).toBeNull();
    expect(submitButton().disabled).toBe(false);
  });

  it.each([
    [
      "CARD_EVENT_LIMIT",
      ready("CARD_EVENT_LIMIT"),
      "이 이벤트에서 작성할 수 있는 카드 수를 모두 사용했어요.",
    ],
    ["CARD_GLOBAL_LIMIT", ready("CARD_GLOBAL_LIMIT"), "카드 작성이 마감되었어요."],
    [
      "조회 실패",
      { status: "error" as const },
      "작성 가능 여부를 확인하지 못했어요. 잠시 후 다시 시도해 주세요.",
    ],
  ])("%s 상태는 사유를 안내하고 등록 버튼을 잠근다", async (_label, limitStatus, expected) => {
    await render({ onSubmit: vi.fn(), limitStatus });
    await setMessage("메리 크리스마스");

    expect(limitNotice()).toBe(expected);
    expect(submitButton().disabled).toBe(true);
    expect(messageField().value).toBe("메리 크리스마스");
  });

  it("작성 가능 여부를 조회하는 동안에는 문구 없이 등록 버튼을 잠근다", async () => {
    await render({ onSubmit: vi.fn(), limitStatus: { status: "pending" } });
    await setMessage("메리 크리스마스");

    expect(submitButton().disabled).toBe(true);
    expect(limitNotice()).toBe("");
    expect(alertText()).toBe("");
  });

  it("작성 가능 상태에서는 기존처럼 등록할 수 있다", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    await render({ onSubmit, limitStatus: ready(null) });
    await setMessage("메리 크리스마스");

    expect(submitButton().disabled).toBe(false);
    await submit();
    expect(onSubmit).toHaveBeenCalledOnce();
  });

  it("5장 제한에 걸려 있으면 시간이 지나도 등록 버튼을 켜지 않는다", async () => {
    useFakeClock();
    await render({ onSubmit: vi.fn(), limitStatus: ready("CARD_EVENT_LIMIT", 2000) });
    await setMessage("메리 크리스마스");

    await act(async () => vi.advanceTimersByTime(5000));
    expect(limitNotice()).toBe("이 이벤트에서 작성할 수 있는 카드 수를 모두 사용했어요.");
    expect(submitButton().disabled).toBe(true);
  });

  it("저장 중이면 대기 시간이 끝나도 등록 버튼을 켜지 않는다", async () => {
    useFakeClock();
    const onSubmit = vi.fn(() => new Promise<void>(() => {}));
    await render({ onSubmit, limitStatus: ready(null) });
    await setMessage("메리 크리스마스");
    await submit();

    await rerender({ onSubmit, limitStatus: ready("CARD_RATE_LIMIT", 1000) });
    expect(submitButton().disabled).toBe(true);
    await act(async () => vi.advanceTimersByTime(2000));
    expect(limitNotice()).toBe("");
    expect(submitButton().disabled).toBe(true);
    expect(submitButton().textContent).toContain("보내는 중");
  });

  it("같은 조회 결과로 다시 열면 카운트다운을 처음부터 다시 시작하지 않는다", async () => {
    useFakeClock();
    const cached = ready("CARD_RATE_LIMIT", 5000);
    await render({ onSubmit: vi.fn(), limitStatus: cached });
    await measure();
    expect(limitNotice()).toBe("5초 뒤에 다시 쓸 수 있어요.");

    // 닫혀 있는 동안에는 타이머가 없지만 시간은 흐른다.
    act(() => root!.unmount());
    container!.remove();
    vi.advanceTimersByTime(3000);
    await render({ onSubmit: vi.fn(), limitStatus: cached });
    await measure();

    expect(limitNotice()).toBe("2초 뒤에 다시 쓸 수 있어요.");
  });

  it("새로 조회한 작성 가능 시점으로 바꾸고 재기 전에도 이전 값으로 열리지 않는다", async () => {
    useFakeClock();
    const onSubmit = vi.fn();
    await render({ onSubmit, limitStatus: ready("CARD_RATE_LIMIT", 1000) });
    await setMessage("메리 크리스마스");
    await act(async () => vi.advanceTimersByTime(1500));
    expect(submitButton().disabled).toBe(false);

    await rerender({ onSubmit, limitStatus: ready("CARD_RATE_LIMIT", 4000) });
    // 이전 측정값(0초)으로 열린 채 남지 않는다.
    expect(submitButton().disabled).toBe(true);
    await measure();

    expect(limitNotice()).toBe("4초 뒤에 다시 쓸 수 있어요.");
    expect(submitButton().disabled).toBe(true);
  });

  it("상태 조회를 쓰면 제한으로 거부돼도 일반 오류 대신 다시 조회한 상태 안내를 기다리고 내용을 유지한다", async () => {
    const onSubmit = vi.fn().mockRejectedValueOnce({ code: "P0001", message: "CARD_EVENT_LIMIT" });
    await render({ onSubmit, limitStatus: ready(null) });
    await setMessage("다시 만나요!");

    await submit();

    expect(alertText()).toBe("");
    expect(messageField().value).toBe("다시 만나요!");
    await rerender({ onSubmit, limitStatus: ready("CARD_EVENT_LIMIT") });
    expect(limitNotice()).toBe("이 이벤트에서 작성할 수 있는 카드 수를 모두 사용했어요.");
    expect(messageField().value).toBe("다시 만나요!");
  });

  it("상태 조회를 써도 제한이 아닌 저장 실패는 기존 재시도 안내를 표시한다", async () => {
    const onSubmit = vi.fn().mockRejectedValueOnce(new Error("network"));
    await render({ onSubmit, limitStatus: ready(null) });
    await setMessage("다시 만나요!");

    await submit();

    expect(alertText()).toContain("카드를 저장하지 못했어요. 다시 시도해 주세요.");
    expect(submitButton().disabled).toBe(false);
  });
});
