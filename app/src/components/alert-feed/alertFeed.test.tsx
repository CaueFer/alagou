import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AlertDetailSheet } from "@/components/alert-detail/AlertDetailSheet";
import { AlertFeed } from "@/components/alert-feed/AlertFeed";
import { AlertTypeFilter } from "@/components/alert-feed/AlertTypeFilter";
import { ClimaticDetailModal } from "@/components/alert-feed/ClimaticDetailModal";
import { userAlert } from "@/test/fixtures";
import type { ClimaticZoneSnapshot, RecentAlert, RecentAlertType } from "@/types/recentAlert";

const hooks = vi.hoisted(() => ({
  reverseGeocode: vi.fn(),
  geolocation: vi.fn(),
}));

vi.mock("@/hooks/useReverseGeocode", () => ({ useReverseGeocode: hooks.reverseGeocode }));
vi.mock("@/hooks/useGeolocation", () => ({ useGeolocation: hooks.geolocation }));

const now = Date.now();
const iso = (offset: number) => new Date(now + offset).toISOString();

const zone: ClimaticZoneSnapshot = {
  zoneId: "centro",
  zoneName: "Zona Central",
  rain: {
    lastHour: { measuredMm: 2, forecastMm: null, averageMm: 2 },
    last24Hours: { measuredMm: 30, forecastMm: 20, averageMm: 25 },
    stationNames: ["Centro"],
    status: "ATTENTION",
    lastUpdate: iso(0),
  },
  river: { dischargeCubicMetersPerSecond: 1.5, forecastPeakCubicMetersPerSecond: 3, status: "NORMAL", lastUpdate: iso(0) },
  tide: { nearestExtremeHeightMeters: 1.2, lastUpdate: iso(0), status: "HIGH_TIDE" },
  civilDefense: null,
  lastUpdate: iso(0),
};

function recent(id: string, type: RecentAlertType, offset: number, extra: Partial<RecentAlert> = {}): RecentAlert {
  return {
    id,
    type,
    summary: `resumo ${id}`,
    lat: null,
    lng: null,
    locationLabel: `Local ${id}`,
    emittedAt: iso(offset),
    userAlert: null,
    civilDefenseNotice: null,
    climaticZone: null,
    ...extra,
  };
}

afterEach(() => {
  vi.clearAllMocks();
});

describe("AlertFeed", () => {
  const allTypes = new Set<RecentAlertType>(["USER", "CLIMATIC", "CIVIL_DEFENSE"]);

  it("shows skeletons, empty selection and quiet states", () => {
    const { rerender, container } = render(
      <AlertFeed alerts={[]} loading selectedTypes={allTypes} onSelect={vi.fn()} />,
    );
    expect(container.querySelectorAll(".animate-pulse")).toHaveLength(3);

    rerender(<AlertFeed alerts={[]} loading={false} selectedTypes={new Set()} onSelect={vi.fn()} />);
    expect(screen.getByText("Selecione ao menos um tipo de alerta.")).toBeInTheDocument();

    rerender(<AlertFeed alerts={[]} loading={false} selectedTypes={allTypes} onSelect={vi.fn()} />);
    expect(screen.getByText(/Nenhum alerta recente/)).toBeInTheDocument();
  });

  it("filters, sorts and renders every card variant", async () => {
    const onSelect = vi.fn();
    const alerts = [
      recent("old", "USER", -7_200_000, { userAlert: userAlert({ confirmationCount: 4 }) }),
      recent("user-no-detail", "USER", -3_600_000),
      recent("climatic", "CLIMATIC", -60_000, { climaticZone: zone }),
      recent("climatic-empty", "CLIMATIC", -120_000, {
        climaticZone: { ...zone, rain: null },
      }),
      recent("climatic-summary", "CLIMATIC", -180_000),
      recent("cd", "CIVIL_DEFENSE", -30_000, {
        civilDefenseNotice: {
          id: 1,
          title: "Estado de emergência",
          excerpt: "",
          content: "",
          link: "",
          riskLevel: "EMERGENCY",
          publishedAt: iso(0),
          thumbnailUrl: null,
        },
      }),
      recent("cd-summary", "CIVIL_DEFENSE", -40_000),
    ];

    render(<AlertFeed alerts={alerts} loading={false} selectedTypes={allTypes} onSelect={onSelect} />);

    const labels = screen.getAllByRole("button").map((button) => button.textContent);
    expect(labels[0]).toContain("Local cd");
    expect(labels.at(-1)).toContain("Local old");
    expect(screen.getByText("25 mm")).toBeInTheDocument();
    expect(screen.getAllByText("Sem leitura")).toHaveLength(2);
    expect(screen.getByText("resumo climatic-summary")).toBeInTheDocument();
    expect(screen.getByText("Estado de emergência")).toBeInTheDocument();
    expect(screen.getByText("resumo cd-summary")).toBeInTheDocument();
    expect(screen.getByText("resumo user-no-detail")).toBeInTheDocument();
    expect(screen.getByText("Grave")).toBeInTheDocument();

    await userEvent.click(screen.getByText("Local climatic"));
    expect(onSelect).toHaveBeenCalledWith(alerts[2]);
  });

  it("hides deselected types", () => {
    render(
      <AlertFeed
        alerts={[recent("u", "USER", 0), recent("c", "CLIMATIC", 0)]}
        loading={false}
        selectedTypes={new Set<RecentAlertType>(["CLIMATIC"])}
        onSelect={vi.fn()}
      />,
    );

    expect(screen.queryByText("Local u")).toBeNull();
    expect(screen.getByText("Local c")).toBeInTheDocument();
  });
});

