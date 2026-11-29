import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useHlsPlayer } from "@/hooks/useHlsPlayer";

const hls = vi.hoisted(() => {
  const handlers: Record<string, (event: unknown, data: { fatal: boolean }) => void> = {};
  const instance = {
    loadSource: vi.fn(),
    attachMedia: vi.fn(),
    destroy: vi.fn(),
    on: vi.fn((event: string, handler: (event: unknown, data: { fatal: boolean }) => void) => {
      handlers[event] = handler;
    }),
  };
  const Hls = vi.fn(function Hls() {
    return instance;
  }) as unknown as { isSupported: ReturnType<typeof vi.fn>; Events: Record<string, string> };
  Hls.isSupported = vi.fn();
  Hls.Events = { MANIFEST_PARSED: "manifestParsed", ERROR: "error" };
  return { Hls, instance, handlers };
});

vi.mock("hls.js", () => ({ default: hls.Hls }));

function videoElement(canPlayHls = false) {
  const video = document.createElement("video");
  video.play = vi.fn().mockRejectedValue(new Error("autoplay blocked"));
  video.load = vi.fn();
  video.canPlayType = vi.fn().mockReturnValue(canPlayHls ? "maybe" : "");
  return video;
}

describe("useHlsPlayer", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function mount(video: HTMLVideoElement | null, active = true) {
    const hook = renderHook(
      ({ isActive }) => {
        const player = useHlsPlayer("https://cam/stream.m3u8", isActive);
        if (video) {
          player.videoRef.current = video;
        }
        return player;
      },
      { initialProps: { isActive: false } },
    );
    hook.rerender({ isActive: active });
    return hook;
  }

  it("stays idle while inactive or without a video element", () => {
    const inactive = mount(videoElement(), false);
    expect(inactive.result.current.status).toBe("connecting");
    const noVideo = mount(null, true);
    expect(noVideo.result.current.status).toBe("connecting");
    expect(hls.Hls.isSupported).not.toHaveBeenCalled();
  });

  it("plays through hls.js and goes live", () => {
    hls.Hls.isSupported.mockReturnValue(true);
    const video = videoElement();
    const { result, unmount } = mount(video);

    expect(hls.instance.loadSource).toHaveBeenCalledWith("https://cam/stream.m3u8");
    hls.handlers.manifestParsed(null, { fatal: false });
    expect(video.play).toHaveBeenCalled();

    hls.handlers.error(null, { fatal: false });
    expect(result.current.status).toBe("connecting");

    act(() => {
      video.dispatchEvent(new Event("playing"));
    });
    expect(result.current.status).toBe("live");

    act(() => hls.handlers.error(null, { fatal: true }));
    expect(result.current.status).toBe("error");

    unmount();
    expect(hls.instance.destroy).toHaveBeenCalled();
    expect(video.load).toHaveBeenCalled();
  });

  it("times out when the stream never starts and can retry", () => {
    hls.Hls.isSupported.mockReturnValue(true);
    const { result } = mount(videoElement());

    act(() => {
      vi.advanceTimersByTime(15_000);
    });
    expect(result.current.status).toBe("error");

    act(() => result.current.retry());
    expect(result.current.status).toBe("connecting");
    expect(hls.instance.loadSource).toHaveBeenCalledTimes(2);
  });

  it("uses native HLS on Safari", () => {
    hls.Hls.isSupported.mockReturnValue(false);
    const video = videoElement(true);
    const { result } = mount(video);

    expect(video.src).toBe("https://cam/stream.m3u8");
    video.dispatchEvent(new Event("loadedmetadata"));
    expect(video.play).toHaveBeenCalled();
    act(() => {
      video.dispatchEvent(new Event("playing"));
    });
    expect(result.current.status).toBe("live");
    act(() => {
      video.dispatchEvent(new Event("error"));
    });
    expect(result.current.status).toBe("error");
  });

  it("fails immediately when HLS cannot play", () => {
    hls.Hls.isSupported.mockReturnValue(false);

    const { result } = mount(videoElement(false));

    expect(result.current.status).toBe("error");
  });
});
