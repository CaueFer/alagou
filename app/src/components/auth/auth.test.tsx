import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AccountSummary } from "@/components/auth/AccountSummary";
import { AuthForm } from "@/components/auth/AuthForm";
import { AuthSheet } from "@/components/auth/AuthSheet";
import { userAlert } from "@/test/fixtures";

const mocks = vi.hoisted(() => ({ navigate: vi.fn(), useAlerts: vi.fn(), googleClientId: "test-client-id" }));

vi.mock("react-router-dom", async (importOriginal) => ({
  ...(await importOriginal<typeof import("react-router-dom")>()),
  useNavigate: () => mocks.navigate,
}));
vi.mock("@/hooks/useAlerts", () => ({ useAlerts: mocks.useAlerts }));
vi.mock("@/lib/constants", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/constants")>();
  return {
    ...actual,
    get GOOGLE_CLIENT_ID() {
      return mocks.googleClientId;
    },
  };
});

function stubGoogle() {
  const google = { accounts: { id: { initialize: vi.fn(), renderButton: vi.fn() } } };
  window.google = google;
  return google.accounts.id;
}

afterEach(() => {
  delete window.google;
  mocks.googleClientId = "test-client-id";
  vi.clearAllMocks();
});

describe("AccountSummary", () => {
  it("lists the user's own alerts and navigates to them", async () => {
    mocks.useAlerts.mockReturnValue({
      alerts: [
        userAlert({ id: "1", username: " Ana " }),
        userAlert({ id: "2", username: "ana@x.com" }),
        userAlert({ id: "3", username: "Outro" }),
        userAlert({ id: "4", username: null }),
      ],
    });
    const onLogout = vi.fn();
    render(
      <AccountSummary
        user={{ id: "1", email: "ana@x.com", name: "Ana", pictureUrl: "p.png", createdAt: "2026-01-02T00:00:00Z", role: "USER" }}
        onLogout={onLogout}
      />,
      { wrapper: MemoryRouter },
    );

    expect(screen.getAllByRole("button", { name: "Ver" })).toHaveLength(2);
    expect(screen.getByText("Membro desde")).toBeInTheDocument();
    await userEvent.click(screen.getAllByRole("button", { name: "Ver" })[0]);
    expect(mocks.navigate).toHaveBeenCalledWith("/", { state: { focusLocation: { lat: -26.3, lng: -48.85 } } });

    await userEvent.click(screen.getByRole("button", { name: "Sair" }));
    expect(onLogout).toHaveBeenCalled();
  });

  it("invites users without alerts to create one", async () => {
    mocks.useAlerts.mockReturnValue({ alerts: [] });
    render(<AccountSummary user={{ id: "1", email: "ana@x.com", role: "USER" }} onLogout={vi.fn()} />, {
      wrapper: MemoryRouter,
    });

    expect(screen.getAllByText("ana@x.com")).toHaveLength(1);
    await userEvent.click(screen.getByRole("button", { name: /Criar relato no mapa/ }));
    expect(mocks.navigate).toHaveBeenCalledWith("/", { state: { createReport: true } });
  });
});

describe("AuthForm", () => {
  it("logs in, registers and swallows errors", async () => {
    stubGoogle();
    const onLogin = vi.fn().mockRejectedValue(new Error("bad"));
    const onRegister = vi.fn().mockResolvedValue(undefined);
    render(<AuthForm onLogin={onLogin} onRegister={onRegister} onGoogleCredential={vi.fn()} pending={false} error="Credenciais inválidas" />);

    await userEvent.type(screen.getByLabelText("E-mail"), "ana@x.com");
    await userEvent.type(screen.getByLabelText("Senha"), "12345678");
    await userEvent.click(screen.getByRole("button", { name: "Entrar" }));
    expect(onLogin).toHaveBeenCalledWith({ email: "ana@x.com", password: "12345678" });
    expect(screen.getByText("Credenciais inválidas")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("radio", { name: "Criar conta" }));
    expect(screen.getByLabelText("Senha")).toHaveAttribute("autocomplete", "new-password");
    await userEvent.click(screen.getByRole("button", { name: "Criar conta" }));
    expect(onRegister).toHaveBeenCalled();
  });

  it("forwards Google credentials and disables while pending", async () => {
    const google = stubGoogle();
    const onGoogleCredential = vi.fn().mockRejectedValue(new Error("google"));
    render(<AuthForm onLogin={vi.fn()} onRegister={vi.fn()} onGoogleCredential={onGoogleCredential} pending error={null} />);

    await waitFor(() => expect(google.renderButton).toHaveBeenCalled());
    const { callback } = google.initialize.mock.calls[0][0];
    act(() => callback({ credential: "id-token" }));
    expect(onGoogleCredential).toHaveBeenCalledWith("id-token");
    expect(screen.getByRole("button", { name: "Entrar" })).toBeDisabled();
  });

  it("hides the Google option when no client id is configured", () => {
    mocks.googleClientId = "";
    const google = stubGoogle();
    render(<AuthForm onLogin={vi.fn()} onRegister={vi.fn()} onGoogleCredential={vi.fn()} pending={false} error={null} />);

    expect(screen.queryByText("ou")).not.toBeInTheDocument();
    expect(google.renderButton).not.toHaveBeenCalled();
  });
});

describe("AuthSheet", () => {
  it("wraps the form in a drawer", () => {
    stubGoogle();
    render(
      <AuthSheet open onOpenChange={vi.fn()} onLogin={vi.fn()} onRegister={vi.fn()} onGoogleCredential={vi.fn()} pending={false} error={null} />,
    );

    expect(screen.getByText("Entrar ou criar conta")).toBeInTheDocument();
  });
});

describe("GoogleSignInButton script loading", () => {
  it("injects the Google script once and renders after it loads", async () => {
    vi.resetModules();
    const { GoogleSignInButton } = await import("@/components/auth/GoogleSignInButton");
    const first = render(<GoogleSignInButton onCredential={vi.fn()} />);
    first.unmount();
    render(<GoogleSignInButton onCredential={vi.fn()} />);

    const scripts = document.head.querySelectorAll("script[src='https://accounts.google.com/gsi/client']");
    expect(scripts).toHaveLength(1);
    const google = stubGoogle();
    await act(async () => {
      (scripts[0] as HTMLScriptElement).onload?.(new Event("load"));
    });

    expect(google.renderButton).toHaveBeenCalledTimes(1);
    scripts[0].remove();
  });

  it("renders nothing when the script fails and retries on the next mount", async () => {
    vi.resetModules();
    vi.stubGlobal("google", undefined);
    const { GoogleSignInButton } = await import("@/components/auth/GoogleSignInButton");
    const selector = "script[src='https://accounts.google.com/gsi/client']";
    const first = render(<GoogleSignInButton onCredential={vi.fn()} />);

    const failed = document.head.querySelector(selector) as HTMLScriptElement;
    await act(async () => {
      failed.onerror?.(new Event("error"));
    });

    expect(document.head.querySelector(selector)).toBeNull();
    expect(first.container.firstChild).toBeEmptyDOMElement();
    first.unmount();

    render(<GoogleSignInButton onCredential={vi.fn()} />);
    const retry = document.head.querySelector(selector);
    expect(retry).not.toBeNull();
    retry?.remove();
    vi.unstubAllGlobals();
  });
});
