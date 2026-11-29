import { describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  render: vi.fn(),
  createRoot: vi.fn(),
  registerSW: vi.fn(),
  installIOSViewportFix: vi.fn(),
}));

vi.mock("react-dom/client", () => ({ createRoot: m.createRoot }));
vi.mock("virtual:pwa-register", () => ({ registerSW: m.registerSW }));
vi.mock("./lib/iosViewport", () => ({ installIOSViewportFix: m.installIOSViewportFix }));
vi.mock("./App.tsx", () => ({ default: () => null }));

describe("main entry", () => {
  it("installs the viewport fix, registers the service worker and mounts the app", async () => {
    m.createRoot.mockReturnValue({ render: m.render });
    document.body.innerHTML = '<div id="root"></div>';

    await import("./main");

    expect(m.installIOSViewportFix).toHaveBeenCalled();
    expect(m.registerSW).toHaveBeenCalledWith({ immediate: true });
    expect(m.createRoot).toHaveBeenCalledWith(document.getElementById("root"));
    expect(m.render).toHaveBeenCalled();
  });
});
