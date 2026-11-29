import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  useAdminAlerts,
  useAdminOverview,
  useAlertTimeline,
  useApiStatus,
  useSchedulerStatuses,
  type AdminAlertFilters,
} from "@/hooks/useAdminData";

const api = vi.hoisted(() => ({
  adminClient: {
    getOverview: vi.fn(),
    listAlerts: vi.fn(),
    getAlertTimeline: vi.fn(),
    listSchedulers: vi.fn(),
    getStatus: vi.fn(),
  },
}));

vi.mock("@/api", () => api);

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ shouldAdvanceTime: true });
});

afterEach(() => {
  vi.useRealTimers();
});

const cases = [
  ["overview", () => useAdminOverview(), api.adminClient.getOverview, "overview"],
  ["timeline", () => useAlertTimeline(7), api.adminClient.getAlertTimeline, "timeline"],
  ["schedulers", () => useSchedulerStatuses(), api.adminClient.listSchedulers, "schedulers"],
  ["status", () => useApiStatus(), api.adminClient.getStatus, "apiStatus"],
] as const;

describe.each(cases)("%s hook", (_name, hook, call, field) => {
  it("loads, polls and reports errors", async () => {
    call.mockResolvedValueOnce({ value: 1 }).mockRejectedValueOnce(new Error("x"));
    const { result, unmount } = renderHook(hook as () => { status: string } & Record<string, unknown>);

    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect((result.current as Record<string, unknown>)[field]).toEqual({ value: 1 });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(result.current.status).toBe("error");
    unmount();
  });
});

describe("disabled admin hooks", () => {
  it("never fetch", () => {
    renderHook(() => useAdminOverview(false));
    renderHook(() => useAlertTimeline(7, false));
    renderHook(() => useSchedulerStatuses(false));
    renderHook(() => useApiStatus(false));
    renderHook(() => useAdminAlerts({ active: null, type: null, severity: null, order: "recent" }, false));

    expect(Object.values(api.adminClient).every((fn) => fn.mock.calls.length === 0)).toBe(true);
  });
});

describe("useAdminAlerts", () => {
  it("translates filters and polls", async () => {
    api.adminClient.listAlerts.mockResolvedValueOnce([{ id: "1" }]).mockRejectedValueOnce(new Error("x"));
    const filters: AdminAlertFilters = { active: true, type: "USER", severity: "SEVERE", order: "old" };

    const { result, unmount } = renderHook(() => useAdminAlerts(filters));

    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(api.adminClient.listAlerts).toHaveBeenCalledWith({
      active: true,
      type: "USER",
      severity: "SEVERE",
      order: "old",
    });
    expect(result.current.alerts).toEqual([{ id: "1" }]);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(result.current.status).toBe("error");
    unmount();
  });

  it("omits empty filters", async () => {
    api.adminClient.listAlerts.mockResolvedValue([]);

    renderHook(() => useAdminAlerts({ active: null, type: null, severity: null, order: "recent" }));

    await waitFor(() =>
      expect(api.adminClient.listAlerts).toHaveBeenCalledWith({
        active: undefined,
        type: undefined,
        severity: undefined,
        order: "recent",
      }),
    );
  });
});
