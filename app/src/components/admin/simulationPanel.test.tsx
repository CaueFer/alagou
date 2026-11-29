import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SimulationPanel } from "@/components/admin/SimulationPanel";
import { getSimulationLevel, setSimulationLevel } from "@/lib/simulation";
import type { Zone } from "@/types/zone";

const m = vi.hoisted(() => ({
  navigate: vi.fn(),
  listZones: vi.fn(),
  getWeather: vi.fn(),
}));

vi.mock("react-router-dom", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-router-dom")>()),
  useNavigate: () => m.navigate,
}));
vi.mock("@/api/httpZoneClient", () => ({ httpZoneClient: { list: m.listZones } }));
vi.mock("@/api/httpWeatherClient", () => ({ httpWeatherClient: { getCurrent: m.getWeather } }));

function zone(zoneId: string, zoneName: string, withRiver = true): Zone {
  return {
    zoneId,
    zoneName,
    polygon: [
      [
        [
          [-48.86, -26.31],
          [-48.83, -26.31],
          [-48.83, -26.29],
          [-48.86, -26.29],
          [-48.86, -26.31],
        ],
      ],
    ],
    rain: null,
    river: withRiver
      ? { dischargeCubicMetersPerSecond: 10, forecastPeakCubicMetersPerSecond: 12, status: "NORMAL", lastUpdate: "" }
      : null,
    tide: null,
    civilDefense: { riskLevel: "NONE", recentAlerts: [], lastUpdate: "" },
    overallStatus: "NORMAL",
    lastUpdate: "",
  };
}

beforeEach(() => {
  m.listZones.mockResolvedValue([zone("centro", "Centro"), zone("oeste", "Zona Oeste", false)]);
  m.getWeather.mockResolvedValue({
    temperature: 26,
    condition: "Céu limpo",
    weatherCode: 0,
    isDay: true,
    observedAt: "2026-11-29T18:00:00Z",
  });
});

afterEach(() => {
  vi.clearAllMocks();
});

function renderPanel() {
  return render(<SimulationPanel />, { wrapper: MemoryRouter });
}

describe("SimulationPanel", () => {
  it("starts disabled showing the real data", async () => {
    renderPanel();

    expect(screen.getByRole("heading", { name: "Desativada" })).toBeInTheDocument();
    expect(screen.getAllByText("Desativada")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Ver no mapa" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Desativar simulação" })).toBeDisabled();
    expect(await screen.findByText("Centro")).toBeInTheDocument();
    expect(await screen.findByText("Céu limpo")).toBeInTheDocument();
  });

  it("makes the weather worse as the slider moves right", async () => {
    renderPanel();
    await screen.findByText("Centro");

    fireEvent.change(screen.getByLabelText("Intensidade da simulação"), { target: { value: "95" } });

    expect(getSimulationLevel()).toBe(95);
    expect(screen.getByRole("heading", { name: "Alagamento severo" })).toBeInTheDocument();
    expect(screen.getByText("Ativa")).toBeInTheDocument();
    expect(screen.getByText("Tempestade severa")).toBeInTheDocument();
    expect(screen.getAllByText("Crítico").length).toBeGreaterThan(0);
    expect(screen.getByText(/Rio \d+ m³\/s/)).toBeInTheDocument();
  });

  it("jumps to a stage, opens the map and turns off", async () => {
    renderPanel();
    await screen.findByText("Centro");

    await userEvent.click(screen.getByRole("button", { name: "Chuva" }));
    expect(getSimulationLevel()).toBe(30);
    expect(screen.getByRole("heading", { name: "Chuva" })).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Ver no mapa" }));
    expect(m.navigate).toHaveBeenCalledWith("/");

    await userEvent.click(screen.getByRole("button", { name: "Desativar simulação" }));
    expect(getSimulationLevel()).toBe(0);

    setSimulationLevel(40);
    await userEvent.click(screen.getByRole("button", { name: "Off" }));
    expect(getSimulationLevel()).toBe(0);
  });

  it("keeps working when the real APIs fail", async () => {
    m.listZones.mockRejectedValue(new Error("down"));
    m.getWeather.mockRejectedValue(new Error("down"));
    renderPanel();

    expect(screen.getByText("Carregando zonas...")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Intensidade da simulação"), { target: { value: "70" } });
    await waitFor(() => expect(screen.getByText("Tempestade", { selector: "span" })).toBeInTheDocument());
  });

  it("ignores data that arrives after closing", async () => {
    let resolveZones: (zones: Zone[]) => void = () => undefined;
    m.listZones.mockReturnValue(new Promise<Zone[]>((resolve) => (resolveZones = resolve)));
    const { unmount } = renderPanel();
    unmount();
    resolveZones([zone("centro", "Centro")]);
    await Promise.resolve();
    expect(screen.queryByText("Centro")).not.toBeInTheDocument();
  });
});
