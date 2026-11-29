import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import L from "leaflet";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AlertSummaryBar } from "@/components/map/AlertSummaryBar";
import { BaseMap } from "@/components/map/BaseMap";
import { createAlertIcon } from "@/components/map/alertIcon";
import { getWeatherIcon, getWeatherIconColor, CloudIcon } from "@/components/map/icons";
import { MapOptionsButton } from "@/components/map/MapOptionsButton";
import { MapView } from "@/components/map/MapView";
import { WeatherButton } from "@/components/map/WeatherButton";
import { ZoneDetailSheet } from "@/components/map/ZoneDetailSheet";
import { setMapType } from "@/lib/settingsPreference";
import { fakeMap, mapEvents } from "@/test/reactLeafletMock";
import { userAlert } from "@/test/fixtures";
import type { Zone } from "@/types/zone";

vi.mock("react-leaflet", () => import("@/test/reactLeafletMock"));
vi.mock("maplibre-gl", () => ({ setWorkerUrl: vi.fn() }));
vi.mock("maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url", () => ({ default: "worker.js" }));
vi.mock("@maplibre/maplibre-gl-leaflet", () => ({}));

const weather = vi.hoisted(() => ({ value: { weather: null as unknown, status: "idle" } }));
vi.mock("@/hooks/useWeather", () => ({ useWeather: () => weather.value }));

function fakeControl() {
  const control = { addAttribution: vi.fn(), addTo: vi.fn(), remove: vi.fn() };
  control.addAttribution.mockReturnValue(control);
  return control;
}

const zone: Zone = {
  zoneId: "centro",
  zoneName: "Zona Central",
  polygon: [[[[-48.85, -26.3], [-48.84, -26.3], [-48.84, -26.31]]], [[[-48.8, -26.2], [-48.79, -26.2]]]],
  rain: {
    lastHour: { measuredMm: 1, forecastMm: 2, averageMm: 1.5 },
    last24Hours: null,
    stationNames: ["Centro"],
    status: "ATTENTION",
    lastUpdate: new Date().toISOString(),
  },
  river: {
    dischargeCubicMetersPerSecond: 1.234,
    forecastPeakCubicMetersPerSecond: 2.5,
    status: "NORMAL",
    lastUpdate: new Date().toISOString(),
  },
  tide: { currentHeightMeters: 1.1, status: "HIGH_TIDE", lastUpdate: new Date().toISOString() },
  civilDefense: { riskLevel: "ALERT", recentAlerts: ["Chuva forte"], lastUpdate: new Date().toISOString() },
  overallStatus: "ALERT",
  lastUpdate: new Date().toISOString(),
};

beforeEach(() => {
  mapEvents.length = 0;
  vi.spyOn(L.control, "zoom").mockImplementation(() => fakeControl() as unknown as L.Control.Zoom);
  vi.spyOn(L.control, "attribution").mockImplementation(() => fakeControl() as unknown as L.Control.Attribution);
  (L as unknown as { maplibreGL: unknown }).maplibreGL = vi.fn(() => ({ addTo: vi.fn(), remove: vi.fn() }));
});

afterEach(() => {
  vi.restoreAllMocks();
  weather.value = { weather: null, status: "idle" };
});

describe("BaseMap", () => {
  it("uses vector tiles by default and satellite imagery when chosen", () => {
    const onMapClick = vi.fn();
    const { unmount } = render(<BaseMap onMapClick={onMapClick} />);
    expect(screen.queryByTestId("tile-layer")).toBeNull();
    mapEvents[0].click({ latlng: { lat: 1, lng: 2 } });
    expect(onMapClick).toHaveBeenCalledWith({ lat: 1, lng: 2 });

    act(() => setMapType("satellite"));
    expect(screen.getByTestId("tile-layer").getAttribute("data-url")).toContain("World_Imagery");
    unmount();
  });
});

