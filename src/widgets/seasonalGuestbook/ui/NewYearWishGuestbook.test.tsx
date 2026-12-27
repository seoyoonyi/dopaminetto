// @vitest-environment jsdom
import { useGuestbookDialogStore } from "@/shared/store/useGuestbookDialogStore";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { StrictMode, act } from "react";
import { type Root, createRoot } from "react-dom/client";

import { NewYearWishGuestbook } from "./NewYearWishGuestbook";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const getUser = vi.hoisted(() => vi.fn());
vi.mock("@/shared/config/supabase.client", () => ({ supabase: { auth: { getUser } } }));

vi.mock("./SeasonalGuestbook", () => ({
  SeasonalGuestbook: ({ onReplayOpening }: { onReplayOpening?: () => void }) => (
    <button onClick={onReplayOpening} type="button">
      새해 영상 다시 보기
    </button>
  ),
}));

const keyA = "dopaminetto:seasonal-opening:newyear:2027:qa-a";
const keyB = "dopaminetto:seasonal-opening:newyear:2027:qa-b";
const legacyKey = "dopaminetto:new-year-opening:2027";
const userA = { id: "qa-a", user_metadata: { nickname: "눈사람", characterId: "p-girl" } };
const userB = { ...userA, id: "qa-b" };
const video = () => document.querySelector("video");
const click = async (name: string) => {
  const button = Array.from(document.querySelectorAll("button")).find(
    (item) => item.textContent === name || item.getAttribute("aria-label") === name,
  );
  if (!button) throw new Error(`버튼을 찾을 수 없음: ${name}`);
  await act(async () => button.click());
};

