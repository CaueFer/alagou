import { act, render, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MapScreen } from "@/screens/MapScreen";
import { userAlert } from "@/test/fixtures";

type Props = Record<string, (...args: never[]) => unknown> & Record<string, unknown>;

const m = vi.hoisted(() => ({
  props: {} as Record<string, Props>,
  alerts: {
    alerts: [] as unknown[],
    status: "ready",
    updateAlert: vi.fn(),
    removeAlert: vi.fn(),
    addAlert: vi.fn(),
  },
  confirmation: { confirm: vi.fn(), reportClear: vi.fn(), pendingAction: null },
  geolocation: { position: null as unknown, loading: false, refresh: vi.fn() },
  zones: { zones: [], status: "ready" },
  cameraList: vi.fn(),
  createAlert: vi.fn(),
  toast: { error: vi.fn(), success: vi.fn() },
}));

function capture(name: string) {
  return (props: Props) => {
    m.props[name] = props;
    return null;
  };
}

vi.mock("@/components/map/MapView", () => ({ MapView: capture("MapView") }));
vi.mock("@/components/cameras/CameraPlayer", () => ({ CameraPlayer: capture("CameraPlayer") }));
vi.mock("@/components/map/ZoneDetailSheet", () => ({ ZoneDetailSheet: capture("ZoneDetailSheet") }));
vi.mock("@/components/alert-detail/AlertDetailSheet", () => ({ AlertDetailSheet: capture("AlertDetailSheet") }));
vi.mock("@/components/new-report/NewReportFlow", () => ({ NewReportFlow: capture("NewReportFlow") }));
vi.mock("@/hooks/useAlerts", () => ({ useAlerts: () => m.alerts }));
vi.mock("@/hooks/useConfirmation", () => ({ useConfirmation: () => m.confirmation }));
vi.mock("@/hooks/useGeolocation", () => ({ useGeolocation: () => m.geolocation }));
vi.mock("@/hooks/useZones", () => ({ useZones: () => m.zones }));
vi.mock("@/api", () => ({ cameraClient: { list: m.cameraList }, alertClient: { create: m.createAlert } }));
vi.mock("sonner", () => ({ toast: m.toast }));

function renderScreen(state?: unknown) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: "/", state }]}>
      <MapScreen />
    </MemoryRouter>,
  );
}

const call = (component: string, prop: string, ...args: unknown[]) =>
  act(async () => {
    await (m.props[component][prop] as (...values: unknown[]) => unknown)(...args);
  });

beforeEach(() => {
  m.cameraList.mockResolvedValue([{ id: "cam" }]);
  m.alerts.alerts = [userAlert({ id: "1" })];
  m.alerts.status = "ready";
  m.zones.status = "ready";
  m.geolocation.position = null;
});

afterEach(() => {
  for (const key of Object.keys(m.props)) {
    delete m.props[key];
  }
  vi.clearAllMocks();
});

describe("MapScreen", () => {
  it("loads cameras and opens the report flow from navigation state", async () => {
    renderScreen({ createReport: true, focusLocation: { lat: 1, lng: 2 } });

    await waitFor(() => expect(m.props.MapView.cameras).toEqual([{ id: "cam" }]));
    expect(m.props.NewReportFlow.open).toBe(true);
    expect(m.props.MapView.mapFocus).toMatchObject({ location: { lat: 1, lng: 2 }, zoom: 16 });
  });

  it("warns about failed cameras, alerts and zones", async () => {
    m.cameraList.mockRejectedValue(new Error("x"));
    m.alerts.status = "error";
    m.zones.status = "error";

    renderScreen();

    await waitFor(() => expect(m.toast.error).toHaveBeenCalledWith("Falha ao carregar cameras."));
    expect(m.toast.error).toHaveBeenCalledWith("Falha ao atualizar alertas. Exibindo dados salvos.");
    expect(m.toast.error).toHaveBeenCalledWith("Falha ao carregar zonas de risco.");
  });

  it("selects alerts, cameras and zones and closes them", async () => {
    renderScreen();
    await call("MapView", "onSelectAlert", "1");
    expect(m.props.AlertDetailSheet.alert).toMatchObject({ id: "1" });
    await call("AlertDetailSheet", "onOpenChange", true);
    await call("AlertDetailSheet", "onOpenChange", false);
    expect(m.props.AlertDetailSheet.open).toBe(false);

    await call("MapView", "onSelectCamera", { id: "cam" });
    expect(m.props.CameraPlayer.camera).toEqual({ id: "cam" });
    await call("CameraPlayer", "onClose");
    expect(m.props.CameraPlayer.camera).toBeNull();

    await call("MapView", "onSelectZone", { zoneId: "z" });
    await call("ZoneDetailSheet", "onOpenChange", true);
    expect(m.props.ZoneDetailSheet.open).toBe(true);
    await call("ZoneDetailSheet", "onOpenChange", false);
    expect(m.props.ZoneDetailSheet.zone).toBeNull();

    await call("MapView", "onToggleZones");
    expect(m.props.MapView.zonesVisible).toBe(true);
  });

  it("confirms and clears alerts", async () => {
    m.confirmation.confirm.mockResolvedValue(userAlert({ id: "1", confirmationCount: 9 }));
    m.confirmation.reportClear
      .mockResolvedValueOnce({ alert: userAlert({ id: "1" }), removed: false })
      .mockResolvedValueOnce({ alert: null, removed: false })
      .mockResolvedValueOnce({ alert: null, removed: true });
    renderScreen();

    await call("AlertDetailSheet", "onConfirm", "1");
    expect(m.alerts.updateAlert).toHaveBeenCalledWith(expect.objectContaining({ confirmationCount: 9 }));
    await call("AlertDetailSheet", "onReportClear", "1");
    await call("AlertDetailSheet", "onReportClear", "1");
    expect(m.alerts.updateAlert).toHaveBeenCalledTimes(2);
    await call("AlertDetailSheet", "onReportClear", "1");
    expect(m.alerts.removeAlert).toHaveBeenCalledWith("1");
  });

  it("locates the user and handles the far away warning", async () => {
    m.geolocation.position = { lat: -23.55, lng: -46.63 };
    m.geolocation.refresh.mockResolvedValueOnce(null).mockResolvedValueOnce({ lat: -23.55, lng: -46.63 });
    renderScreen();
    expect(m.props.MapView.showFarAlert).toBe(true);

    await call("MapView", "onLocateUser");
    expect(m.toast.error).toHaveBeenCalledWith(expect.stringContaining("Não foi possível obter sua localização"));
    await call("MapView", "onLocateUser");
    expect(m.props.MapView.mapFocus).toMatchObject({ zoom: 16 });

    await call("MapView", "onDismissFarAlert");
    expect(m.props.MapView.showFarAlert).toBe(false);
    await call("MapView", "onGoToJoinville");
    expect(m.props.MapView.mapFocus).toMatchObject({ zoom: 14 });
  });

  it("creates reports through the API", async () => {
    m.createAlert.mockResolvedValue(userAlert({ id: "new" }));
    renderScreen();

    await call("MapView", "onCreateReport");
    expect(m.props.NewReportFlow.open).toBe(true);
    await call("NewReportFlow", "onSubmit", { severity: "SEVERE" });
    expect(m.createAlert).toHaveBeenCalledWith({ severity: "SEVERE" });
    await call("NewReportFlow", "onCreated", userAlert({ id: "new" }));
    expect(m.alerts.addAlert).toHaveBeenCalled();
    expect(m.toast.success).toHaveBeenCalledWith("Relato enviado com sucesso.");
  });
});
