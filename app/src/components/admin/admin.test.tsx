import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Users } from "lucide-react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { AdminAlertCard } from "@/components/admin/AdminAlertCard";
import { AdminAlertFilters } from "@/components/admin/AdminAlertFilters";
import { AlertChartsSection } from "@/components/admin/AlertChartsSection";
import { ApiStatusSection } from "@/components/admin/ApiStatusSection";
import { DailyAlertsChart } from "@/components/admin/DailyAlertsChart";
import { SchedulerStatusList } from "@/components/admin/SchedulerStatusList";
import { StatsCard } from "@/components/admin/StatsCard";
import { adminAlert, scheduler, timelinePoint } from "@/test/fixtures";

const navigate = vi.hoisted(() => vi.fn());
vi.mock("react-router-dom", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-router-dom")>()),
  useNavigate: () => navigate,
}));

describe("AdminAlertCard", () => {
  it.each([
    ["MODERATE", "Moderado"],
    ["SEVERE", "Grave"],
    ["CRITICAL", "Crítico"],
  ] as const)("labels %s alerts", (severity, label) => {
    render(<AdminAlertCard alert={adminAlert({ severity, active: severity !== "CRITICAL" })} />, {
      wrapper: MemoryRouter,
    });

    expect(screen.getByText(label)).toBeInTheDocument();
    expect(screen.getByText(severity === "CRITICAL" ? "Expirado" : "Ativo")).toBeInTheDocument();
  });

  it("opens photos, closes them and navigates to the map", async () => {
    render(
      <AdminAlertCard
        alert={adminAlert({ photoUrls: ["https://cdn/a.jpg", "/uploads/b.jpg", "uploads/c.jpg"] })}
      />,
      { wrapper: MemoryRouter },
    );
    const thumbnails = screen.getAllByAltText("Foto do alagamento");
    expect(thumbnails.map((img) => img.getAttribute("src"))).toEqual([
      "https://cdn/a.jpg",
      "http://localhost:8080/uploads/b.jpg",
      "http://localhost:8080/uploads/c.jpg",
    ]);

    await userEvent.click(thumbnails[0]);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await userEvent.click(screen.getByAltText("Foto ampliada do alagamento"));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Fechar" }));
    expect(screen.queryByRole("dialog")).toBeNull();

    await userEvent.click(thumbnails[1]);
    await userEvent.click(screen.getByRole("dialog"));
    expect(screen.queryByRole("dialog")).toBeNull();

    await userEvent.click(screen.getByRole("button", { name: /Ver no mapa/ }));
    expect(navigate).toHaveBeenCalledWith("/", { state: { focusLocation: { lat: -26.3, lng: -48.8 } } });
  });
});

describe("AdminAlertFilters", () => {
  it("emits every filter change", async () => {
    const handlers = {
      onActiveScopeChange: vi.fn(),
      onTypeChange: vi.fn(),
      onSeverityChange: vi.fn(),
      onOrderChange: vi.fn(),
    };
    render(<AdminAlertFilters activeScope="active" type="all" severity="all" order="recent" {...handlers} />);

    await userEvent.click(screen.getByRole("radio", { name: "Defesa Civil" }));
    await userEvent.click(screen.getByRole("radio", { name: "Crítico" }));
    await userEvent.click(screen.getByRole("radio", { name: "Mais antigos" }));
    await userEvent.click(screen.getAllByRole("radio", { name: "Todos" })[0]);

    expect(handlers.onTypeChange).toHaveBeenCalledWith("CIVIL_DEFENSE");
    expect(handlers.onSeverityChange).toHaveBeenCalledWith("CRITICAL");
    expect(handlers.onOrderChange).toHaveBeenCalledWith("old");
    expect(handlers.onActiveScopeChange).toHaveBeenCalledWith("all");
  });
});

describe("AlertChartsSection", () => {
  const props = { days: 7, onDaysChange: vi.fn(), onRetry: vi.fn() };

  it("shows loading and error states without data", async () => {
    const { rerender, container } = render(<AlertChartsSection timeline={[]} status="loading" {...props} />);
    expect(container.querySelector("[aria-busy='true']")).not.toBeNull();

    rerender(<AlertChartsSection timeline={[]} status="error" {...props} />);
    await userEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    expect(props.onRetry).toHaveBeenCalled();
  });

  it("celebrates quiet periods", () => {
    render(<AlertChartsSection timeline={[timelinePoint("2026-09-20")]} status="ready" {...props} />);

    expect(screen.getByText(/Nenhum alerta nos últimos 7 dias/)).toBeInTheDocument();
  });

  it("renders both charts and switches to tables", async () => {
    render(
      <AlertChartsSection
        timeline={[timelinePoint("2026-09-19", 1, 2, 0), timelinePoint("2026-09-20", 0, 0, 3)]}
        status="ready"
        {...props}
      />,
    );

    expect(screen.getByText("Alertas por dia")).toBeInTheDocument();
    expect(screen.getByText("Alertas por origem")).toBeInTheDocument();
    for (const toggle of screen.getAllByRole("button", { name: /Ver tabela/ })) {
      await userEvent.click(toggle);
    }
    expect(screen.getAllByRole("table")).toHaveLength(2);
    expect(screen.getAllByRole("button", { name: /Ver gráfico/ })).toHaveLength(2);

    await userEvent.click(screen.getByRole("radio", { name: "30 dias" }));
    expect(props.onDaysChange).toHaveBeenCalledWith(30);
  });
});

