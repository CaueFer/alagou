import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAlerts } from "@/hooks/useAlerts";
import { useAuth } from "@/hooks/useAuth";
import { useConfirmation } from "@/hooks/useConfirmation";
import { useRecentAlerts } from "@/hooks/useRecentAlerts";
import { useWeather } from "@/hooks/useWeather";
import { useZones } from "@/hooks/useZones";
import { usePresenceHeartbeat } from "@/hooks/usePresenceHeartbeat";
import type { Alert } from "@/types/alert";

const api = vi.hoisted(() => ({
  alertClient: { listActive: vi.fn(), confirm: vi.fn(), reportClear: vi.fn() },
  authClient: {
    getSession: vi.fn(),
    login: vi.fn(),
    register: vi.fn(),
    loginWithGoogle: vi.fn(),
    logout: vi.fn(),
  },
  recentAlertsClient: { listRecent: vi.fn() },
  weatherClient: { getCurrent: vi.fn() },
  zoneClient: { list: vi.fn() },
  presenceClient: { sendHeartbeat: vi.fn() },
}));

vi.mock("@/api", () => api);

const alert = (id: string, confirmationCount = 0) => ({ id, confirmationCount }) as Alert;

beforeEach(() => {
  vi.clearAllMocks();
});

describe("useAlerts", () => {
  it("loads, polls and edits the alert list", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    api.alertClient.listActive.mockResolvedValueOnce([alert("1"), alert("2")]).mockRejectedValueOnce(new Error("x"));

    const { result, unmount } = renderHook(() => useAlerts());
    expect(result.current.status).toBe("loading");
    await waitFor(() => expect(result.current.status).toBe("ready"));

    act(() => {
      result.current.updateAlert(alert("1", 5));
      result.current.removeAlert("2");
      result.current.addAlert(alert("3"));
    });
    expect(result.current.alerts).toEqual([alert("1", 5), alert("3")]);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(result.current.status).toBe("error");
    unmount();
    vi.useRealTimers();
  });
});

describe("useRecentAlerts", () => {
  it("reports ready and error states", async () => {
    api.recentAlertsClient.listRecent.mockResolvedValueOnce([{ id: "a" }]).mockRejectedValueOnce(new Error("x"));

    const { result } = renderHook(() => useRecentAlerts());
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current.alerts).toEqual([{ id: "a" }]);

    await act(() => result.current.refetch());
    expect(result.current.status).toBe("error");
  });
});

describe("useAuth", () => {
  const session = { token: "t", user: { id: "1", name: "Ana" } };

  it("starts from the stored session and logs out", async () => {
    api.authClient.getSession.mockReturnValue(session);
    const { result } = renderHook(() => useAuth());
    expect(result.current.isAuthenticated).toBe(true);

    await act(() => result.current.logout());
    expect(result.current.user).toBeNull();
  });

  it.each([
    ["login", "Não foi possível entrar."],
    ["register", "Não foi possível criar a conta."],
    ["loginWithGoogle", "Não foi possível entrar com o Google."],
  ] as const)("%s stores the user or the error", async (method, fallback) => {
    api.authClient.getSession.mockReturnValue(null);
    api.authClient[method]
      .mockResolvedValueOnce(session)
      .mockRejectedValueOnce(new Error("Credenciais inválidas"))
      .mockRejectedValueOnce("boom");
    const { result } = renderHook(() => useAuth());
    const call = (arg: never) => (result.current[method] as (value: never) => Promise<void>)(arg);

    await act(() => call({ email: "a", password: "b" } as never));
    expect(result.current.user).toEqual(session.user);

    await act(async () => {
      await expect(call("x" as never)).rejects.toThrow("Credenciais inválidas");
    });
    expect(result.current.error).toBe("Credenciais inválidas");

    await act(async () => {
      await expect(call("x" as never)).rejects.toBe("boom");
    });
    expect(result.current.error).toBe(fallback);
    expect(result.current.status).toBe("idle");
  });
});

