import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SimulationBanner } from "@/components/layout/SimulationBanner";
import { setSimulationLevel } from "@/lib/simulation";

const m = vi.hoisted(() => ({ navigate: vi.fn() }));

vi.mock("react-router-dom", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-router-dom")>()),
  useNavigate: () => m.navigate,
}));

function signInAs(role: "USER" | "ADMIN") {
  localStorage.setItem(
    "alagou.auth.session",
    JSON.stringify({ token: "t", user: { id: "1", email: "a@b.c", name: "A", role } }),
  );
}

afterEach(() => {
  vi.clearAllMocks();
});

describe("SimulationBanner", () => {
  it("stays hidden while the simulation is off", () => {
    signInAs("ADMIN");
    const { container } = render(<SimulationBanner />, { wrapper: MemoryRouter });
    expect(container).toBeEmptyDOMElement();
  });

  it("warns the admin and links back to the slider", async () => {
    signInAs("ADMIN");
    setSimulationLevel(65);
    render(<SimulationBanner />, { wrapper: MemoryRouter });

    expect(screen.getByText("Simulação ativa · Tempestade (65)")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Simulação ativa/ }));
    expect(m.navigate).toHaveBeenCalledWith("/admin?aba=simulacao");

    act(() => setSimulationLevel(0));
    expect(screen.queryByText(/Simulação ativa/)).not.toBeInTheDocument();
  });

  it("never shows for regular users", () => {
    signInAs("USER");
    setSimulationLevel(100);
    const { container } = render(<SimulationBanner />, { wrapper: MemoryRouter });
    expect(container).toBeEmptyDOMElement();
  });

  it("follows changes made in another tab", () => {
    signInAs("ADMIN");
    render(<SimulationBanner />, { wrapper: MemoryRouter });

    act(() => {
      localStorage.setItem("alagou.admin.simulationLevel", "90");
      window.dispatchEvent(new StorageEvent("storage", { key: "alagou.admin.simulationLevel" }));
    });
    expect(screen.getByText(/Alagamento severo/)).toBeInTheDocument();

    act(() => {
      localStorage.setItem("alagou.admin.simulationLevel", "10");
      window.dispatchEvent(new StorageEvent("storage", { key: "outra.chave" }));
    });
    expect(screen.getByText(/Alagamento severo/)).toBeInTheDocument();
  });
});
