// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { act } from "react";
import { Root, createRoot } from "react-dom/client";

import { TownVoiceClient } from "./TownVoiceClient";

// react-dom/client의 act()가 지원되는 환경임을 React에 알린다(testing-library 없이 직접
// createRoot/act를 쓰기 때문에 필요하다) — 없으면 매 act() 호출마다 경고가 출력된다.
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/**
 * RealtimeKit의 `joinRoom()`이 내부 재시도를 모두 소진한 뒤 reject하면,
 * room에 join한 적이 없으므로 `roomLeft` 이벤트가 발생하지 않는다.
 *
 * 따라서 `roomLeft` 기반 자동 재연결로는 이 실패 경로를 복구할 수 없으므로,
 * retryable한 연결 오류에 한해 기존 room-left recovery budget을 재사용해
 * backoff 후 제한적으로 재시도한다.
 *
 * See: issue #173
 */

const { requestVoiceTokenMock, initMeetingMock, initRTKMediaMock } = vi.hoisted(() => ({
  requestVoiceTokenMock: vi.fn(),
  initMeetingMock: vi.fn(),
  initRTKMediaMock: vi.fn(),
}));

const { realtimeKitMeetingMock } = vi.hoisted(() => ({
  realtimeKitMeetingMock: { current: null as unknown },
}));

const { toastErrorMock } = vi.hoisted(() => ({
  toastErrorMock: vi.fn(),
}));

vi.mock("../api/requestVoiceToken", () => ({
  requestVoiceToken: requestVoiceTokenMock,
}));

vi.mock("@cloudflare/realtimekit-react", () => ({
  RealtimeKitProvider: ({ children }: { children: React.ReactNode }) => children,
  initRTKMedia: initRTKMediaMock,
  useRealtimeKitClient: () => [undefined, initMeetingMock],
  useRealtimeKitMeeting: () => ({ meeting: realtimeKitMeetingMock.current }),
}));

vi.mock("@cloudflare/realtimekit-react-ui", () => ({
  RtkParticipantsAudio: () => null,
}));

vi.mock("sonner", () => ({
  toast: { error: toastErrorMock },
}));

const flushMicrotasks = async (times = 4) => {
  for (let i = 0; i < times; i += 1) {
    await Promise.resolve();
  }
};

/** RealtimeKit이 실제로 던지는 에러처럼 `.name`을 설정한다(플레인 Error는 name이 "Error"). */
const createTransportConnectionError = (message = "Socket is not connected") => {
  const error = new Error(message);
  error.name = "TransportConnectionError";
  return error;
};

/** RealtimeKit의 ClientError(코드 기반)를 흉내낸다. */
const createClientError = (message: string, code: string) => {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  return error;
};

interface FakeMeetingSelf {
  addListener: ReturnType<typeof vi.fn>;
  removeListener: ReturnType<typeof vi.fn>;
  roomJoined: boolean;
  audioEnabled: boolean;
  enableAudio: ReturnType<typeof vi.fn>;
  disableAudio: ReturnType<typeof vi.fn>;
}

const createFakeMeeting = (joinRoom: ReturnType<typeof vi.fn>) => {
  const self: FakeMeetingSelf = {
    addListener: vi.fn(),
    removeListener: vi.fn(),
    roomJoined: false,
    audioEnabled: false,
    enableAudio: vi.fn().mockResolvedValue(undefined),
    disableAudio: vi.fn().mockResolvedValue(undefined),
  };
  return {
    self,
    join: joinRoom,
    leave: vi.fn().mockResolvedValue(undefined),
  };
};

const getRegisteredListener = (self: FakeMeetingSelf, event: string) => {
  const call = self.addListener.mock.calls.find(([registeredEvent]) => registeredEvent === event);
  if (!call) throw new Error(`listener for "${event}" was never registered`);
  return call[1] as (payload: { state: string }) => void;
};

