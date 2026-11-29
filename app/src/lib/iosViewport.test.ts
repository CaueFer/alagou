import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const IPHONE_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)";

function stubNavigator(userAgent: string, platform = "iPhone", maxTouchPoints = 5) {
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue(userAgent);
  vi.spyOn(navigator, "platform", "get").mockReturnValue(platform);
  Object.defineProperty(navigator, "maxTouchPoints", { configurable: true, value: maxTouchPoints });
}

function stubStandalone(standalone: boolean) {
  window.matchMedia = vi.fn().mockReturnValue({ matches: standalone }) as unknown as typeof window.matchMedia;
}

const registered: Array<[EventTarget, string, EventListenerOrEventListenerObject, unknown]> = [];

function trackListeners(target: EventTarget) {
  const original = target.addEventListener.bind(target);
  vi.spyOn(target, "addEventListener").mockImplementation((type, listener, options) => {
    registered.push([target, type, listener!, options]);
    original(type, listener, options);
  });
}

async function install() {
  trackListeners(window);
  trackListeners(document);
  vi.resetModules();
  const { installIOSViewportFix } = await import("@/lib/iosViewport");
  installIOSViewportFix();
}

function setInnerHeight(height: number) {
  Object.defineProperty(window, "innerHeight", { configurable: true, value: height });
}

describe("installIOSViewportFix", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    document.documentElement.className = "";
    document.documentElement.style.removeProperty("--app-height");
    setInnerHeight(800);
  });

  afterEach(() => {
    for (const [target, type, listener, options] of registered.splice(0)) {
      target.removeEventListener(type, listener, options as EventListenerOptions);
    }
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("does nothing outside iOS", async () => {
    stubNavigator("Mozilla/5.0 (X11; Linux x86_64)", "Linux x86_64", 0);
    stubStandalone(false);

    await install();

    expect(document.documentElement.classList.contains("ios")).toBe(false);
  });

  it("detects iPadOS reporting itself as a Mac", async () => {
    stubNavigator("Mozilla/5.0 (Macintosh)", "MacIntel", 5);
    stubStandalone(false);

    await install();

    expect(document.documentElement.classList.contains("ios")).toBe(true);
  });

  it("syncs the app height in the browser and resets scroll", async () => {
    stubNavigator(IPHONE_UA);
    stubStandalone(false);
    const scrollTo = vi.fn();
    window.scrollTo = scrollTo as unknown as typeof window.scrollTo;
    Object.defineProperty(window, "scrollY", { configurable: true, value: 30 });
    const resized = vi.fn();
    window.addEventListener("resize", resized);

    await install();

    expect(document.documentElement.style.getPropertyValue("--app-height")).toBe("800px");
    expect(scrollTo).toHaveBeenCalledWith(0, 0);
    expect(resized).toHaveBeenCalled();

    Object.defineProperty(window, "scrollY", { configurable: true, value: 0 });
    setInnerHeight(600);
    window.dispatchEvent(new Event("orientationchange"));
    vi.advanceTimersByTime(600);
    expect(document.documentElement.style.getPropertyValue("--app-height")).toBe("600px");
    window.removeEventListener("resize", resized);
  });

  it("keeps the tallest height in standalone mode", async () => {
    stubNavigator(IPHONE_UA);
    stubStandalone(true);
    Object.defineProperty(window, "scrollY", { configurable: true, value: 0 });

    await install();
    setInnerHeight(500);
    window.dispatchEvent(new Event("resize"));

    expect(document.documentElement.style.getPropertyValue("--app-height")).toBe("800px");
  });

  it("ignores transient viewports while typing or zoomed", async () => {
    stubNavigator(IPHONE_UA);
    stubStandalone(false);
    Object.defineProperty(window, "scrollY", { configurable: true, value: 0 });
    await install();

    const input = document.createElement("input");
    document.body.appendChild(input);
    input.focus();
    setInnerHeight(400);
    window.dispatchEvent(new Event("resize"));
    expect(document.documentElement.style.getPropertyValue("--app-height")).toBe("800px");
    setInnerHeight(800);
    input.blur();
    input.remove();

    Object.defineProperty(window, "visualViewport", {
      configurable: true,
      value: { scale: 2, addEventListener: vi.fn() },
    });
    setInnerHeight(300);
    window.dispatchEvent(new Event("resize"));
    expect(document.documentElement.style.getPropertyValue("--app-height")).toBe("800px");
    Object.defineProperty(window, "visualViewport", { configurable: true, value: undefined });
  });
});
