import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import L from "leaflet";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LocationStep } from "@/components/new-report/LocationStep";
import { NewReportFlow } from "@/components/new-report/NewReportFlow";
import { PhotoStep } from "@/components/new-report/PhotoStep";
import { userAlert } from "@/test/fixtures";
import { dragTarget, mapEvents } from "@/test/reactLeafletMock";

vi.mock("react-leaflet", () => import("@/test/reactLeafletMock"));
vi.mock("maplibre-gl", () => ({ setWorkerUrl: vi.fn() }));
vi.mock("maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url", () => ({ default: "worker.js" }));
vi.mock("@maplibre/maplibre-gl-leaflet", () => ({}));

const geo = vi.hoisted(() => ({ value: { position: null as unknown, loading: false, error: null as string | null } }));
vi.mock("@/hooks/useGeolocation", () => ({ useGeolocation: () => geo.value }));

function fakeControl() {
  const control = { addAttribution: vi.fn(), addTo: vi.fn(), remove: vi.fn() };
  control.addAttribution.mockReturnValue(control);
  return control;
}

beforeEach(() => {
  vi.spyOn(L.control, "zoom").mockImplementation(() => fakeControl() as unknown as L.Control.Zoom);
  vi.spyOn(L.control, "attribution").mockImplementation(() => fakeControl() as unknown as L.Control.Attribution);
  (L as unknown as { maplibreGL: unknown }).maplibreGL = vi.fn(() => ({ addTo: vi.fn(), remove: vi.fn() }));
});

afterEach(() => {
  vi.restoreAllMocks();
  geo.value = { position: null, loading: false, error: null };
});

describe("LocationStep", () => {
  it("uses the detected position and lets the pin be dragged", async () => {
    geo.value = { position: { lat: -26.3, lng: -48.8 }, loading: false, error: null };
    const onChangeLocation = vi.fn();
    render(<LocationStep location={null} severity={null} onChangeLocation={onChangeLocation} />);

    expect(onChangeLocation).toHaveBeenCalledWith({ lat: -26.3, lng: -48.8 });
    expect(screen.getByText(/Arraste o marcador/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "marker-drag" }));
    expect(onChangeLocation).toHaveBeenCalledWith({ lat: -26.31, lng: -48.86 });

    fireEvent.pointerDown(screen.getByTestId("map").parentElement!);
  });

  it("rejects points outside Joinville and snaps the pin back", async () => {
    mapEvents.length = 0;
    const onChangeLocation = vi.fn();
    render(<LocationStep location={{ lat: -26.3, lng: -48.85 }} severity="SEVERE" onChangeLocation={onChangeLocation} />);

    act(() => mapEvents[0].click({ latlng: { lat: -23.55, lng: -46.63 } }));
    expect(screen.getByText(/Só é possível reportar alagamentos dentro de Joinville/)).toBeInTheDocument();
    expect(onChangeLocation).not.toHaveBeenCalled();

    dragTarget.lat = -23.55;
    dragTarget.lng = -46.63;
    await userEvent.click(screen.getByRole("button", { name: "marker-drag" }));
    expect(dragTarget.setLatLng).toHaveBeenCalledWith([-26.3, -48.85]);

    act(() => mapEvents[0].click({ latlng: { lat: -26.3, lng: -48.84 } }));
    expect(onChangeLocation).toHaveBeenCalledWith({ lat: -26.3, lng: -48.84 });
    expect(screen.getByText(/Arraste o marcador/)).toBeInTheDocument();
    dragTarget.lat = -26.31;
    dragTarget.lng = -48.86;
  });

  it("ignores a detected position outside Joinville", () => {
    geo.value = { position: { lat: -23.55, lng: -46.63 }, loading: false, error: null };
    const onChangeLocation = vi.fn();
    render(<LocationStep location={null} severity={null} onChangeLocation={onChangeLocation} />);

    expect(onChangeLocation).not.toHaveBeenCalled();
    expect(screen.getByText(/Só é possível reportar alagamentos dentro de Joinville/)).toBeInTheDocument();
    expect(screen.queryByTestId("marker")).toBeNull();
  });

  it("shows loading and errors without a pin", () => {
    geo.value = { position: null, loading: true, error: null };
    const { rerender } = render(<LocationStep location={null} severity="CRITICAL" onChangeLocation={vi.fn()} />);
    expect(screen.getByText("Obtendo sua localização...")).toBeInTheDocument();
    expect(screen.queryByTestId("marker")).toBeNull();

    geo.value = { position: null, loading: false, error: "Sem GPS" };
    rerender(<LocationStep location={null} severity="CRITICAL" onChangeLocation={vi.fn()} />);
    expect(screen.getByText("Sem GPS")).toBeInTheDocument();
  });
});

