import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import App from "@/App";

vi.mock("@/screens/MapScreen", () => ({ MapScreen: () => <p>map screen</p> }));
vi.mock("@/screens/CamerasScreen", () => ({ CamerasScreen: () => null }));
vi.mock("@/screens/CivilDefenseScreen", () => ({ CivilDefenseScreen: () => null }));
vi.mock("@/screens/RecentAlertsScreen", () => ({ RecentAlertsScreen: () => null }));
vi.mock("@/screens/ProfileScreen", () => ({ ProfileScreen: () => null }));
vi.mock("@/screens/AdminScreen", () => ({ AdminScreen: () => null }));
vi.mock("@/hooks/usePresenceHeartbeat", () => ({ usePresenceHeartbeat: vi.fn() }));

describe("App", () => {
  it("renders the map route inside the layout", () => {
    render(<App />);

    expect(screen.getByText("map screen")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Perfil" })).toBeInTheDocument();
  });
});
