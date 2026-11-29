import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CameraCard } from "@/components/cameras/CameraCard";
import { CameraList } from "@/components/cameras/CameraList";
import { CameraPlayer } from "@/components/cameras/CameraPlayer";
import type { Camera } from "@/types/camera";

const player = vi.hoisted(() => ({ status: "connecting", retry: vi.fn() }));

vi.mock("@/hooks/useHlsPlayer", () => ({
  useHlsPlayer: () => ({ videoRef: { current: null }, status: player.status, retry: player.retry }),
}));

const camera = (id: string, name: string): Camera => ({
  id,
  name,
  streamUrl: `https://cam/${id}.m3u8`,
  lat: -26.3,
  lng: -48.84,
});

function stubOrientation(lock: () => Promise<void>, unlock: () => void) {
  Object.defineProperty(window.screen, "orientation", { configurable: true, value: { lock, unlock } });
}

afterEach(() => {
  vi.clearAllMocks();
  player.status = "connecting";
  Object.defineProperty(window.screen, "orientation", { configurable: true, value: undefined });
});

describe("CameraCard and CameraList", () => {
  it("shows every card status", () => {
    const cam = camera("a", "Centro: Terminal");
    const { rerender } = render(<CameraCard camera={cam} locked={false} unavailable={false} active={false} onSelect={vi.fn()} />);
    expect(screen.getByText("Ao vivo")).toBeInTheDocument();
    expect(screen.getByText("Terminal")).toBeInTheDocument();

    rerender(<CameraCard camera={cam} locked={false} unavailable={false} active onSelect={vi.fn()} />);
    expect(screen.getByText("Assistindo agora")).toBeInTheDocument();
    expect(screen.getByRole("button")).toHaveAttribute("aria-current", "true");

    rerender(<CameraCard camera={cam} locked unavailable={false} active={false} onSelect={vi.fn()} />);
    expect(screen.getByText("Sem conexão")).toBeInTheDocument();

    rerender(<CameraCard camera={cam} locked={false} unavailable active={false} onSelect={vi.fn()} />);
    expect(screen.getByText("Temporariamente indisponível")).toBeInTheDocument();
    expect(screen.getByRole("button")).toBeDisabled();
  });

  it("groups cameras by region, shows skeletons and selects", async () => {
    const onSelect = vi.fn();
    const cams = [camera("a", "Centro: A"), camera("b", "Sul: B"), camera("c", "Centro: C")];
    const { rerender, container } = render(
      <CameraList cameras={[]} locked={false} loading unavailableIds={new Set()} selectedCameraId={null} onSelect={onSelect} />,
    );
    expect(container.querySelectorAll(".animate-pulse")).toHaveLength(5);

    rerender(
      <CameraList cameras={cams} locked={false} loading unavailableIds={new Set(["b"])} selectedCameraId="c" onSelect={onSelect} />,
    );
    expect(screen.getAllByRole("heading").map((h) => h.textContent)).toEqual(["Centro", "Sul"]);
    await userEvent.click(screen.getByText("A"));
    expect(onSelect).toHaveBeenCalledWith(cams[0]);
  });
});

describe("CameraPlayer", () => {
  it("shows the empty stage while loading or without cameras", () => {
    const { rerender, container } = render(<CameraPlayer camera={null} loading />);
    expect(container.querySelector(".animate-spin")).not.toBeNull();

    rerender(<CameraPlayer camera={null} loading={false} />);
    expect(screen.getByText("Nenhuma câmera disponível")).toBeInTheDocument();

    rerender(<CameraPlayer camera={null} loading={false} fullscreen />);
    expect(container).toBeEmptyDOMElement();
  });

  it("connects, reloads and expands inline", async () => {
    const onExpand = vi.fn();
    const { rerender, container } = render(<CameraPlayer camera={camera("a", "A")} loading={false} onExpand={onExpand} />);
    expect(screen.getByText("Conectando")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Recarregar câmera" }));
    expect(player.retry).toHaveBeenCalled();
    const icon = container.querySelector("button[aria-label='Recarregar câmera'] svg")!;
    act(() => {
      icon.dispatchEvent(new Event("animationiteration", { bubbles: true }));
    });

    await userEvent.click(screen.getByRole("button", { name: "Tela cheia em paisagem" }));
    expect(onExpand).toHaveBeenCalled();

    player.status = "live";
    rerender(<CameraPlayer camera={camera("a", "A")} loading={false} />);
    expect(screen.getByText("Ao vivo")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Tela cheia em paisagem" })).toBeNull();
  });

  it("reports errors and lets the user retry", async () => {
    player.status = "error";
    const onError = vi.fn();
    render(<CameraPlayer camera={camera("a", "A")} loading={false} onError={onError} />);

    expect(onError).toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(player.retry).toHaveBeenCalled();
  });

  it("runs fullscreen with landscape lock and escape to close", async () => {
    const lock = vi.fn().mockResolvedValue(undefined);
    const unlock = vi.fn();
    stubOrientation(lock, unlock);
    const onClose = vi.fn();

    const { unmount } = render(
      <CameraPlayer camera={camera("a", "Centro: A")} loading={false} fullscreen autoLandscape onClose={onClose} />,
    );

    expect(lock).toHaveBeenCalledWith("landscape");
    expect(screen.getByText("Centro: A")).toBeInTheDocument();
    await userEvent.keyboard("{Enter}");
    await userEvent.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole("button", { name: "Fechar" }));
    await userEvent.click(screen.getByRole("button", { name: "Girar para paisagem" }));
    expect(lock).toHaveBeenCalledTimes(2);

    unmount();
    expect(unlock).toHaveBeenCalled();
  });

  it("tolerates browsers that refuse orientation changes", () => {
    stubOrientation(
      vi.fn().mockRejectedValue(new Error("not allowed")),
      vi.fn(() => {
        throw new Error("not allowed");
      }),
    );

    const { unmount } = render(<CameraPlayer camera={camera("a", "A")} loading={false} fullscreen autoLandscape />);

    expect(() => unmount()).not.toThrow();
  });
});