describe("신년 오프닝 사용자별 시청 기록", () => {
  let container: HTMLDivElement;
  let root: Root;
  let client: QueryClient;

  beforeEach(() => {
    localStorage.clear();
    getUser.mockReset();
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
    vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
    useGuestbookDialogStore.setState({
      isOpen: false,
      isOpeningDialogOpen: false,
      position: null,
    });
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    client.setQueryData(["userInfo"], userA);
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    client.clear();
    vi.restoreAllMocks();
  });

  async function render(townReady = true) {
    await act(async () => {
      root.render(
        <StrictMode>
          <QueryClientProvider client={client}>
            <NewYearWishGuestbook gameAreaRef={{ current: null }} townReady={townReady} />
          </QueryClientProvider>
        </StrictMode>,
      );
    });
  }

  async function switchUser(user: typeof userA | null) {
    act(() => {
      client.setQueryData(["userInfo"], user);
    });
    await render();
  }

  it("타운과 사용자가 준비되기 전에는 시청 기록을 조회하지 않는다", async () => {
    const read = vi.spyOn(Storage.prototype, "getItem");
    await render(false);
    await switchUser(null);
    expect(video()).toBeNull();
    expect(read).not.toHaveBeenCalled();
    await switchUser(userA);
    expect(video()).not.toBeNull();
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalledTimes(1);
  });

  it("공용 키만 있어도 최초 영상을 열고 기존 기록을 이관하거나 삭제하지 않는다", async () => {
    localStorage.setItem(legacyKey, "true");
    const write = vi.spyOn(Storage.prototype, "setItem");
    await render();
    expect(video()).not.toBeNull();
    expect(localStorage.getItem(keyA)).toBeNull();
    await click("영상 건너뛰기");
    expect(write).toHaveBeenCalledExactlyOnceWith(keyA, "true");
    expect(localStorage.getItem(legacyKey)).toBe("true");
    expect(localStorage.getItem(keyA)).toBe("true");
    expect(useGuestbookDialogStore.getState().isOpen).toBe(false);
  });

  it("오프닝이 표시될 때 타운 입력을 차단하고 종료하면 해제한다", async () => {
    await render();
    expect(useGuestbookDialogStore.getState().isOpeningDialogOpen).toBe(true);

    await click("영상 건너뛰기");

    expect(useGuestbookDialogStore.getState().isOpeningDialogOpen).toBe(false);
  });

  it("재생 실패만으로는 기록하지 않고 Esc로 직접 닫으면 한 번만 기록한다", async () => {
    const write = vi.spyOn(Storage.prototype, "setItem");
    vi.mocked(HTMLMediaElement.prototype.play).mockRejectedValueOnce(
      new DOMException("Blocked", "NotAllowedError"),
    );
    await render();
    expect(localStorage.getItem(keyA)).toBeNull();
    await click("새해 영상 재생");
    await act(async () => {
      video()!.dispatchEvent(new Event("error"));
    });
    expect(localStorage.getItem(keyA)).toBeNull();
    await act(async () => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    expect(video()).toBeNull();
    expect(write).toHaveBeenCalledExactlyOnceWith(keyA, "true");
  });

  it("완료 전에 타운을 이탈하면 기록하지 않고 재입장 시 다시 연다", async () => {
    await render();
    expect(video()).not.toBeNull();
    await act(async () => root.render(null));
    expect(localStorage.getItem(keyA)).toBeNull();
    await render();
    expect(video()).not.toBeNull();
  });

  it("다른 시즌과 이벤트의 기록은 무시하고 프로필이 바뀌어도 같은 ID의 기록을 유지한다", async () => {
    localStorage.setItem("dopaminetto:seasonal-opening:newyear:2026:qa-a", "true");
    localStorage.setItem("dopaminetto:seasonal-opening:christmas:2027:qa-a", "true");
    const write = vi.spyOn(Storage.prototype, "setItem");
    await render();
    await click("새해 인사 닫기");
    expect(write).toHaveBeenCalledExactlyOnceWith(keyA, "true");
    expect(localStorage.getItem(keyA)).toBe("true");
    await switchUser({ ...userA, user_metadata: { nickname: "새이름", characterId: "p-boy" } });
    expect(video()).toBeNull();
    getUser.mockResolvedValueOnce({ data: { user: userA }, error: null });
    await act(async () => {
      await client.invalidateQueries({ queryKey: ["userInfo"] });
    });
    await render();
    expect(video()).toBeNull();
    await switchUser(userB);
    expect(video()).not.toBeNull();
    await act(async () => {
      video()!.dispatchEvent(new Event("ended"));
    });
    expect(write).toHaveBeenCalledTimes(2);
    expect(localStorage.getItem(keyB)).toBe("true");
    await switchUser(userA);
    expect(video()).toBeNull();
  });

  it("A 재생 중 B로 바꾸면 A 영상을 폐기하고 늦은 종료로 어느 쪽도 완료 처리하지 않는다", async () => {
    await render();
    const first = video()!;
    await switchUser(userB);
    expect(video()).not.toBeNull();
    expect(video()).not.toBe(first);
    await act(async () => {
      first.dispatchEvent(new Event("ended"));
    });
    expect(localStorage.getItem(keyA)).toBeNull();
    expect(localStorage.getItem(keyB)).toBeNull();
    await click("영상 건너뛰기");
    expect(localStorage.getItem(keyB)).toBe("true");
    await switchUser(userA);
    expect(video()).not.toBeNull();
  });

  it.each([true, false])(
    "A 시청 여부(%s)와 관계없이 캐시 갱신 중에는 B 확인을 기다린다",
    async (viewed) => {
      if (viewed) localStorage.setItem(keyA, "true");
      const read = vi.spyOn(Storage.prototype, "getItem");
      const pending = Promise.withResolvers<{ data: { user: typeof userB }; error: null }>();
      getUser.mockReturnValueOnce(pending.promise);
      await client.invalidateQueries({ queryKey: ["userInfo"] });
      await render();
      expect(client.isFetching({ queryKey: ["userInfo"] })).toBe(1);
      expect(video()).toBeNull();
      expect(read).not.toHaveBeenCalledWith(keyA);
      await act(async () => {
        pending.resolve({ data: { user: userB }, error: null });
        await vi.waitFor(() => expect(client.isFetching()).toBe(0));
      });
      await render();
      expect(read).not.toHaveBeenCalledWith(keyA);
      await click("영상 건너뛰기");
      expect(localStorage.getItem(keyB)).toBe("true");
      expect(localStorage.getItem(keyA)).toBe(viewed ? "true" : null);
    },
  );

  it("저장소를 사용할 수 없어도 같은 페이지에서 완료한 사용자만 재노출을 막는다", async () => {
    const denied = () => {
      throw new DOMException("Denied", "SecurityError");
    };
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(denied);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(denied);
    await render();
    await click("영상 건너뛰기");
    await switchUser(userB);
    expect(video()).not.toBeNull();
    await switchUser(userA);
    expect(video()).toBeNull();
    await click("새해 영상 다시 보기");
    expect(video()).not.toBeNull();
    await click("영상 건너뛰기");
    expect(useGuestbookDialogStore.getState().isOpen).toBe(true);
  });

  it("다시 보기 종료 시 같은 사용자에게만 메뉴 위치를 복원하고 기록을 변경하지 않는다", async () => {
    localStorage.setItem(keyA, "true");
    localStorage.setItem(keyB, "true");
    const write = vi.spyOn(Storage.prototype, "setItem");
    const position = { x: 120, y: 80 };
    useGuestbookDialogStore.getState().setOpen(true, position);
    await render();
    expect(video()).toBeNull();
    await click("새해 영상 다시 보기");
    expect(useGuestbookDialogStore.getState().isOpen).toBe(false);
    expect(useGuestbookDialogStore.getState().isOpeningDialogOpen).toBe(true);
    await click("영상 건너뛰기");
    expect(useGuestbookDialogStore.getState()).toMatchObject({
      isOpen: true,
      isOpeningDialogOpen: false,
      position,
    });
    await click("새해 영상 다시 보기");
    await switchUser(userB);
    expect(video()).toBeNull();
    expect(useGuestbookDialogStore.getState().isOpen).toBe(false);
    expect(write).not.toHaveBeenCalled();
  });
});