describe("AlertTypeFilter", () => {
  it("shows counts and toggles types", async () => {
    const onToggle = vi.fn();
    render(
      <AlertTypeFilter
        selected={new Set<RecentAlertType>(["USER"])}
        counts={{ USER: 3, CLIMATIC: 1, CIVIL_DEFENSE: 0 }}
        onToggle={onToggle}
      />,
    );

    expect(screen.getByRole("button", { name: /Cidadãos/ })).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(screen.getByRole("button", { name: /Climático/ }));
    expect(onToggle).toHaveBeenCalledWith("CLIMATIC");
  });
});

describe("ClimaticDetailModal", () => {
  it("renders nothing without a zone", () => {
    const { container } = render(<ClimaticDetailModal zone={null} open onClose={vi.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows rain, river and tide readings", () => {
    render(<ClimaticDetailModal zone={zone} open onClose={vi.fn()} />);

    expect(screen.getByText("Zona Central")).toBeInTheDocument();
    expect(screen.getByText("Estações do CEMADEN: Centro")).toBeInTheDocument();
    expect(screen.getByText("1.50 m³/s")).toBeInTheDocument();
    expect(screen.getByText("3.00 m³/s")).toBeInTheDocument();
    expect(screen.getByText("1.20 m")).toBeInTheDocument();
  });

  it("handles missing readings and closes", async () => {
    const onClose = vi.fn();
    render(
      <ClimaticDetailModal
        zone={{
          ...zone,
          rain: { ...zone.rain!, lastHour: null, stationNames: [] },
          river: { ...zone.river!, forecastPeakCubicMetersPerSecond: null },
          tide: { ...zone.tide!, nearestExtremeHeightMeters: null },
        }}
        open
        onClose={onClose}
      />,
    );

    expect(screen.getByText("Sem previsão")).toBeInTheDocument();
    expect(screen.queryByText(/Estações do CEMADEN/)).toBeNull();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it("skips sections without data", () => {
    render(
      <ClimaticDetailModal
        zone={{ ...zone, rain: null, river: { ...zone.river!, dischargeCubicMetersPerSecond: null }, tide: null }}
        open
        onClose={vi.fn()}
      />,
    );

    expect(screen.queryByText("Chuva")).toBeNull();
    expect(screen.queryByText("Vazão do rio")).toBeNull();
    expect(screen.queryByText("Maré")).toBeNull();
  });
});

describe("AlertDetailSheet", () => {
  const baseProps = {
    open: true,
    onOpenChange: vi.fn(),
    onConfirm: vi.fn().mockResolvedValue(undefined),
    onReportClear: vi.fn().mockResolvedValue(undefined),
    pendingAction: null,
  };

  it("renders nothing without an alert", () => {
    hooks.reverseGeocode.mockReturnValue({ address: null, loading: false });
    hooks.geolocation.mockReturnValue({ position: null });
    const { container } = render(<AlertDetailSheet alert={null} {...baseProps} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows address, distance, photos and triggers actions", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    hooks.reverseGeocode.mockReturnValue({ address: "Rua XV, Centro", loading: false });
    hooks.geolocation.mockReturnValue({ position: { lat: -26.31, lng: -48.85 } });

    render(
      <AlertDetailSheet
        alert={userAlert({ confirmationCount: 1, photoUrls: ["https://cdn/a.jpg"] })}
        {...baseProps}
      />,
    );

    expect(screen.getByText("Rua XV, Centro")).toBeInTheDocument();
    expect(screen.getByText(/1 confirmação · relatado por Maria · a .* de você/)).toBeInTheDocument();
    expect(screen.getByAltText("Foto do alagamento")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    await userEvent.click(screen.getByRole("button", { name: "Pista Limpa" }));
    expect(baseProps.onConfirm).toHaveBeenCalledWith("7");
    expect(baseProps.onReportClear).toHaveBeenCalledWith("7");

    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    vi.useRealTimers();
  });

  it("reflects loading, anonymous and pending states", () => {
    hooks.reverseGeocode.mockReturnValue({ address: null, loading: true });
    hooks.geolocation.mockReturnValue({ position: null });
    const { rerender } = render(
      <AlertDetailSheet alert={userAlert({ username: null, confirmationCount: 3 })} {...baseProps} pendingAction="confirm" />,
    );

    expect(screen.getByText("Localizando...")).toBeInTheDocument();
    expect(screen.getByText("3 confirmações · relatado anonimamente")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Confirmando..." })).toBeDisabled();

    hooks.reverseGeocode.mockReturnValue({ address: null, loading: false });
    rerender(<AlertDetailSheet alert={userAlert()} {...baseProps} open={false} pendingAction="clear" />);
  });

  it("falls back to an unknown place and shows the clear pending label", () => {
    hooks.reverseGeocode.mockReturnValue({ address: null, loading: false });
    hooks.geolocation.mockReturnValue({ position: null });

    render(<AlertDetailSheet alert={userAlert()} {...baseProps} pendingAction="clear" />);

    expect(screen.getByText("Local não identificado")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Enviando..." })).toBeDisabled();
  });
});
