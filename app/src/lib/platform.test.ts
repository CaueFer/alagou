import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isFarFromJoinville } from "@/lib/geo";
import { JOINVILLE_CENTER } from "@/lib/constants";
import {
  getExistingSubscription,
  isPushSupported,
  subscribe,
  toServerPayload,
  unsubscribe,
  urlBase64ToUint8Array,
} from "@/lib/push";

describe("isFarFromJoinville", () => {
  it("compares the distance against the proximity radius", () => {
    expect(isFarFromJoinville(JOINVILLE_CENTER)).toBe(false);
    expect(isFarFromJoinville({ lat: -23.55, lng: -46.63 })).toBe(true);
  });
});

describe("push helpers", () => {
  const pushManager = {
    getSubscription: vi.fn(),
    subscribe: vi.fn(),
  };

  beforeEach(() => {
    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      value: { ready: Promise.resolve({ pushManager }) },
    });
    Object.defineProperty(window, "PushManager", { configurable: true, value: function PushManager() {} });
  });

  afterEach(() => {
    delete (navigator as unknown as Record<string, unknown>).serviceWorker;
    delete (window as unknown as Record<string, unknown>).PushManager;
    vi.clearAllMocks();
  });

  it("decodes url-safe base64 with padding", () => {
    expect(Array.from(urlBase64ToUint8Array("AQID"))).toEqual([1, 2, 3]);
    expect(Array.from(urlBase64ToUint8Array("-_8"))).toEqual([251, 255]);
  });

  it("subscribes, reads and removes the browser subscription", async () => {
    const existing = { unsubscribe: vi.fn() };
    pushManager.getSubscription.mockResolvedValue(existing);
    pushManager.subscribe.mockResolvedValue("created");

    expect(isPushSupported()).toBe(true);
    expect(await getExistingSubscription()).toBe(existing);
    expect(await subscribe("AQID")).toBe("created");
    expect(pushManager.subscribe).toHaveBeenCalledWith(expect.objectContaining({ userVisibleOnly: true }));
    await unsubscribe();
    expect(existing.unsubscribe).toHaveBeenCalled();
  });

  it("is a no-op where push is unsupported", async () => {
    delete (window as unknown as Record<string, unknown>).PushManager;

    expect(isPushSupported()).toBe(false);
    expect(await getExistingSubscription()).toBeNull();
    expect(await subscribe("AQID")).toBeNull();
    await expect(unsubscribe()).resolves.toBeUndefined();
  });

  it("builds the server payload only when keys exist", () => {
    const flags = { nearbyEnabled: true, climaticEnabled: false, civilDefenseEnabled: true };
    const withKeys = {
      endpoint: "https://push",
      toJSON: () => ({ keys: { p256dh: "p", auth: "a" } }),
    } as unknown as PushSubscription;
    const withoutKeys = { endpoint: "https://push", toJSON: () => ({}) } as unknown as PushSubscription;

    expect(toServerPayload(withKeys, flags)).toEqual({
      endpoint: "https://push",
      keys: { p256dh: "p", auth: "a" },
      ...flags,
    });
    expect(toServerPayload(withoutKeys, flags)).toBeNull();
  });
});
