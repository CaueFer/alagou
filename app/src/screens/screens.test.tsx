import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { TouchEvent } from "react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CamerasScreen } from "@/screens/CamerasScreen";
import { CivilDefenseScreen } from "@/screens/CivilDefenseScreen";
import { ProfileScreen } from "@/screens/ProfileScreen";
import { RecentAlertsScreen } from "@/screens/RecentAlertsScreen";
import { AppLayout } from "@/layouts/AppLayout";
import { userAlert } from "@/test/fixtures";

type Props = Record<string, (...args: never[]) => unknown> & Record<string, unknown>;

const m = vi.hoisted(() => ({
  props: {} as Record<string, Props>,
  navigate: vi.fn(),
  cameraList: vi.fn(),
  noticeList: vi.fn(),
  online: true,
  recent: { alerts: [] as unknown[], status: "ready", refetch: vi.fn() },
  confirmation: { confirm: vi.fn(), reportClear: vi.fn(), pendingAction: null },
  auth: {
    user: null,
    isAuthenticated: false,
    status: "idle",
    error: null,
    login: vi.fn(),
    register: vi.fn(),
    loginWithGoogle: vi.fn(),
    logout: vi.fn(),
  },
  heartbeat: vi.fn(),
}));

function capture(name: string) {
  return (props: Props) => {
    m.props[name] = props;
    return null;
  };
}

vi.mock("react-router-dom", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-router-dom")>()),
  useNavigate: () => m.navigate,
}));
vi.mock("@/api", () => ({
  cameraClient: { list: m.cameraList },
  civilDefenseClient: { listNotices: m.noticeList },
}));
vi.mock("@/components/cameras/CameraPlayer", () => ({ CameraPlayer: capture("CameraPlayer") }));
vi.mock("@/components/alert-detail/AlertDetailSheet", () => ({ AlertDetailSheet: capture("AlertDetailSheet") }));
vi.mock("@/components/alert-feed/ClimaticDetailModal", () => ({ ClimaticDetailModal: capture("ClimaticDetailModal") }));
vi.mock("@/components/alert-feed/AlertFeed", () => ({ AlertFeed: capture("AlertFeed") }));
vi.mock("@/components/settings/SettingsPage", () => ({ SettingsPage: capture("SettingsPage") }));
vi.mock("@/hooks/useOnlineStatus", () => ({ useOnlineStatus: () => m.online }));
vi.mock("@/hooks/useRecentAlerts", () => ({ useRecentAlerts: () => m.recent }));
vi.mock("@/hooks/useConfirmation", () => ({ useConfirmation: () => m.confirmation }));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => m.auth }));
vi.mock("@/hooks/usePresenceHeartbeat", () => ({ usePresenceHeartbeat: m.heartbeat }));

const call = (component: string, prop: string, ...args: unknown[]) =>
  act(async () => {
    await (m.props[component][prop] as (...values: unknown[]) => unknown)(...args);
  });

const camera = (id: string, name: string) => ({ id, name, streamUrl: "", lat: -26.3, lng: -48.8 });
const touch = (clientY: number) => ({ touches: [{ clientY }] }) as unknown as TouchEvent<HTMLDivElement>;

afterEach(() => {
  for (const key of Object.keys(m.props)) {
    delete m.props[key];
  }
  vi.clearAllMocks();
  m.online = true;
});

describe("CamerasScreen", () => {
  it("selects the default camera, switches cameras and opens the map", async () => {
    m.cameraList.mockResolvedValue([camera("a", "Centro: Terminal"), camera("b", "Sul: Ponte")]);
    render(<CamerasScreen />, { wrapper: MemoryRouter });

    expect(await screen.findByRole("heading", { name: "Terminal" })).toBeInTheDocument();
    expect(screen.getByText("2 pontos ao vivo em Joinville")).toBeInTheDocument();

    await userEvent.click(screen.getByText("Ponte"));
    expect(localStorage.getItem("alagou.camera.lastSelectedId")).toBe("b");
    await userEvent.click(screen.getByRole("button", { name: /Ver no mapa/ }));
    expect(m.navigate).toHaveBeenCalledWith("/", { state: { focusLocation: { lat: -26.3, lng: -48.8 } } });

    await call("CameraPlayer", "onExpand");
    expect(m.props.CameraPlayer.fullscreen).toBe(true);
    await call("CameraPlayer", "onClose");
    expect(m.props.CameraPlayer.fullscreen).toBe(false);
    await call("CameraPlayer", "onError");
    expect(screen.getByText("Temporariamente indisponível")).toBeInTheDocument();
  });

  it("shows an error with retry and the offline banner", async () => {
    m.online = false;
    m.cameraList.mockRejectedValueOnce(new Error("x")).mockResolvedValueOnce([]);
    render(<CamerasScreen />, { wrapper: MemoryRouter });

    expect(await screen.findByText("Não foi possível carregar as câmeras")).toBeInTheDocument();
    expect(screen.getByText(/Você está offline/)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Câmeras" })).toBeInTheDocument();
    await call("CameraPlayer", "onError");

    await userEvent.click(screen.getByRole("button", { name: /Tentar novamente/ }));
    await waitFor(() => expect(m.cameraList).toHaveBeenCalledTimes(2));
  });
});

describe("CivilDefenseScreen", () => {
  const notice = (id: number, riskLevel: string) => ({
    id,
    title: `Aviso ${id}`,
    excerpt: "",
    content: "",
    link: "https://x",
    riskLevel,
    publishedAt: new Date().toISOString(),
    thumbnailUrl: null,
  });

  it("filters notices by risk level and refreshes by pulling", async () => {
    m.noticeList.mockResolvedValue([notice(1, "EMERGENCY"), notice(2, "ATTENTION")]);
    const { container } = render(<CivilDefenseScreen />);

    expect(await screen.findByText("Aviso 1")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Emergência/ }));
    expect(screen.queryByText("Aviso 1")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: /Atenção/ }));
    expect(screen.getByText("Nenhum aviso para os filtros selecionados.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Emergência/ }));
    expect(screen.getByText("Aviso 1")).toBeInTheDocument();

    const scroller = container.firstElementChild as HTMLElement;
    const { fireEvent } = await import("@testing-library/react");
    fireEvent.touchStart(scroller, touch(0));
    fireEvent.touchMove(scroller, touch(300));
    fireEvent.touchEnd(scroller);
    await waitFor(() => expect(m.noticeList).toHaveBeenCalledTimes(2));
  });

  it("offers a retry on errors", async () => {
    m.noticeList.mockRejectedValueOnce(new Error("x")).mockResolvedValueOnce([]);
    render(<CivilDefenseScreen />);

    await userEvent.click(await screen.findByRole("button", { name: /Tentar novamente/ }));

    expect(await screen.findByText("Joinville está segura.")).toBeInTheDocument();
  });
});