describe("DailyAlertsChart", () => {
  it("highlights the hovered bar and hides the tooltip when the mouse leaves", () => {
    const timeline = Array.from({ length: 10 }, (_, index) =>
      timelinePoint(`2026-09-${String(index + 10).padStart(2, "0")}`, index % 2, index === 4 ? 5 : 0, 0),
    );
    const { container } = render(<DailyAlertsChart timeline={timeline} />);
    // Cada barra é um botão rotulado "<data>: <n> alertas. <severidades>."
    const bars = screen.getAllByRole("button", { name: /^.+: .*alerta.*\.$/ });
    expect(bars).toHaveLength(10);

    fireEvent.pointerEnter(bars[4]);
    expect(screen.getByRole("tooltip")).toHaveTextContent("5 alertas");
    fireEvent.click(bars[1]);
    expect(screen.getByRole("tooltip")).toHaveTextContent("1 alerta");

    const area = container.querySelector(".relative.pt-6")!;
    fireEvent.pointerLeave(area, { pointerType: "touch" });
    expect(screen.getByRole("tooltip")).toBeInTheDocument();
    fireEvent.pointerLeave(area, { pointerType: "mouse" });
    expect(screen.queryByRole("tooltip")).toBeNull();

    fireEvent.focus(bars[2]);
    expect(screen.getByRole("tooltip")).toBeInTheDocument();
    fireEvent.blur(bars[2]);
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("spaces date labels for long periods", () => {
    const short = Array.from({ length: 5 }, (_, i) => timelinePoint(`2026-09-0${i + 1}`, 1));
    const long = Array.from({ length: 30 }, (_, i) => timelinePoint(`2026-08-${String(i + 1).padStart(2, "0")}`));

    const { container, rerender } = render(<DailyAlertsChart timeline={short} />);
    expect(container.querySelectorAll(".leading-4")).toHaveLength(5);

    rerender(<DailyAlertsChart timeline={long} dimmed />);
    expect(container.querySelectorAll(".leading-4")).toHaveLength(6);
  });
});

describe("ApiStatusSection", () => {
  const apiStatus = {
    status: "UP" as const,
    database: "UP" as const,
    startedAt: "2026-09-20T12:00:00Z",
    uptimeSeconds: 3600,
    timestamp: "2026-09-20T13:00:00Z",
    version: "1.2.3",
  };

  it("covers loading, ready, down and error states", () => {
    const { rerender } = render(<ApiStatusSection apiStatus={null} status="loading" />);
    expect(screen.getByText("Carregando")).toBeInTheDocument();
    expect(screen.getByText("Carregando estado atual da API.")).toBeInTheDocument();

    rerender(<ApiStatusSection apiStatus={apiStatus} status="ready" />);
    expect(screen.getByText("60 min")).toBeInTheDocument();
    expect(screen.getByText(/API em up desde/)).toBeInTheDocument();

    rerender(<ApiStatusSection apiStatus={{ ...apiStatus, status: "DOWN" }} status="ready" />);
    expect(screen.getByText("DOWN")).toHaveClass("text-severity-critical");

    rerender(<ApiStatusSection apiStatus={null} status="error" />);
    expect(screen.getByText("Indisponível")).toBeInTheDocument();
    expect(screen.getByText("Não foi possível consultar o estado atual da API.")).toBeInTheDocument();
  });
});

describe("SchedulerStatusList", () => {
  it("renders loading, error and every scheduler state", () => {
    const now = Date.now();
    const iso = (offset: number) => new Date(now + offset).toISOString();
    const { rerender } = render(<SchedulerStatusList schedulers={[]} />);
    expect(screen.getByText("Carregando schedulers...")).toBeInTheDocument();

    rerender(<SchedulerStatusList schedulers={[]} status="error" />);
    expect(screen.getByText(/Não foi possível carregar o status/)).toBeInTheDocument();

    rerender(
      <SchedulerStatusList
        status="ready"
        schedulers={[
          scheduler({ id: "a" }),
          scheduler({
            id: "b",
            status: "OK",
            lastRunAt: iso(-60_000),
            nextExpectedRunAt: iso(240_000),
            lastDurationMs: 42,
            runCount: 3,
          }),
          scheduler({ id: "c", status: "FAILING", lastErrorAt: iso(-60_000), lastErrorMessage: "boom" }),
          scheduler({ id: "d", status: "LATE" }),
        ]}
      />,
    );

    expect(screen.getByText("42 ms")).toBeInTheDocument();
    expect(screen.getByText("boom")).toBeInTheDocument();
    expect(screen.getByText("Falhando")).toBeInTheDocument();
    expect(screen.getByText("Atrasado")).toBeInTheDocument();
    expect(screen.getAllByText("Nunca").length).toBeGreaterThan(0);
  });
});

describe("StatsCard", () => {
  it("renders with and without icon and description", () => {
    const { rerender, container } = render(
      <StatsCard label="Usuários" value="10" description="ativos" icon={Users} tone="blue" />,
    );
    expect(screen.getByText("ativos")).toBeInTheDocument();
    expect(container.querySelector(".text-blue-600")).not.toBeNull();

    rerender(<StatsCard label="Usuários" value="10" />);
    expect(screen.queryByText("ativos")).toBeNull();
  });
});
