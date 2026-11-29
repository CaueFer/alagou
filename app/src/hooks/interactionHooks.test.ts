import { act, renderHook, waitFor } from "@testing-library/react";
import type { TouchEvent } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { usePullToRefresh } from "@/hooks/usePullToRefresh";
import { usePushSubscription } from "@/hooks/usePushSubscription";
import { usePwaInstall } from "@/hooks/usePwaInstall";
import { useReverseGeocode } from "@/hooks/useReverseGeocode";
import { jsonResponse, mockFetch, textResponse } from "@/test/http";

const mocks = vi.hoisted(() => ({
  pushClient: {
    getVapidPublicKey: vi.fn(),
    upsertSubscription: vi.fn(),
    updateSubscription: vi.fn(),
    deleteSubscription: vi.fn(),
  },
  push: {
    isPushSupported: vi.fn(),
    getExistingSubscription: vi.fn(),
    subscribe: vi.fn(),
    unsubscribe: vi.fn(),
    toServerPayload: vi.fn(),
  },
}));

vi.mock("@/api", () => ({ pushClient: mocks.pushClient }));
vi.mock("@/lib/push", () => mocks.push);

const touch = (clientY: number) => ({ touches: [{ clientY }] }) as unknown as TouchEvent<HTMLDivElement>;

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  vi.unstubAllGlobals();
  delete (window as unknown as Record<string, unknown>).Notification;
});

describe("usePullToRefresh", () => {
  it("refreshes after pulling past the threshold", async () => {
    let finish: () => void = () => {};
    const onRefresh = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    const { result } = renderHook(() => usePullToRefresh<HTMLDivElement>({ onRefresh }));

    act(() => result.current.handlers.onTouchStart(touch(0)));
    expect(result.current.isDragging).toBe(true);
    act(() => result.current.handlers.onTouchMove(touch(400)));
    expect(result.current.pullDistance).toBe(96);

    let done: Promise<void> = Promise.resolve();
    act(() => {
      done = result.current.handlers.onTouchEnd();
    });
    expect(result.current.refreshing).toBe(true);
    expect(result.current.pullDistance).toBe(64);

    act(() => result.current.handlers.onTouchStart(touch(0)));
    expect(result.current.isDragging).toBe(false);

    await act(async () => {
      finish();
      await done;
    });
    expect(result.current.refreshing).toBe(false);
    expect(result.current.pullDistance).toBe(0);
  });

  it("snaps back on short or upward pulls", async () => {
    const onRefresh = vi.fn();
    const { result } = renderHook(() => usePullToRefresh<HTMLDivElement>({ onRefresh }));

    act(() => result.current.handlers.onTouchStart(touch(100)));
    act(() => result.current.handlers.onTouchMove(touch(50)));
    expect(result.current.pullDistance).toBe(0);
    act(() => result.current.handlers.onTouchMove(touch(150)));
    await act(() => result.current.handlers.onTouchEnd());

    expect(result.current.pullDistance).toBe(0);
    expect(onRefresh).not.toHaveBeenCalled();
  });

  it("ignores gestures when disabled or scrolled", async () => {
    const onRefresh = vi.fn();
    const disabled = renderHook(() => usePullToRefresh<HTMLDivElement>({ onRefresh, disabled: true }));
    act(() => disabled.result.current.handlers.onTouchStart(touch(0)));
    act(() => disabled.result.current.handlers.onTouchMove(touch(300)));
    await act(() => disabled.result.current.handlers.onTouchEnd());
    expect(disabled.result.current.pullDistance).toBe(0);

    const scrolled = renderHook(() => usePullToRefresh<HTMLDivElement>({ onRefresh }));
    scrolled.result.current.containerRef.current = { scrollTop: 20 } as HTMLDivElement;
    act(() => scrolled.result.current.handlers.onTouchStart(touch(0)));
    expect(scrolled.result.current.isDragging).toBe(false);
    expect(onRefresh).not.toHaveBeenCalled();
  });
});

describe("usePushSubscription", () => {
  const flags = { nearbyEnabled: true, climaticEnabled: true, civilDefenseEnabled: true };
  const grant = (permission: string) =>
    Object.defineProperty(window, "Notification", { configurable: true, value: { permission } });

  it("does nothing without support or permission", async () => {
    mocks.push.isPushSupported.mockReturnValue(false);
    const { result } = renderHook(() => usePushSubscription());
    await result.current.syncEnabled(flags);
    await result.current.disableAll();

    mocks.push.isPushSupported.mockReturnValue(true);
    grant("denied");
    await result.current.syncEnabled(flags);

    expect(mocks.push.getExistingSubscription).not.toHaveBeenCalled();
  });

  it("creates a subscription and registers it", async () => {
    mocks.push.isPushSupported.mockReturnValue(true);
    grant("granted");
    mocks.push.getExistingSubscription.mockResolvedValue(null);
    mocks.pushClient.getVapidPublicKey.mockResolvedValue("key");
    mocks.push.subscribe.mockResolvedValue({ endpoint: "e" });
    mocks.push.toServerPayload.mockReturnValue({ endpoint: "e" });
    const { result } = renderHook(() => usePushSubscription());

    await result.current.syncEnabled(flags);

    expect(mocks.push.subscribe).toHaveBeenCalledWith("key");
    expect(mocks.pushClient.upsertSubscription).toHaveBeenCalledWith({ endpoint: "e" });
  });

  it("updates an existing subscription and skips incomplete ones", async () => {
    mocks.push.isPushSupported.mockReturnValue(true);
    grant("granted");
    mocks.push.getExistingSubscription.mockResolvedValue({ endpoint: "e" });
    mocks.push.toServerPayload.mockReturnValueOnce({ endpoint: "e" }).mockReturnValueOnce(null);
    const { result } = renderHook(() => usePushSubscription());

    await result.current.syncEnabled(flags);
    await result.current.syncEnabled(flags);

    expect(mocks.pushClient.updateSubscription).toHaveBeenCalledTimes(1);
  });

  it("stops when the browser refuses to subscribe", async () => {
    mocks.push.isPushSupported.mockReturnValue(true);
    grant("granted");
    mocks.push.getExistingSubscription.mockResolvedValue(null);
    mocks.push.subscribe.mockResolvedValue(null);
    const { result } = renderHook(() => usePushSubscription());

    await result.current.syncEnabled(flags);

    expect(mocks.push.toServerPayload).not.toHaveBeenCalled();
  });

  it("disables everything", async () => {
    mocks.push.isPushSupported.mockReturnValue(true);
    mocks.push.getExistingSubscription.mockResolvedValueOnce({ endpoint: "e" }).mockResolvedValueOnce(null);
    const { result } = renderHook(() => usePushSubscription());

    await result.current.disableAll();
    await result.current.disableAll();

    expect(mocks.pushClient.deleteSubscription).toHaveBeenCalledTimes(1);
    expect(mocks.push.unsubscribe).toHaveBeenCalledTimes(2);
  });
});