describe("RecentAlertsScreen", () => {
  beforeEach(() => {
    m.recent.alerts = [];
    m.recent.status = "ready";
  });

  it("counts types, toggles filters and opens each kind of alert", async () => {
    const open = vi.spyOn(window, "open").mockImplementation(() => null);
    const zone = { zoneId: "z" };
    const user = userAlert();
    m.recent.alerts = [
      { id: "u", type: "USER", userAlert: user },
      { id: "c", type: "CLIMATIC", climaticZone: zone },
      { id: "d", type: "CIVIL_DEFENSE", civilDefenseNotice: { link: "https://dc" } },
      { id: "e", type: "CIVIL_DEFENSE", civilDefenseNotice: null },
    ];
    render(<RecentAlertsScreen />);

    expect(screen.getByRole("button", { name: /Defesa Civil/ })).toHaveTextContent("2");
    await userEvent.click(screen.getByRole("button", { name: /Climático/ }));
    expect((m.props.AlertFeed.selectedTypes as unknown as Set<string>).has("CLIMATIC")).toBe(false);
    await userEvent.click(screen.getByRole("button", { name: /Climático/ }));

    await call("AlertFeed", "onSelect", m.recent.alerts[0]);
    expect(m.props.AlertDetailSheet.alert).toBe(user);
    await call("AlertDetailSheet", "onOpenChange", true);
    await call("AlertDetailSheet", "onOpenChange", false);
    expect(m.props.AlertDetailSheet.alert).toBeNull();

    await call("AlertFeed", "onSelect", m.recent.alerts[1]);
    expect(m.props.ClimaticDetailModal.zone).toBe(zone);
    await call("ClimaticDetailModal", "onClose");
    expect(m.props.ClimaticDetailModal.zone).toBeNull();

    await call("AlertFeed", "onSelect", m.recent.alerts[2]);
    expect(open).toHaveBeenCalledWith("https://dc", "_blank", "noopener,noreferrer");
    await call("AlertFeed", "onSelect", m.recent.alerts[3]);
    expect(open).toHaveBeenCalledTimes(1);
    open.mockRestore();
  });

  it("confirms and clears alerts from the sheet", async () => {
    m.confirmation.confirm.mockResolvedValue(userAlert({ confirmationCount: 5 }));
    m.confirmation.reportClear
      .mockResolvedValueOnce({ alert: userAlert({ id: "k" }), removed: false })
      .mockResolvedValueOnce({ alert: null, removed: false })
      .mockResolvedValueOnce({ alert: null, removed: true });
    render(<RecentAlertsScreen />);

    await call("AlertDetailSheet", "onConfirm", "7");
    expect(m.props.AlertDetailSheet.alert).toMatchObject({ confirmationCount: 5 });
    await call("AlertDetailSheet", "onReportClear", "7");
    expect(m.props.AlertDetailSheet.alert).toMatchObject({ id: "k" });
    await call("AlertDetailSheet", "onReportClear", "7");
    await call("AlertDetailSheet", "onReportClear", "7");
    expect(m.props.AlertDetailSheet.alert).toBeNull();
    expect(m.recent.refetch).toHaveBeenCalled();
  });

  it("shows the error state and hides the feed when there is nothing to show", async () => {
    m.recent.status = "error";
    render(<RecentAlertsScreen />);

    await userEvent.click(screen.getByRole("button", { name: /Atualizar/ }));
    expect(m.recent.refetch).toHaveBeenCalled();
    expect(m.props.AlertFeed).toBeUndefined();
  });
});

describe("ProfileScreen and AppLayout", () => {
  it("wires the auth hook into the settings page", async () => {
    render(<ProfileScreen />, { wrapper: MemoryRouter });

    expect(m.props.SettingsPage.onLogin).toBe(m.auth.login);
    await call("SettingsPage", "onAdminClick");
    expect(m.navigate).toHaveBeenCalledWith("/admin");
  });

  it("renders the outlet with the bottom navigation and pings presence", () => {
    render(
      <MemoryRouter>
        <AppLayout />
      </MemoryRouter>,
    );

    expect(screen.getByRole("link", { name: "Mapa" })).toBeInTheDocument();
    expect(m.heartbeat).toHaveBeenCalled();
  });
});
