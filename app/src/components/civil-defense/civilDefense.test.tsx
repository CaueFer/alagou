import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import { CivilDefenseList } from "@/components/civil-defense/CivilDefenseList";
import { RiskLevelFilter } from "@/components/civil-defense/RiskLevelFilter";
import { MobileViewport } from "@/components/layout/MobileViewport";
import { ScreenHeader } from "@/components/layout/ScreenHeader";
import { BottomNav } from "@/components/navigation/BottomNav";
import type { CivilDefenseNotice, RiskLevel } from "@/types/civilDefense";

const notice = (id: number, thumbnailUrl: string | null): CivilDefenseNotice => ({
  id,
  title: `Aviso ${id}`,
  excerpt: "",
  content: "",
  link: `https://joinville.sc.gov.br/${id}`,
  riskLevel: "ALERT",
  publishedAt: new Date().toISOString(),
  thumbnailUrl,
});

describe("CivilDefenseList", () => {
  it("covers loading, filtered, empty and populated states", () => {
    const { rerender, container } = render(<CivilDefenseList notices={[]} loading filtered={false} />);
    expect(screen.getByRole("status", { name: "Carregando avisos" })).toBeInTheDocument();
    expect(container.querySelectorAll(".aspect-video")).toHaveLength(2);

    rerender(<CivilDefenseList notices={[]} loading={false} filtered />);
    expect(screen.getByText("Nenhum aviso para os filtros selecionados.")).toBeInTheDocument();

    rerender(<CivilDefenseList notices={[]} loading={false} filtered={false} />);
    expect(screen.getByText("Joinville está segura.")).toBeInTheDocument();

    rerender(<CivilDefenseList notices={[notice(1, "t.jpg"), notice(2, null)]} loading={false} filtered={false} />);
    expect(screen.getByRole("link", { name: /Aviso 1/ })).toHaveAttribute("target", "_blank");
    expect(container.querySelectorAll("img")).toHaveLength(1);
  });
});

describe("RiskLevelFilter", () => {
  it("toggles risk levels", async () => {
    const onToggle = vi.fn();
    render(
      <RiskLevelFilter
        selected={new Set<RiskLevel>(["EMERGENCY"])}
        counts={{ EMERGENCY: 1, ALERT: 2, ATTENTION: 0, NONE: 3 }}
        onToggle={onToggle}
      />,
    );

    await userEvent.click(screen.getByRole("button", { name: /Alerta/ }));
    expect(onToggle).toHaveBeenCalledWith("ALERT");
    await userEvent.click(screen.getByRole("button", { name: /Informativo/ }));
    expect(onToggle).toHaveBeenCalledWith("NONE");
    expect(screen.getByRole("button", { name: /Emergência/ })).toHaveAttribute("aria-pressed", "true");
  });
});

describe("layout", () => {
  it("renders the viewport frame and header", () => {
    render(
      <MobileViewport>
        <ScreenHeader title="Alertas" description="Últimas horas" />
        <ScreenHeader title="Sem descrição" />
      </MobileViewport>,
    );

    expect(screen.getByRole("heading", { name: "Alertas" })).toBeInTheDocument();
    expect(screen.getByText("Últimas horas")).toBeInTheDocument();
  });

  it("highlights the active tab and re-measures on resize", () => {
    render(
      <MemoryRouter initialEntries={["/alertas"]}>
        <BottomNav />
      </MemoryRouter>,
    );

    expect(screen.getByRole("link", { name: "Alertas" })).toHaveClass("text-primary-foreground");
    expect(screen.getByRole("link", { name: "Mapa" })).toHaveClass("text-muted-foreground");
    window.dispatchEvent(new Event("resize"));
  });

  it("renders without a pill on unknown routes", () => {
    render(
      <MemoryRouter initialEntries={["/admin"]}>
        <BottomNav />
      </MemoryRouter>,
    );

    expect(screen.getAllByRole("link").every((link) => link.classList.contains("text-muted-foreground"))).toBe(true);
  });
});
