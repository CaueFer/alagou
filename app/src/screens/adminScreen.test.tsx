import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AdminScreen } from "@/screens/AdminScreen";
import { adminAlert } from "@/test/fixtures";

const m = vi.hoisted(() => ({
  navigate: vi.fn(),
  user: null as unknown,
  overview: { overview: null as unknown, status: "loading", refetch: vi.fn() },
  apiStatus: { apiStatus: null, status: "loading", refetch: vi.fn() },
  schedulers: { schedulers: [], status: "loading", refetch: vi.fn() },
  timeline: { timeline: [], status: "loading", refetch: vi.fn() },
  alerts: { alerts: [] as unknown[], status: "loading", refetch: vi.fn() },
  alertFilters: vi.fn(),
}));

vi.mock("react-router-dom", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-router-dom")>()),
  useNavigate: () => m.navigate,
}));
vi.mock("@/hooks/useAuth", () => ({ useAuth: () => ({ user: m.user }) }));
vi.mock("@/components/admin/SimulationPanel", () => ({ SimulationPanel: () => <div>Painel de simulação</div> }));
vi.mock("@/hooks/useAdminData", () => ({
  useAdminOverview: () => m.overview,
  useApiStatus: () => m.apiStatus,
  useSchedulerStatuses: () => m.schedulers,
  useAlertTimeline: () => m.timeline,
  useAdminAlerts: (filters: unknown) => {
    m.alertFilters(filters);
    return m.alerts;
  },
}));

beforeEach(() => {
  m.user = { id: "1", email: "admin@x.com", role: "ADMIN" };
  m.overview.status = "loading";
  m.overview.overview = null;
  m.alerts.status = "loading";
  m.alerts.alerts = [];
  for (const hook of [m.overview, m.apiStatus, m.schedulers, m.timeline, m.alerts]) {
    hook.refetch.mockResolvedValue(undefined);
  }
});

afterEach(() => {
  vi.clearAllMocks();
});

function renderAdmin() {
  return render(<AdminScreen />, { wrapper: MemoryRouter });
}

describe("AdminScreen", () => {
  it("blocks non admins", async () => {
    m.user = { id: "2", email: "u@x.com", role: "USER" };
    renderAdmin();

    expect(screen.getByText("Acesso restrito")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Voltar ao perfil" }));
    expect(m.navigate).toHaveBeenCalledWith("/perfil");
  });

  it("blocks anonymous visitors", () => {
    m.user = null;
    renderAdmin();

    expect(screen.getByText("Acesso restrito")).toBeInTheDocument();
  });

  it("shows placeholders while loading and refreshes everything", async () => {
    renderAdmin();

    expect(screen.getByText("admin@x.com")).toBeInTheDocument();
    expect(screen.getByText("Carregando alertas...")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Atualizar" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Atualizar" })).toBeEnabled());
    for (const hook of [m.overview, m.apiStatus, m.schedulers, m.timeline, m.alerts]) {
      expect(hook.refetch).toHaveBeenCalled();
    }

    await userEvent.click(screen.getByRole("button", { name: /Voltar ao perfil/ }));
    expect(m.navigate).toHaveBeenCalledWith("/perfil");
  });

  it("renders overview numbers, alerts and filters", async () => {
    m.user = { id: "1", email: "admin@x.com", name: "Admin", role: "ADMIN" };
    m.overview.status = "ready";
    m.overview.overview = {
      activeUsers: 4,
      totalUsers: 10,
      activeAlerts: 2,
      totalAlerts: 30,
      googleAccounts: 6,
      passwordAccounts: 4,
      totalConfirmations: 12,
      totalClearReports: 3,
      expiredAlerts: 28,
      totalCivilDefenseNotices: 5,
    };
    m.alerts.status = "ready";
    m.alerts.alerts = [adminAlert({ id: "a" })];
    renderAdmin();

    expect(screen.getByText("Admin")).toBeInTheDocument();
    expect(screen.getByText("28")).toBeInTheDocument();
    expect(screen.getByText("Maria")).toBeInTheDocument();

    await userEvent.click(screen.getAllByRole("radio", { name: "Todos" })[0]);
    await userEvent.click(screen.getByRole("radio", { name: "Defesa Civil" }));
    await userEvent.click(screen.getByRole("radio", { name: "Crítico" }));
    await userEvent.click(screen.getByRole("radio", { name: "Mais antigos" }));
    expect(m.alertFilters).toHaveBeenLastCalledWith({
      active: null,
      type: "CIVIL_DEFENSE",
      severity: "CRITICAL",
      order: "old",
    });

    await userEvent.click(screen.getByRole("radio", { name: "30 dias" }));
  });

  it("reports overview and alert failures and empty results", async () => {
    m.overview.status = "error";
    m.alerts.status = "error";
    const { rerender } = renderAdmin();

    expect(screen.getByText("Não foi possível carregar os alertas administrativos agora.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(m.overview.refetch).toHaveBeenCalled();

    m.alerts.status = "ready";
    rerender(<AdminScreen />);
    expect(screen.getByText("Nenhum alerta encontrado para os filtros atuais.")).toBeInTheDocument();
  });

  it("switches between the dashboard and the simulation tab", async () => {
    renderAdmin();

    expect(screen.queryByText("Painel de simulação")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("radio", { name: "Simulação" }));
    expect(screen.getByText("Painel de simulação")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 1, name: "Painel de operação" })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("radio", { name: "Painel" }));
    expect(screen.getByRole("heading", { level: 1, name: "Painel de operação" })).toBeInTheDocument();
  });

  it("opens straight on the simulation tab from the banner link", () => {
    render(
      <MemoryRouter initialEntries={["/admin?aba=simulacao"]}>
        <AdminScreen />
      </MemoryRouter>,
    );

    expect(screen.getByText("Painel de simulação")).toBeInTheDocument();
  });
});