describe("MapView", () => {
  const handlers = () => ({
    onSelectAlert: vi.fn(),
    onSelectCamera: vi.fn(),
    onSelectZone: vi.fn(),
    onToggleZones: vi.fn(),
    onCreateReport: vi.fn(),
    onLocateUser: vi.fn(),
    onGoToJoinville: vi.fn(),
    onDismissFarAlert: vi.fn(),
  });

  it("renders alerts, cameras, zones and wires every action", async () => {
    const props = handlers();
    render(
      <MapView
        alerts={[userAlert({ id: "a", confirmationCount: 0 }), userAlert({ id: "b", severity: "CRITICAL" })]}
        cameras={[{ id: "cam", name: "Cam", streamUrl: "", lat: -26.3, lng: -48.8 }]}
        zones={[zone]}
        zonesVisible
        loading
        mapFocus={{ requestId: 1, location: { lat: -26.2, lng: -48.7 }, zoom: 16 }}
        userLocation={{ lat: -26.3, lng: -48.8 }}
        locating
        showFarAlert
        {...props}
      />,
    );

    expect(fakeMap.flyTo).toHaveBeenCalledWith([-26.2, -48.7], 16);
    expect(screen.getAllByTestId("circle")).toHaveLength(20);
    expect(screen.getByText("2 alagamentos ativos")).toBeInTheDocument();

    const markerClicks = screen.getAllByRole("button", { name: "marker-click" });
    await userEvent.click(markerClicks[0]);
    await userEvent.click(markerClicks[2]);
    await userEvent.click(screen.getAllByTestId("polygon")[1]);
    expect(props.onSelectAlert).toHaveBeenCalledWith("a");
    expect(props.onSelectCamera).toHaveBeenCalledWith(expect.objectContaining({ id: "cam" }));
    expect(props.onSelectZone).toHaveBeenCalledWith(zone);

    await userEvent.click(screen.getByRole("button", { name: "Ir para Joinville" }));
    await userEvent.click(screen.getByRole("button", { name: "Fechar aviso" }));
    await userEvent.click(screen.getByRole("button", { name: "Reportar alagamento" }));
    expect(props.onGoToJoinville).toHaveBeenCalled();
    expect(props.onDismissFarAlert).toHaveBeenCalled();
    expect(props.onCreateReport).toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Centralizar na minha localização" })).toBeDisabled();
  });

  it("follows the user without a focus request and hides optional layers", async () => {
    const props = handlers();
    render(
      <MapView
        alerts={[userAlert()]}
        cameras={[]}
        zones={[zone]}
        zonesVisible={false}
        loading={false}
        mapFocus={null}
        userLocation={{ lat: -26.4, lng: -48.9 }}
        locating={false}
        showFarAlert={false}
        {...props}
      />,
    );

    expect(fakeMap.flyTo).toHaveBeenCalledWith([-26.4, -48.9], 14);
    expect(screen.getAllByTestId("polygon")).toHaveLength(1);
    expect(screen.getByText("1 alagamento ativo")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Centralizar na minha localização" }));
    expect(props.onLocateUser).toHaveBeenCalled();
  });
});

describe("AlertSummaryBar", () => {
  it("reports when there are no alerts", () => {
    render(<AlertSummaryBar alerts={[]} />);
    expect(screen.getByText("Nenhum alagamento ativo")).toBeInTheDocument();
  });
});

describe("MapOptionsButton", () => {
  it("opens, toggles zones and closes on outside press or escape", async () => {
    const onToggleZones = vi.fn();
    render(
      <>
        <MapOptionsButton zonesVisible={false} onToggleZones={onToggleZones} />
        <p>fora</p>
      </>,
    );
    const trigger = screen.getByRole("button", { name: "Zonas de risco e legenda" });

    await userEvent.click(trigger);
    await userEvent.click(screen.getByRole("switch", { name: "Exibir zonas de risco" }));
    expect(onToggleZones).toHaveBeenCalled();
    await userEvent.keyboard("{Enter}");
    expect(screen.getByText("Severidade")).toBeInTheDocument();

    await userEvent.click(screen.getByText("fora"));
    expect(screen.queryByText("Severidade")).toBeNull();

    await userEvent.click(trigger);
    await userEvent.keyboard("{Escape}");
    expect(trigger).toHaveAttribute("aria-expanded", "false");

    await userEvent.click(trigger);
    await userEvent.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "false");
  });
});