const getAudioToggle = (onAudioControllerChange: ReturnType<typeof vi.fn>) => {
  const call = onAudioControllerChange.mock.calls.at(-1);
  if (!call?.[1]) throw new Error("audio toggle controller was never registered");
  return call[1] as () => Promise<void>;
};

describe("TownVoiceClient — 최초 join 실패 후 제한적 자동 재시도", () => {
  let container: HTMLDivElement;
  let root: Root;
  let isRootMounted = false;

  const unmountRoot = () => {
    if (!isRootMounted) return;
    act(() => {
      root.unmount();
    });
    isRootMounted = false;
  };

  beforeEach(() => {
    vi.useFakeTimers();
    requestVoiceTokenMock.mockReset().mockResolvedValue({
      token: "test-token",
      participantId: "p1",
      role: "listener",
      presetName: "listener_preset",
    });
    initRTKMediaMock.mockReset().mockResolvedValue({});
    initMeetingMock.mockReset();
    realtimeKitMeetingMock.current = null;

    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    isRootMounted = true;
  });

  afterEach(() => {
    unmountRoot();
    container.remove();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("네트워크성이 아닌 오류(예: 잘못된 인증 토큰)는 재시도 없이 즉시 error로 종료된다", async () => {
    const joinRoom = vi.fn().mockRejectedValue(createClientError("Invalid auth token", "0004"));
    initMeetingMock.mockResolvedValue(createFakeMeeting(joinRoom));

    const onConnectionChange = vi.fn();
    const onConnectionStatusChange = vi.fn();

    await act(async () => {
      root.render(
        <TownVoiceClient
          nickname="tester"
          voiceRole={null}
          onConnectionChange={onConnectionChange}
          onConnectionStatusChange={onConnectionStatusChange}
        />,
      );
      await flushMicrotasks();
    });

    expect(joinRoom).toHaveBeenCalledTimes(1);
    expect(onConnectionChange).not.toHaveBeenCalledWith(true);
    expect(onConnectionStatusChange).toHaveBeenCalledWith("connecting");
    expect(onConnectionStatusChange).toHaveBeenLastCalledWith("error");
    expect(container.textContent).toContain(
      "음성 인증에 실패했습니다. 로그인 상태를 확인한 뒤 다시 시도해주세요.",
    );
    expect(container.querySelector("p span")?.textContent).toBe("(오류 코드: 0004)");
    expect(container.querySelector("p span")?.className).toContain("text-[0.7rem]");
    expect(container.textContent).not.toContain("Invalid auth token");
    expect(container.querySelector("p")?.className).toContain("ml-4");
    expect(container.querySelector("p")?.className).toContain("mr-2");
    expect(container.querySelector("p")?.className).toContain("break-keep");

    // 시간이 아무리 지나도 재시도가 걸리지 않는다 — 재시도 의미가 없는 오류이기 때문이다.
    await act(async () => {
      vi.advanceTimersByTime(5 * 60 * 1000);
      await flushMicrotasks();
    });

    expect(initMeetingMock).toHaveBeenCalledTimes(1);
    expect(joinRoom).toHaveBeenCalledTimes(1);
  });

  it("네트워크성 오류(TransportConnectionError)는 최초 join 실패 후 자동으로 재시도된다", async () => {
    const joinRoom = vi.fn().mockRejectedValueOnce(createTransportConnectionError());
    initMeetingMock.mockResolvedValue(createFakeMeeting(joinRoom));

    await act(async () => {
      root.render(<TownVoiceClient nickname="tester" voiceRole={null} />);
      await flushMicrotasks();
    });

    expect(joinRoom).toHaveBeenCalledTimes(1);
    expect(container.textContent).toContain(
      "음성 서버에 연결하지 못했습니다. 다시 연결을 시도하고 있습니다.",
    );
    expect(container.textContent).not.toContain("Socket is not connected");

    // 첫 재시도 backoff(1000ms, RECONNECT_BACKOFF_MS[0])이 지나면 자동으로 다시 시도한다.
    await act(async () => {
      vi.advanceTimersByTime(1000);
      await flushMicrotasks();
    });

    expect(initMeetingMock).toHaveBeenCalledTimes(2);
    expect(joinRoom).toHaveBeenCalledTimes(2);
  });

  it("스피커 join 실패를 재시도하는 동안 서버가 확정한 역할을 유지한다", async () => {
    requestVoiceTokenMock.mockResolvedValue({
      token: "test-token",
      participantId: "p1",
      role: "speaker",
      presetName: "group_call_host",
      speakerAccessDenied: false,
    });
    const joinRoom = vi.fn().mockRejectedValue(createClientError("Failed to join room", "0002"));
    initMeetingMock.mockResolvedValue(createFakeMeeting(joinRoom));
    const onRoleChange = vi.fn();

    await act(async () => {
      root.render(
        <TownVoiceClient nickname="speaker" voiceRole={null} onRoleChange={onRoleChange} />,
      );
      await flushMicrotasks();
    });

    expect(onRoleChange.mock.calls.map(([role]) => role)).toEqual(["speaker"]);

    await act(async () => {
      vi.advanceTimersByTime(1000);
      await flushMicrotasks();
    });

    expect(joinRoom).toHaveBeenCalledTimes(2);
    expect(onRoleChange.mock.calls.map(([role]) => role)).toEqual(["speaker", "speaker"]);
  });

  it("재시도 후 성공하면 정상적으로 connected 상태가 된다", async () => {
    const joinRoom = vi
      .fn()
      .mockRejectedValueOnce(createTransportConnectionError())
      .mockResolvedValueOnce(undefined);
    initMeetingMock.mockResolvedValue(createFakeMeeting(joinRoom));

    const onConnectionChange = vi.fn();

    await act(async () => {
      root.render(
        <TownVoiceClient
          nickname="tester"
          voiceRole={null}
          onConnectionChange={onConnectionChange}
        />,
      );
      await flushMicrotasks();
    });

    expect(onConnectionChange).not.toHaveBeenCalledWith(true);

    await act(async () => {
      vi.advanceTimersByTime(1000);
      await flushMicrotasks();
    });

    expect(joinRoom).toHaveBeenCalledTimes(2);
    expect(onConnectionChange).toHaveBeenCalledWith(true);
  });

  it("0014 미디어 연결 오류는 backoff 후 재시도하고 성공하면 connected 상태가 된다", async () => {
    const joinRoom = vi
      .fn()
      .mockRejectedValueOnce(createClientError("Failed to establish media connection.", "0014"))
      .mockResolvedValueOnce(undefined);
    initMeetingMock.mockResolvedValue(createFakeMeeting(joinRoom));

    const onConnectionChange = vi.fn();

    await act(async () => {
      root.render(
        <TownVoiceClient
          nickname="tester"
          voiceRole={null}
          onConnectionChange={onConnectionChange}
        />,
      );
      await flushMicrotasks();
    });

    expect(joinRoom).toHaveBeenCalledTimes(1);
    expect(onConnectionChange).not.toHaveBeenCalledWith(true);
    expect(container.textContent).toContain(
      "음성 미디어 연결에 실패해 다시 연결을 시도하고 있습니다.",
    );
    expect(container.querySelector("p span")?.textContent).toBe("(오류 코드: 0014)");

    await act(async () => {
      vi.advanceTimersByTime(1000);
      await flushMicrotasks();
    });

    expect(joinRoom).toHaveBeenCalledTimes(2);
    expect(onConnectionChange).toHaveBeenCalledWith(true);
  });

  it("0014가 계속 발생해도 최대 재시도 횟수(3회) 후 error 상태로 남는다", async () => {
    const joinRoom = vi
      .fn()
      .mockRejectedValue(createClientError("Failed to establish media connection.", "0014"));
    initMeetingMock.mockResolvedValue(createFakeMeeting(joinRoom));

    const onConnectionChange = vi.fn();

    await act(async () => {
      root.render(
        <TownVoiceClient
          nickname="tester"
          voiceRole={null}
          onConnectionChange={onConnectionChange}
        />,
      );
      await flushMicrotasks();
    });

    // 최초 시도(1) + 재시도 3회(backoff: 1000 / 2000 / 4000ms) = 총 4회 시도 후 예산 소진.
    for (const delay of [1000, 2000, 4000]) {
      await act(async () => {
        vi.advanceTimersByTime(delay);
        await flushMicrotasks();
      });
    }

    expect(joinRoom).toHaveBeenCalledTimes(4);
    expect(onConnectionChange).not.toHaveBeenCalledWith(true);
    expect(container.textContent).toContain(
      "음성 미디어 연결에 실패했습니다. 네트워크에서 WebRTC 연결이 허용되는지 확인해주세요.",
    );
    expect(container.querySelector("p span")?.textContent).toBe("(오류 코드: 0014)");

    // 예산이 소진된 뒤에는 시간이 더 지나도 추가 시도가 없다.
    await act(async () => {
      vi.advanceTimersByTime(5 * 60 * 1000);
      await flushMicrotasks();
    });

    expect(joinRoom).toHaveBeenCalledTimes(4);
  });

  it("연결 성공 후에는 재시도 카운터가 초기화되어, 이후의 새로운 단절도 다시 예산을 받는다", async () => {
    // 예산을 모두 소진하며(3회 재시도) 마지막 시도에서 성공한다.
    const joinRoom = vi
      .fn()
      .mockRejectedValueOnce(createTransportConnectionError())
      .mockRejectedValueOnce(createTransportConnectionError())
      .mockRejectedValueOnce(createTransportConnectionError())
      .mockResolvedValueOnce(undefined);
    const meeting = createFakeMeeting(joinRoom);
    initMeetingMock.mockResolvedValue(meeting);

    const onConnectionChange = vi.fn();

    await act(async () => {
      root.render(
        <TownVoiceClient
          nickname="tester"
          voiceRole={null}
          onConnectionChange={onConnectionChange}
        />,
      );
      await flushMicrotasks();
    });

    for (const delay of [1000, 2000, 4000]) {
      await act(async () => {
        vi.advanceTimersByTime(delay);
        await flushMicrotasks();
      });
    }

    expect(joinRoom).toHaveBeenCalledTimes(4);
    expect(onConnectionChange).toHaveBeenCalledWith(true);

    // 연결 이후 발생한 새로운 단절(roomLeft)에서 joinRoom이 다시 실패하더라도,
    // 카운터가 리셋되어 있다면 최소 한 번은 다시 재시도된다.
    const handleRoomLeft = getRegisteredListener(meeting.self, "roomLeft");
    joinRoom.mockReset();
    joinRoom
      .mockRejectedValueOnce(createTransportConnectionError())
      .mockResolvedValueOnce(undefined);
    onConnectionChange.mockClear();

    // handleRoomLeft 자체가 예산을 1 소비하므로(roomLeftRecoveryAttempts: 0 -> 1),
    // 리셋되지 않았다면(3에서 시작했다면) 여기서 바로 예산 초과로 재시도가 걸리지 않았을 것이다.
    await act(async () => {
      handleRoomLeft({ state: "disconnected" });
      await flushMicrotasks();
    });

    expect(joinRoom).toHaveBeenCalledTimes(1);
    expect(onConnectionChange).not.toHaveBeenCalledWith(true);

    // 이 시점의 재시도 backoff는 getReconnectDelayMs(1) = 2000ms(roomLeftRecoveryAttempts가
    // handleRoomLeft에서 이미 1로 증가한 상태이기 때문).
    await act(async () => {
      vi.advanceTimersByTime(2000);
      await flushMicrotasks();
    });

    expect(joinRoom).toHaveBeenCalledTimes(2);
    expect(onConnectionChange).toHaveBeenCalledWith(true);
  });

  it("unmount 후에는 예약된 재시도가 실행되지 않는다", async () => {
    const joinRoom = vi.fn().mockRejectedValue(createTransportConnectionError());
    initMeetingMock.mockResolvedValue(createFakeMeeting(joinRoom));

    await act(async () => {
      root.render(<TownVoiceClient nickname="tester" voiceRole={null} />);
      await flushMicrotasks();
    });

    expect(joinRoom).toHaveBeenCalledTimes(1);

    // 재시도가 예약된 상태(1000ms 뒤)에서 컴포넌트를 unmount한다.
    unmountRoot();

    await act(async () => {
      vi.advanceTimersByTime(5 * 60 * 1000);
      await flushMicrotasks();
    });

    expect(initMeetingMock).toHaveBeenCalledTimes(1);
    expect(joinRoom).toHaveBeenCalledTimes(1);
  });

  it("스피커의 수동 마이크 토글 결과를 audioEnabled 콜백으로 전달한다", async () => {
    const joinRoom = vi.fn().mockResolvedValue(undefined);
    const meeting = createFakeMeeting(joinRoom);
    meeting.self.roomJoined = true;
    meeting.self.enableAudio.mockImplementation(async () => {
      meeting.self.audioEnabled = true;
    });
    meeting.self.disableAudio.mockImplementation(async () => {
      meeting.self.audioEnabled = false;
    });
    requestVoiceTokenMock.mockResolvedValue({
      token: "test-token",
      participantId: "p1",
      role: "speaker",
      presetName: "speaker_preset",
    });
    initMeetingMock.mockResolvedValue(meeting);

    const onAudioEnabledChange = vi.fn();
    const onAudioControllerChange = vi.fn();

    await act(async () => {
      root.render(
        <TownVoiceClient
          nickname="speaker"
          voiceRole="speaker"
          onAudioEnabledChange={onAudioEnabledChange}
          onAudioControllerChange={onAudioControllerChange}
        />,
      );
      await flushMicrotasks();
    });

    const toggleAudio = getAudioToggle(onAudioControllerChange);
    await act(async () => {
      await toggleAudio();
    });
    expect(meeting.self.disableAudio).toHaveBeenCalledTimes(1);
    expect(onAudioEnabledChange).toHaveBeenLastCalledWith(false);

    await act(async () => {
      await toggleAudio();
    });
    expect(meeting.self.enableAudio).toHaveBeenCalledTimes(2);
    expect(onAudioEnabledChange).toHaveBeenLastCalledWith(true);
  });

  it("마이크 활성화 실패 시 비활성 상태를 유지하고 토글 재시도를 허용한다", async () => {
    const joinRoom = vi.fn().mockResolvedValue(undefined);
    const meeting = createFakeMeeting(joinRoom);
    meeting.self.roomJoined = true;
    meeting.self.enableAudio
      .mockRejectedValueOnce(new Error("Microphone permission denied"))
      .mockImplementationOnce(async () => {
        meeting.self.audioEnabled = true;
      });
    requestVoiceTokenMock.mockResolvedValue({
      token: "test-token",
      participantId: "p1",
      role: "speaker",
      presetName: "speaker_preset",
    });
    initMeetingMock.mockResolvedValue(meeting);

    const onAudioEnabledChange = vi.fn();
    const onAudioControllerChange = vi.fn();

    await act(async () => {
      root.render(
        <TownVoiceClient
          nickname="speaker"
          voiceRole="speaker"
          onAudioEnabledChange={onAudioEnabledChange}
          onAudioControllerChange={onAudioControllerChange}
        />,
      );
      await flushMicrotasks();
    });

    expect(onAudioEnabledChange).toHaveBeenLastCalledWith(false);
    const toggleAudio = getAudioToggle(onAudioControllerChange);

    await act(async () => {
      await toggleAudio();
    });

    expect(meeting.self.enableAudio).toHaveBeenCalledTimes(2);
    expect(onAudioEnabledChange).toHaveBeenLastCalledWith(true);
  });

  it("enableAudio가 실패를 삼켜도 실제 audioEnabled 상태를 전달한다", async () => {
    const joinRoom = vi.fn().mockResolvedValue(undefined);
    const meeting = createFakeMeeting(joinRoom);
    meeting.self.roomJoined = true;
    meeting.self.enableAudio.mockResolvedValue(undefined);
    requestVoiceTokenMock.mockResolvedValue({
      token: "test-token",
      participantId: "p1",
      role: "speaker",
      presetName: "speaker_preset",
    });
    initMeetingMock.mockResolvedValue(meeting);

    const onAudioEnabledChange = vi.fn();
    const onAudioControllerChange = vi.fn();

    await act(async () => {
      root.render(
        <TownVoiceClient
          nickname="speaker"
          voiceRole="speaker"
          onAudioEnabledChange={onAudioEnabledChange}
          onAudioControllerChange={onAudioControllerChange}
        />,
      );
      await flushMicrotasks();
    });

    const toggleAudio = getAudioToggle(onAudioControllerChange);
    toastErrorMock.mockClear();

    await act(async () => {
      await toggleAudio();
    });

    expect(meeting.self.audioEnabled).toBe(false);
    expect(onAudioEnabledChange).toHaveBeenLastCalledWith(false);
    expect(toastErrorMock).toHaveBeenCalledWith("브라우저의 마이크 권한을 허용해주세요.", {
      icon: expect.anything(),
    });
  });

  it("마이크 권한이 없어도 입장 후 토글할 수 있고 권한 안내 토스트를 표시한다", async () => {
    const joinRoom = vi.fn().mockResolvedValue(undefined);
    const meeting = createFakeMeeting(joinRoom);
    meeting.self.roomJoined = true;
    meeting.self.enableAudio.mockRejectedValue(new Error("Microphone permission denied"));
    requestVoiceTokenMock.mockResolvedValue({
      token: "test-token",
      participantId: "p1",
      role: "speaker",
      presetName: "speaker_preset",
    });
    initMeetingMock.mockResolvedValue(meeting);

    const onAudioControllerChange = vi.fn();

    await act(async () => {
      root.render(
        <TownVoiceClient
          nickname="speaker"
          voiceRole="speaker"
          onAudioControllerChange={onAudioControllerChange}
        />,
      );
      await flushMicrotasks();
    });

    expect(initRTKMediaMock).toHaveBeenCalledWith({ audio: false, video: false });
    const toggleAudio = getAudioToggle(onAudioControllerChange);
    toastErrorMock.mockClear();

    await act(async () => {
      await toggleAudio();
    });

    expect(toastErrorMock).toHaveBeenCalledWith("브라우저의 마이크 권한을 허용해주세요.", {
      icon: expect.anything(),
    });
    expect(toastErrorMock.mock.calls[0][1]).toEqual(
      expect.objectContaining({ icon: expect.anything() }),
    );
  });

  it("Listener의 방송 음량을 앱 소유 audio 요소의 volume에 반영한다", async () => {
    const joinRoom = vi.fn().mockResolvedValue(undefined);
    const meeting = createFakeMeeting(joinRoom);
    initMeetingMock.mockResolvedValue(meeting);
    realtimeKitMeetingMock.current = meeting;

    await act(async () => {
      root.render(<TownVoiceClient nickname="listener" voiceRole={null} listeningVolume={0.3} />);
      await flushMicrotasks();
    });

    const audioElement = container.querySelector("audio");
    expect(audioElement).not.toBeNull();
    expect(audioElement?.volume).toBeCloseTo(0.3);

    await act(async () => {
      root.render(<TownVoiceClient nickname="listener" voiceRole={null} listeningVolume={0.7} />);
      await flushMicrotasks();
    });

    expect(audioElement?.volume).toBeCloseTo(0.7);
  });
});

/**
 * #173: 장시간 Offline 중 토큰 fetch가 `TypeError: Failed to fetch`로 실패하면 자동 재시도 대상이
 * 아니라 "Failed to fetch" error에 고착됐다. online/visibilitychange 복구 신호에서 재연결하는지 검증한다.
 */
describe("TownVoiceClient — online/visible 복구 신호로 재연결", () => {
  let container: HTMLDivElement;
  let root: Root;
  let isRootMounted = false;

  const unmountRoot = () => {
    if (!isRootMounted) return;
    act(() => {
      root.unmount();
    });
    isRootMounted = false;
  };

  beforeEach(() => {
    vi.useFakeTimers();
    requestVoiceTokenMock.mockReset().mockResolvedValue({
      token: "test-token",
      participantId: "p1",
      role: "listener",
      presetName: "listener_preset",
    });
    initRTKMediaMock.mockReset().mockResolvedValue({});
    initMeetingMock.mockReset();

    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    isRootMounted = true;
  });

  afterEach(() => {
    unmountRoot();
    container.remove();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("Failed to fetch로 고착된 뒤 online 이벤트가 오면 재연결한다", async () => {
    requestVoiceTokenMock.mockReset();
    requestVoiceTokenMock
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValue({
        token: "test-token",
        participantId: "p1",
        role: "listener",
        presetName: "listener_preset",
      });
    const joinRoom = vi.fn().mockResolvedValue(undefined);
    initMeetingMock.mockResolvedValue(createFakeMeeting(joinRoom));

    const onConnectionChange = vi.fn();

    await act(async () => {
      root.render(
        <TownVoiceClient
          nickname="tester"
          voiceRole={null}
          onConnectionChange={onConnectionChange}
        />,
      );
      await flushMicrotasks();
    });

    // 최초 토큰 요청은 Failed to fetch로 실패하지만, TypeError는 자동 재시도 대상이 아니다.
    expect(container.textContent).toContain(
      "음성 연결을 시작하지 못했습니다. 잠시 후 다시 시도해주세요.",
    );
    expect(initMeetingMock).not.toHaveBeenCalled();

    await act(async () => {
      vi.advanceTimersByTime(5 * 60 * 1000);
      await flushMicrotasks();
    });
    expect(requestVoiceTokenMock).toHaveBeenCalledTimes(1);

    // 네트워크가 돌아오고 online 이벤트가 발생하면 다시 연결을 시도해 성공한다.
    await act(async () => {
      window.dispatchEvent(new Event("online"));
      await flushMicrotasks();
    });

    expect(requestVoiceTokenMock).toHaveBeenCalledTimes(2);
    expect(joinRoom).toHaveBeenCalledTimes(1);
    expect(onConnectionChange).toHaveBeenCalledWith(true);
  });

  it("이미 연결된 상태에서는 online 이벤트가 와도 재연결하지 않는다", async () => {
    const joinRoom = vi.fn().mockResolvedValue(undefined);
    initMeetingMock.mockResolvedValue(createFakeMeeting(joinRoom));

    const onConnectionChange = vi.fn();

    await act(async () => {
      root.render(
        <TownVoiceClient
          nickname="tester"
          voiceRole={null}
          onConnectionChange={onConnectionChange}
        />,
      );
      await flushMicrotasks();
    });

    expect(onConnectionChange).toHaveBeenCalledWith(true);
    expect(initMeetingMock).toHaveBeenCalledTimes(1);

    await act(async () => {
      window.dispatchEvent(new Event("online"));
      await flushMicrotasks();
    });

    expect(initMeetingMock).toHaveBeenCalledTimes(1);
    expect(requestVoiceTokenMock).toHaveBeenCalledTimes(1);
  });
});
