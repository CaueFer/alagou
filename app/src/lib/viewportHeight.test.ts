import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const registered: Array<[EventTarget, string, EventListenerOrEventListenerObject, unknown]> = [];

function trackListeners(target: EventTarget) {
  const original = target.addEventListener.bind(target);
  vi.spyOn(target, "addEventListener").mockImplementation((type, listener, options) => {
    registered.push([target, type, listener!, options]);
    original(type, listener, options);
  });
}

function stubStandalone(standalone: boolean) {
  window.matchMedia = vi.fn().mockReturnValue({ matches: standalone }) as unknown as typeof window.matchMedia;
}

function setInnerHeight(height: number) {
  Object.defineProperty(window, "innerHeight", { configurable: true, value: height });
}

function setVisualViewport(value: { height?: number; scale?: number } | undefined) {
  Object.defineProperty(window, "visualViewport", {
    configurable: true,
    value: value === undefined ? undefined : { addEventListener: vi.fn(), ...value },
  });
}

function setScroll(y: number) {
  Object.defineProperty(window, "scrollY", { configurable: true, value: y });
}

const appHeight = () => document.documentElement.style.getPropertyValue("--app-height");

async function install() {
  trackListeners(window);
  trackListeners(document);
  vi.resetModules();
  const { installViewportHeightSync } = await import("@/lib/viewportHeight");
  installViewportHeightSync();
}

describe("installViewportHeightSync", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    document.documentElement.style.removeProperty("--app-height");
    setInnerHeight(800);
    setVisualViewport(undefined);
    setScroll(0);
    stubStandalone(false);
  });

  afterEach(() => {
    for (const [target, type, listener, options] of registered.splice(0)) {
      target.removeEventListener(type, listener, options as EventListenerOptions);
    }
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("uses the inner height without a visual viewport and resets scroll", async () => {
    const scrollTo = vi.fn();
    window.scrollTo = scrollTo as unknown as typeof window.scrollTo;
    setScroll(30);
    const resized = vi.fn();
    window.addEventListener("resize", resized);

    await install();

    expect(appHeight()).toBe("800px");
    expect(scrollTo).toHaveBeenCalledWith(0, 0);
    expect(resized).toHaveBeenCalled();
    window.removeEventListener("resize", resized);
  });

  it("prefers a smaller visual viewport height and resyncs after settling", async () => {
    setVisualViewport({ height: 700.6 });

    await install();
    expect(appHeight()).toBe("700px");

    setVisualViewport({ height: 650 });
    window.dispatchEvent(new Event("orientationchange"));
    vi.advanceTimersByTime(600);
    expect(appHeight()).toBe("650px");
  });

  it("keeps the tallest height in standalone mode", async () => {
    stubStandalone(true);

    await install();
    setInnerHeight(500);
    window.dispatchEvent(new Event("resize"));

    expect(appHeight()).toBe("800px");
  });

  it("ignores zero heights", async () => {
    setInnerHeight(0);

    await install();

    expect(appHeight()).toBe("");
  });

  it("ignores transient viewports while typing or zoomed", async () => {
    await install();

    const input = document.createElement("input");
    document.body.appendChild(input);
    input.focus();
    setInnerHeight(400);
    window.dispatchEvent(new Event("resize"));
    expect(appHeight()).toBe("800px");
    setInnerHeight(800);
    input.blur();
    input.remove();

    setVisualViewport({ scale: 2, height: 300 });
    window.dispatchEvent(new Event("resize"));
    expect(appHeight()).toBe("800px");
  });
});
