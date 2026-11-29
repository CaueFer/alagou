import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

if (typeof window !== "undefined") {
  if (!window.matchMedia) {
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })) as unknown as typeof window.matchMedia;
  }

  class ResizeObserverStub {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  window.ResizeObserver ??= ResizeObserverStub as unknown as typeof ResizeObserver;

  if (!window.PointerEvent) {
    class PointerEventStub extends MouseEvent {
      pointerType: string;
      pointerId: number;
      constructor(type: string, init: PointerEventInit = {}) {
        super(type, init);
        this.pointerType = init.pointerType ?? "";
        this.pointerId = init.pointerId ?? 0;
      }
    }
    window.PointerEvent = PointerEventStub as unknown as typeof PointerEvent;
  }
  Element.prototype.setPointerCapture ??= vi.fn();
  Element.prototype.releasePointerCapture ??= vi.fn();
  Element.prototype.hasPointerCapture ??= vi.fn(() => false);

  // vaul reads the computed transform and jsdom leaves it empty, so it falls through to an undefined vendor property.
  const originalGetComputedStyle = window.getComputedStyle.bind(window);
  window.getComputedStyle = ((element: Element, pseudo?: string | null) => {
    const style = originalGetComputedStyle(element, pseudo);
    if (!style.transform) {
      Object.defineProperty(style, "transform", { configurable: true, value: "none" });
    }
    return style;
  }) as typeof window.getComputedStyle;

  Element.prototype.scrollTo ??=vi.fn() as unknown as typeof Element.prototype.scrollTo;
  Element.prototype.scrollIntoView ??= vi.fn();
  URL.createObjectURL ??= vi.fn(() => "blob:preview");
  URL.revokeObjectURL ??= vi.fn();
}

afterEach(() => {
  cleanup();
  if (typeof localStorage !== "undefined") {
    localStorage.clear();
  }
});