describe("useConfirmation", () => {
  it("tracks the pending action", async () => {
    let resolveConfirm: (value: Alert) => void = () => {};
    api.alertClient.confirm.mockReturnValue(new Promise((resolve) => (resolveConfirm = resolve)));
    api.alertClient.reportClear.mockResolvedValue({ alert: null, removed: true });
    const { result } = renderHook(() => useConfirmation());

    let confirmed: Promise<Alert> = Promise.resolve(alert("0"));
    act(() => {
      confirmed = result.current.confirm("1");
    });
    expect(result.current.pendingAction).toBe("confirm");
    await act(async () => {
      resolveConfirm(alert("1"));
      await confirmed;
    });
    expect(result.current.pendingAction).toBeNull();

    await act(async () => {
      await expect(result.current.reportClear("1")).resolves.toEqual({ alert: null, removed: true });
    });
    expect(result.current.pendingAction).toBeNull();
  });
});

describe("useWeather and useZones", () => {
  it("skips weather without a location and loads it otherwise", async () => {
    api.weatherClient.getCurrent.mockResolvedValueOnce({ temperature: 20 }).mockRejectedValueOnce(new Error("x"));
    const { result, rerender } = renderHook(({ location }) => useWeather(location), {
      initialProps: { location: null as { lat: number; lng: number } | null },
    });
    expect(result.current.status).toBe("idle");

    rerender({ location: { lat: 1, lng: 2 } });
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current.weather).toEqual({ temperature: 20 });

    rerender({ location: { lat: 3, lng: 4 } });
    await waitFor(() => expect(result.current.status).toBe("error"));
  });

  it("ignores weather responses that arrive after the location changed", async () => {
    let rejectFirst: (error: Error) => void = () => {};
    let resolveFirst: (value: unknown) => void = () => {};
    api.weatherClient.getCurrent
      .mockReturnValueOnce(new Promise((resolve) => (resolveFirst = resolve)))
      .mockReturnValueOnce(new Promise((_, reject) => (rejectFirst = reject)))
      .mockResolvedValueOnce({ temperature: 30 });
    const { result, rerender } = renderHook(({ location }) => useWeather(location), {
      initialProps: { location: { lat: 1, lng: 1 } },
    });
    rerender({ location: { lat: 2, lng: 2 } });
    rerender({ location: { lat: 3, lng: 3 } });

    await act(async () => {
      resolveFirst({ temperature: 10 });
      rejectFirst(new Error("late"));
    });
    await waitFor(() => expect(result.current.weather).toEqual({ temperature: 30 }));
    expect(result.current.status).toBe("ready");
  });

  it("loads zones and handles failures and late responses", async () => {
    api.zoneClient.list.mockResolvedValueOnce([{ id: "centro" }]).mockRejectedValueOnce(new Error("x"));
    const ok = renderHook(() => useZones());
    await waitFor(() => expect(ok.result.current.status).toBe("ready"));
    expect(ok.result.current.zones).toEqual([{ id: "centro" }]);

    const failing = renderHook(() => useZones());
    await waitFor(() => expect(failing.result.current.status).toBe("error"));

    let resolveLate: (value: unknown) => void = () => {};
    let rejectLate: (error: Error) => void = () => {};
    api.zoneClient.list
      .mockReturnValueOnce(new Promise((resolve) => (resolveLate = resolve)))
      .mockReturnValueOnce(new Promise((_, reject) => (rejectLate = reject)));
    const late = renderHook(() => useZones());
    const lateFailure = renderHook(() => useZones());
    late.unmount();
    lateFailure.unmount();
    await act(async () => {
      resolveLate([]);
      rejectLate(new Error("late"));
    });
    expect(late.result.current.status).toBe("loading");
  });
});

describe("usePresenceHeartbeat", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("pings now, on an interval and when the page becomes visible", async () => {
    vi.useFakeTimers();
    api.presenceClient.sendHeartbeat.mockResolvedValueOnce({}).mockRejectedValue(new Error("offline"));
    const { unmount } = renderHook(() => usePresenceHeartbeat());
    expect(api.presenceClient.sendHeartbeat).toHaveBeenCalledTimes(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(api.presenceClient.sendHeartbeat).toHaveBeenCalledTimes(2);

    vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    expect(api.presenceClient.sendHeartbeat).toHaveBeenCalledTimes(2);
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    document.dispatchEvent(new Event("visibilitychange"));
    expect(api.presenceClient.sendHeartbeat).toHaveBeenCalledTimes(3);

    unmount();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(api.presenceClient.sendHeartbeat).toHaveBeenCalledTimes(3);
  });
});