describe("usePwaInstall", () => {
  function stubStandalone(matches: boolean) {
    window.matchMedia = vi.fn().mockReturnValue({ matches }) as unknown as typeof window.matchMedia;
  }

  function promptEvent(outcome: "accepted" | "dismissed") {
    const event = new Event("beforeinstallprompt") as Event & {
      prompt: () => Promise<void>;
      userChoice: Promise<{ outcome: string }>;
    };
    event.prompt = vi.fn().mockResolvedValue(undefined);
    event.userChoice = Promise.resolve({ outcome });
    return event;
  }

  it("reports installed apps", () => {
    stubStandalone(true);
    expect(renderHook(() => usePwaInstall()).result.current.state).toBe("installed");
  });

  it("offers manual install on iOS", () => {
    stubStandalone(false);
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("iPhone");
    expect(renderHook(() => usePwaInstall()).result.current.state).toBe("ios-manual");
    vi.restoreAllMocks();
  });

  it("prompts when the browser allows it", async () => {
    stubStandalone(false);
    const { result } = renderHook(() => usePwaInstall());
    expect(result.current.state).toBe("unavailable");
    await act(() => result.current.promptInstall());

    act(() => {
      window.dispatchEvent(promptEvent("dismissed"));
    });
    expect(result.current.state).toBe("installable");
    await act(() => result.current.promptInstall());
    expect(result.current.state).toBe("unavailable");

    act(() => {
      window.dispatchEvent(promptEvent("accepted"));
    });
    await act(() => result.current.promptInstall());
    expect(result.current.state).toBe("installed");
  });

  it("marks the app installed when the browser says so", () => {
    stubStandalone(false);
    const { result } = renderHook(() => usePwaInstall());

    act(() => {
      window.dispatchEvent(new Event("appinstalled"));
    });

    expect(result.current.state).toBe("installed");
  });
});

describe("useReverseGeocode", () => {
  it("formats street and neighborhood and caches the result", async () => {
    const fetchMock = mockFetch(jsonResponse({ address: { road: "Rua XV", suburb: "Centro" } }));
    const location = { lat: -26.1, lng: -48.1 };

    const first = renderHook(() => useReverseGeocode(location));
    await waitFor(() => expect(first.result.current.address).toBe("Rua XV, Centro"));
    expect(first.result.current.loading).toBe(false);

    const second = renderHook(() => useReverseGeocode(location));
    expect(second.result.current.address).toBe("Rua XV, Centro");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    [{ address: { neighbourhood: "Bairro" } }, "Bairro"],
    [{ address: { city_district: "Distrito" } }, "Distrito"],
    [{ address: { city: "Joinville" } }, "Joinville"],
    [{ address: { town: "Vila" } }, "Vila"],
    [{ address: { village: "Aldeia" } }, "Aldeia"],
    [{ address: {} }, "Local não identificado"],
    [{}, "Local não identificado"],
  ])("formats %j as %s", async (body, label) => {
    mockFetch(jsonResponse(body));
    const lat = Math.random();

    const { result } = renderHook(() => useReverseGeocode({ lat, lng: lat }));

    await waitFor(() => expect(result.current.address).toBe(label));
  });

  it("falls back on errors and clears without a location", async () => {
    mockFetch(textResponse("", 500));
    const { result, rerender } = renderHook(({ location }) => useReverseGeocode(location), {
      initialProps: { location: { lat: -26.9, lng: -48.9 } as { lat: number; lng: number } | null },
    });
    await waitFor(() => expect(result.current.address).toBe("Local não identificado"));

    rerender({ location: null });
    expect(result.current.address).toBeNull();
  });

  it("ignores responses for a location that is no longer shown", async () => {
    let resolveFetch: (value: Response) => void = () => {};
    let rejectFetch: (error: Error) => void = () => {};
    const fetchMock = vi
      .fn()
      .mockReturnValueOnce(new Promise((resolve) => (resolveFetch = resolve)))
      .mockReturnValueOnce(new Promise((_, reject) => (rejectFetch = reject)));
    vi.stubGlobal("fetch", fetchMock);

    const { result, rerender } = renderHook(({ location }) => useReverseGeocode(location), {
      initialProps: { location: { lat: 1.11, lng: 1.11 } as { lat: number; lng: number } | null },
    });
    rerender({ location: { lat: 2.22, lng: 2.22 } });
    rerender({ location: null });

    await act(async () => {
      resolveFetch(jsonResponse({ address: { road: "Late" } }));
      rejectFetch(new Error("late"));
    });

    expect(result.current.address).toBeNull();
  });
});