describe("WeatherButton", () => {
  it("shows the temperature once loaded", () => {
    weather.value = {
      weather: { temperature: 21.6, condition: "Chuva", weatherCode: 61, isDay: true, observedAt: "" },
      status: "ready",
    };
    render(<WeatherButton location={{ lat: 1, lng: 1 }} />);

    expect(screen.getByRole("status", { name: "Clima: Chuva, 22 graus" })).toHaveTextContent("22°");
  });

  it("shows a placeholder otherwise", () => {
    render(<WeatherButton location={null} />);

    expect(screen.getByRole("status", { name: "Clima indisponível" })).toHaveTextContent("--°");
  });
});

describe("weather icons", () => {
  it.each([
    [null, true, "text-amber-500"],
    [null, false, "text-slate-400"],
    [0, true, "text-amber-500"],
    [2, false, "text-slate-300"],
    [3, true, "text-slate-400"],
    [45, true, "text-slate-400"],
    [61, true, "text-sky-500"],
    [81, true, "text-sky-500"],
    [96, true, "text-violet-500"],
    [70, true, "text-slate-400"],
  ])("colors code %s (day %s)", (code, isDay, color) => {
    expect(getWeatherIconColor(code, isDay)).toBe(color);
  });

  it("renders an icon for every weather group", () => {
    const codes: Array<[number | null, boolean]> = [
      [null, true],
      [null, false],
      [0, true],
      [0, false],
      [1, true],
      [2, false],
      [3, true],
      [48, true],
      [55, true],
      [99, true],
      [70, true],
    ];
    const { container } = render(
      <>
        {codes.map(([code, isDay], index) => {
          const Icon = getWeatherIcon(code, isDay);
          return <Icon key={index} className="icon" />;
        })}
      </>,
    );

    expect(container.querySelectorAll("svg.icon")).toHaveLength(codes.length);
    expect(getWeatherIcon(70, true)).toBe(CloudIcon);
  });
});

describe("alert icon", () => {
  it("adds a confirmation badge only when confirmed", () => {
    expect(createAlertIcon("SEVERE", 3).options.html).toContain(">3</span>");
    expect(createAlertIcon("SEVERE", 0).options.html).not.toContain("</span>");
  });
});

describe("ZoneDetailSheet", () => {
  it("renders nothing without a zone", () => {
    const { container } = render(<ZoneDetailSheet zone={null} open onOpenChange={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows every reading", () => {
    render(<ZoneDetailSheet zone={zone} open onOpenChange={vi.fn()} />);

    expect(screen.getByText("Zona Central")).toBeInTheDocument();
    expect(screen.getByText("Estações do CEMADEN: Centro")).toBeInTheDocument();
    expect(screen.getByText("1.23 m³/s")).toBeInTheDocument();
    expect(screen.getByText("2.50 m³/s")).toBeInTheDocument();
    expect(screen.getByText("Maré alta")).toBeInTheDocument();
    expect(screen.getByText("Chuva forte")).toBeInTheDocument();
  });

  it("explains missing readings", () => {
    render(
      <ZoneDetailSheet
        zone={{
          ...zone,
          rain: null,
          river: null,
          tide: { currentHeightMeters: null, status: "UNKNOWN", lastUpdate: zone.lastUpdate },
          civilDefense: { riskLevel: "NONE", recentAlerts: [], lastUpdate: zone.lastUpdate },
        }}
        open
        onOpenChange={vi.fn()}
      />,
    );

    expect(screen.getByText("Ainda não há leitura de chuva para esta zona.")).toBeInTheDocument();
    expect(screen.getByText("Ainda não há estimativa de vazão para esta zona.")).toBeInTheDocument();
    expect(screen.getByText("Sem aviso")).toBeInTheDocument();
    expect(screen.getByText("Sem avisos recentes da Defesa Civil.")).toBeInTheDocument();
  });

  it("handles rain without stations and river without a forecast peak", () => {
    render(
      <ZoneDetailSheet
        zone={{
          ...zone,
          rain: { ...zone.rain!, stationNames: [] },
          river: { ...zone.river!, forecastPeakCubicMetersPerSecond: null },
          tide: null,
        }}
        open
        onOpenChange={vi.fn()}
      />,
    );

    expect(screen.getByText(/Nenhum pluviômetro do CEMADEN/)).toBeInTheDocument();
    expect(screen.queryByText(/pico previsto/)).toBeNull();
    expect(screen.queryByText("Maré")).toBeNull();
  });
});
