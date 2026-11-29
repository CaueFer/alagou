import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useGeolocation } from "@/hooks/useGeolocation";
import { useNotificationPermission } from "@/hooks/useNotificationPermission";
import { useOnlineStatus } from "@/hooks/useOnlineStatus";

function setGeolocation(value: unknown) {
  if (value === undefined) {
    delete (navigator as unknown as Record<string, unknown>).geolocation;
    return;
  }
  Object.defineProperty(navigator, "geolocation", { configurable: true, value });
}

afterEach(() => {
  setGeolocation(undefined);
  delete (window as unknown as Record<string, unknown>).Notification;
  delete (navigator as unknown as Record<string, unknown>).permissions;
});

describe("useGeolocation", () => {
  it("resolves the current position when enabled", async () => {
    setGeolocation({
      getCurrentPosition: (success: PositionCallback) =>
        success({ coords: { latitude: -26.3, longitude: -48.8 } } as GeolocationPosition),
    });

    const { result } = renderHook(() => useGeolocation(true));

    await waitFor(() => expect(result.current.position).toEqual({ lat: -26.3, lng: -48.8 }));
    expect(result.current.loading).toBe(false);
  });

  it("reports errors and stays idle when disabled", async () => {
    setGeolocation({
      getCurrentPosition: (_: PositionCallback, failure: PositionErrorCallback) =>
        failure({} as GeolocationPositionError),
    });

    const { result } = renderHook(() => useGeolocation(false));
    expect(result.current.loading).toBe(false);

    let resolved: unknown = "pending";
    await act(async () => {
      resolved = await result.current.refresh();
    });
    expect(resolved).toBeNull();
    expect(result.current.error).toContain("Não foi possível obter sua localização");
  });

  it("explains when geolocation is unsupported", async () => {
    const { result } = renderHook(() => useGeolocation(true));

    await waitFor(() => expect(result.current.error).toContain("não suportada"));
    expect(result.current.loading).toBe(false);
  });
});

describe("useNotificationPermission", () => {
  it("is unsupported without the Notification API", async () => {
    const { result } = renderHook(() => useNotificationPermission());

    expect(result.current.permission).toBe("unsupported");
    await expect(result.current.request()).resolves.toBe("unsupported");
  });

  it("follows permission changes and requests", async () => {
    const listeners: Array<() => void> = [];
    const status = {
      addEventListener: vi.fn((_: string, listener: () => void) => listeners.push(listener)),
      removeEventListener: vi.fn(),
    };
    const notification = { permission: "default", requestPermission: vi.fn().mockResolvedValue("granted") };
    Object.defineProperty(window, "Notification", { configurable: true, value: notification });
    Object.defineProperty(navigator, "permissions", {
      configurable: true,
      value: { query: vi.fn().mockResolvedValue(status) },
    });

    const { result, unmount } = renderHook(() => useNotificationPermission());
    expect(result.current.permission).toBe("default");
    await waitFor(() => expect(listeners).toHaveLength(1));

    notification.permission = "denied";
    act(() => listeners[0]());
    expect(result.current.permission).toBe("denied");

    await act(async () => {
      await expect(result.current.request()).resolves.toBe("granted");
    });
    expect(result.current.permission).toBe("granted");

    unmount();
    expect(status.removeEventListener).toHaveBeenCalledWith("change", expect.any(Function));
  });

  it("tolerates a rejected permissions query", async () => {
    Object.defineProperty(window, "Notification", { configurable: true, value: { permission: "granted" } });
    const query = vi.fn().mockRejectedValue(new Error("unsupported"));
    Object.defineProperty(navigator, "permissions", { configurable: true, value: { query } });

    const { result, unmount } = renderHook(() => useNotificationPermission());

    await waitFor(() => expect(query).toHaveBeenCalled());
    expect(result.current.permission).toBe("granted");
    unmount();
  });
});

describe("useOnlineStatus", () => {
  it("tracks online and offline events", () => {
    const { result } = renderHook(() => useOnlineStatus());
    expect(result.current).toBe(true);

    act(() => {
      window.dispatchEvent(new Event("offline"));
    });
    expect(result.current).toBe(false);

    act(() => {
      window.dispatchEvent(new Event("online"));
    });
    expect(result.current).toBe(true);
  });
});