describe("PhotoStep", () => {
  it("adds up to three photos and removes them", async () => {
    const onChangePhotos = vi.fn();
    const photo = (name: string) => new File(["x"], name, { type: "image/jpeg" });
    const { container, rerender } = render(<PhotoStep photos={[]} onChangePhotos={onChangePhotos} />);
    const input = container.querySelector("input[type=file]") as HTMLInputElement;

    await userEvent.click(screen.getByRole("button", { name: /Adicionar foto/ }));
    await userEvent.upload(input, photo("a.jpg"));
    expect(onChangePhotos).toHaveBeenCalledWith([expect.any(File)]);
    fireEvent.change(input, { target: { files: [] } });
    expect(onChangePhotos).toHaveBeenCalledTimes(1);

    const photos = [photo("a.jpg"), photo("b.jpg"), photo("c.jpg")];
    rerender(<PhotoStep photos={photos} onChangePhotos={onChangePhotos} />);
    expect(screen.getByRole("button", { name: /Adicionar foto/ })).toBeDisabled();
    await userEvent.click(screen.getAllByRole("button", { name: "Remover foto" })[1]);
    expect(onChangePhotos).toHaveBeenLastCalledWith([photos[0], photos[2]]);
  });
});

describe("NewReportFlow", () => {
  it("walks through every step and submits", async () => {
    geo.value = { position: { lat: -26.3, lng: -48.8 }, loading: false, error: null };
    const onSubmit = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(userAlert());
    const onCreated = vi.fn();
    const onOpenChange = vi.fn();
    render(<NewReportFlow open onOpenChange={onOpenChange} onSubmit={onSubmit} onCreated={onCreated} />);

    expect(screen.getByText("Onde é o alagamento?")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Continuar" }));

    await userEvent.type(screen.getByLabelText("Seu nome (opcional)"), " Ana <b> ");
    await userEvent.click(screen.getByRole("button", { name: "Voltar" }));
    await userEvent.click(screen.getByRole("button", { name: "Continuar" }));
    await userEvent.click(screen.getByRole("button", { name: "Continuar" }));
    expect(screen.getByText("Fotos")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Continuar" }));

    expect(screen.getByRole("button", { name: "Reportar" })).toBeDisabled();
    await userEvent.click(screen.getByText("Grave"));
    await userEvent.click(screen.getByRole("button", { name: "Reportar" }));
    expect(await screen.findByText("Não foi possível enviar o relato. Tente novamente.")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Reportar" }));
    await waitFor(() => expect(onCreated).toHaveBeenCalled());
    expect(onSubmit).toHaveBeenLastCalledWith({
      location: { lat: -26.3, lng: -48.8 },
      severity: "SEVERE",
      username: "Ana b",
      photos: [],
    });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("cannot continue without a location", () => {
    render(<NewReportFlow open onOpenChange={vi.fn()} onSubmit={vi.fn()} onCreated={vi.fn()} />);

    expect(screen.getByRole("button", { name: "Continuar" })).toBeDisabled();
  });
});
