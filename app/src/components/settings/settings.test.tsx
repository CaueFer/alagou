import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AppInfo } from "@/components/settings/AppInfo";
import { DisplaySettings } from "@/components/settings/DisplaySettings";
import { NotificationSettings } from "@/components/settings/NotificationSettings";
import { PwaInstallCard } from "@/components/settings/PwaInstallCard";
import { SettingsPage } from "@/components/settings/SettingsPage";
import { getDistanceUnit, getMapType, getNotificationRadiusKm } from "@/lib/settingsPreference";

const mocks = vi.hoisted(() => ({
  permission: { permission: "granted", request: vi.fn() },
  push: { syncEnabled: vi.fn(), disableAll: vi.fn() },
  pwa: { state: "unavailable", promptInstall: vi.fn() },
  toastError: vi.fn(),
}));

vi.mock("@/hooks/useNotificationPermission", () => ({ useNotificationPermission: () => mocks.permission }));
vi.mock("@/hooks/usePushSubscription", () => ({ usePushSubscription: () => mocks.push }));
vi.mock("@/hooks/usePwaInstall", () => ({ usePwaInstall: () => mocks.pwa }));
vi.mock("@/hooks/useAlerts", () => ({ useAlerts: () => ({ alerts: [] }) }));
vi.mock("@/components/auth/GoogleSignInButton", () => ({ GoogleSignInButton: () => null }));
vi.mock("sonner", () => ({ toast: { error: mocks.toastError } }));

beforeEach(() => {
  mocks.permission.permission = "granted";
  mocks.pwa.state = "unavailable";
  mocks.push.syncEnabled.mockResolvedValue(undefined);
  mocks.push.disableAll.mockResolvedValue(undefined);
});

afterEach(() => {
  vi.clearAllMocks();
});

describe("NotificationSettings", () => {
  it("syncs toggles with the server and disables everything when all are off", async () => {
    render(<NotificationSettings />);

    await userEvent.click(screen.getByRole("switch", { name: "Alertas de cidadãos próximos" }));
    expect(mocks.push.syncEnabled).toHaveBeenLastCalledWith({
      nearbyEnabled: false,
      climaticEnabled: true,
      civilDefenseEnabled: true,
    });

    await userEvent.click(screen.getByText("Alertas climáticos"));
    await userEvent.click(screen.getByRole("switch", { name: "Avisos graves da Defesa Civil" }));
    expect(mocks.push.disableAll).toHaveBeenCalled();

    await userEvent.click(screen.getByRole("radio", { name: "10 km" }));
    expect(getNotificationRadiusKm()).toBe(10);
  });

  it("warns when the server sync fails", async () => {
    mocks.push.syncEnabled.mockRejectedValue(new Error("offline"));
    render(<NotificationSettings />);

    await userEvent.click(screen.getByRole("switch", { name: "Alertas climáticos" }));

    await waitFor(() => expect(mocks.toastError).toHaveBeenCalledWith("Não foi possível atualizar as notificações."));
  });

  it("asks for permission and syncs once granted", async () => {
    mocks.permission.permission = "default";
    mocks.permission.request.mockResolvedValueOnce("granted").mockResolvedValueOnce("denied");
    render(<NotificationSettings />);

    await userEvent.click(screen.getByRole("button", { name: "Ativar notificações" }));
    await waitFor(() => expect(mocks.push.syncEnabled).toHaveBeenCalledTimes(1));
    await userEvent.click(screen.getByRole("button", { name: "Ativar notificações" }));
    expect(mocks.push.syncEnabled).toHaveBeenCalledTimes(1);
  });

  it("explains unsupported and blocked notifications", () => {
    mocks.permission.permission = "unsupported";
    const { rerender } = render(<NotificationSettings />);
    expect(screen.getByText("Notificações indisponíveis")).toBeInTheDocument();

    mocks.permission.permission = "denied";
    rerender(<NotificationSettings />);
    expect(screen.getByText("Notificações bloqueadas")).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "Alertas climáticos" })).toBeDisabled();
  });
});

describe("DisplaySettings", () => {
  it("persists map type and distance unit", async () => {
    render(<DisplaySettings />);

    await userEvent.click(screen.getByRole("radio", { name: "Satélite" }));
    await userEvent.click(screen.getByRole("radio", { name: "m" }));

    expect(getMapType()).toBe("satellite");
    expect(getDistanceUnit()).toBe("m");
  });
});

describe("PwaInstallCard", () => {
  it("hides itself when installation is not possible", () => {
    const { container } = render(<PwaInstallCard />);
    expect(container).toBeEmptyDOMElement();
  });

  it("offers the install prompt or iOS instructions", async () => {
    mocks.pwa.state = "installable";
    const { rerender } = render(<PwaInstallCard />);
    await userEvent.click(screen.getByRole("button", { name: "Instalar app" }));
    expect(mocks.pwa.promptInstall).toHaveBeenCalled();

    mocks.pwa.state = "ios-manual";
    rerender(<PwaInstallCard />);
    expect(screen.getByText(/Toque em Compartilhar no Safari/)).toBeInTheDocument();
  });
});

describe("AppInfo", () => {
  it("shows the version and opens the data sources", async () => {
    render(<AppInfo />);

    expect(screen.getByText("test")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Fontes de dados" }));
    expect(screen.getByText("CEMADEN")).toBeInTheDocument();
  });
});

describe("SettingsPage", () => {
  const handlers = () => ({
    onLogin: vi.fn().mockResolvedValue(undefined),
    onRegister: vi.fn().mockResolvedValue(undefined),
    onGoogleCredential: vi.fn().mockResolvedValue(undefined),
    onLogout: vi.fn(),
    onAdminClick: vi.fn(),
  });

  it("lets anonymous users sign in and closes the sheet afterwards", async () => {
    const props = handlers();
    render(<SettingsPage user={null} isAuthenticated={false} status="idle" error={null} {...props} />, {
      wrapper: MemoryRouter,
    });

    await userEvent.click(screen.getByRole("button", { name: "Entrar ou criar conta" }));
    await userEvent.type(screen.getByLabelText("E-mail"), "ana@x.com");
    await userEvent.type(screen.getByLabelText("Senha"), "12345678");
    await userEvent.click(screen.getByRole("button", { name: "Entrar" }));

    expect(props.onLogin).toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByLabelText("E-mail")).toBeNull());
  });

  it("shows the account and the admin entry for admins", async () => {
    const props = handlers();
    const user = { id: "1", email: "ana@x.com", name: "Ana", role: "ADMIN" as const };
    const { rerender } = render(<SettingsPage user={user} isAuthenticated status="idle" error={null} {...props} />, {
      wrapper: MemoryRouter,
    });

    await userEvent.click(screen.getByRole("button", { name: "Abrir" }));
    expect(props.onAdminClick).toHaveBeenCalled();

    rerender(<SettingsPage user={{ ...user, role: "USER" }} isAuthenticated status="pending" error={null} {...props} />);
    expect(screen.queryByText("Administração")).toBeNull();
  });
});
