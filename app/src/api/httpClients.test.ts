import { afterEach, describe, expect, it, vi } from "vitest";
import {
  adminClient,
  alertClient,
  authClient,
  cameraClient,
  civilDefenseClient,
  presenceClient,
  pushClient,
  recentAlertsClient,
  weatherClient,
  zoneClient,
} from "@/api";
import { jsonResponse, mockFetch, textResponse } from "@/test/http";

const BASE = "http://localhost:8080";

const alertPayload = {
  id: 7,
  type: "USER",
  username: "Maria",
  severity: "SEVERE",
  lat: -26.3,
  lng: -48.8,
  photoUrls: ["/uploads/photos/a.jpg"],
  confirmationCount: 2,
  clearReportCount: 1,
  expirationDate: "2026-09-20T18:00:00Z",
  creationDate: "2026-09-20T15:00:00Z",
};

const authPayload = {
  token: "jwt",
  userId: 3,
  email: "ana@x.com",
  name: "ana.souza+news",
  pictureUrl: null,
  role: "ADMIN",
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("simple GET clients", () => {
  it.each([
    ["cameras", () => cameraClient.list(), "/api/cameras"],
    ["civil defense", () => civilDefenseClient.listNotices(), "/api/civil-defense/notices"],
    ["zones", () => zoneClient.list(), "/api/zones"],
    ["weather", () => weatherClient.getCurrent({ lat: -26.3, lng: -48.8 }), "/api/weather?lat=-26.3&lng=-48.8"],
  ])("%s returns the body and fails on errors", async (_name, call, path) => {
    const fetchMock = mockFetch(jsonResponse([{ ok: true }]), textResponse("", 500));

    await expect(call()).resolves.toEqual([{ ok: true }]);
    expect(fetchMock).toHaveBeenCalledWith(`${BASE}${path}`);
    await expect(call()).rejects.toThrow("failed with status 500");
  });

  it("maps recent alerts and their embedded user alert", async () => {
    mockFetch(
      jsonResponse([
        { id: "user-7", type: "USER", userAlert: alertPayload, civilDefenseNotice: null, climaticZone: null },
        { id: "climatic-x", type: "CLIMATIC", userAlert: null, civilDefenseNotice: null, climaticZone: {} },
      ]),
      textResponse("", 503),
    );

    const items = await recentAlertsClient.listRecent();

    expect(items[0].userAlert?.id).toBe("7");
    expect(items[1].userAlert).toBeNull();
    await expect(recentAlertsClient.listRecent()).rejects.toThrow("503");
  });
});

describe("alert client", () => {
  it("lists active alerts mapping anonymous users and photo urls", async () => {
    mockFetch(jsonResponse([alertPayload, { ...alertPayload, id: 8, username: "Anônimo" }]));

    const alerts = await alertClient.listActive();

    expect(alerts[0]).toMatchObject({ id: "7", username: "Maria", photoUrls: [`${BASE}/uploads/photos/a.jpg`] });
    expect(alerts[1].username).toBeNull();
  });

  it("reports API error details and falls back to a generic message", async () => {
    mockFetch(jsonResponse({ error: "x", detail: "Fora da área" }, 422), textResponse("not json", 500));

    await expect(alertClient.listActive()).rejects.toThrow("Fora da área");
    await expect(alertClient.listActive()).rejects.toThrow("Não foi possível completar a operação.");
  });

  it("creates alerts as multipart with anonymous fallback", async () => {
    const fetchMock = mockFetch(jsonResponse(alertPayload), jsonResponse({ detail: "erro" }, 400));
    const photo = new File(["x"], "a.jpg", { type: "image/jpeg" });

    const created = await alertClient.create({
      username: "  ",
      severity: "SEVERE",
      location: { lat: -26.3, lng: -48.8 },
      photos: [photo],
    });

    expect(created.id).toBe("7");
    const body = fetchMock.mock.calls[0][1].body as FormData;
    expect(body.get("username")).toBe("Anônimo");
    expect(body.get("photos")).toBeInstanceOf(File);
    await expect(
      alertClient.create({ username: "Ana", severity: "MODERATE", location: { lat: 0, lng: 0 }, photos: [] }),
    ).rejects.toThrow("erro");
  });

  it("confirms using the sanitized account name and refetches the alert", async () => {
    localStorage.setItem(
      "alagou.auth.session",
      JSON.stringify({ token: "t", user: { id: "1", email: "a@b.c", name: "ana.souza", role: "USER" } }),
    );
    const fetchMock = mockFetch(jsonResponse({}), jsonResponse(alertPayload));

    const alert = await alertClient.confirm("7");

    expect(fetchMock.mock.calls[0][0]).toBe(`${BASE}/api/alerts/7/confirmations?username=ana%20souza`);
    expect(alert.confirmationCount).toBe(2);
  });

  it("uses the device name when the account name has nothing usable", async () => {
    localStorage.setItem(
      "alagou.auth.session",
      JSON.stringify({ token: "t", user: { id: "1", email: "a@b.c", name: "...", role: "USER" } }),
    );
    localStorage.setItem("alagou.device.username", "Anônimo-abcd");
    const fetchMock = mockFetch(jsonResponse({}, 409));

    await expect(alertClient.confirm("7")).rejects.toThrow();
    expect(fetchMock.mock.calls[0][0]).toContain("username=An%C3%B4nimo-abcd");
  });

  it("reports clears and handles deactivation", async () => {
    mockFetch(
      jsonResponse({ alertDeactivated: true }),
      jsonResponse({ alertDeactivated: false }),
      jsonResponse(alertPayload),
      jsonResponse({}, 429),
      jsonResponse({ alertDeactivated: false }),
      jsonResponse({ detail: "sumiu" }, 404),
    );

    await expect(alertClient.reportClear("7")).resolves.toEqual({ alert: null, removed: true });
    const kept = await alertClient.reportClear("7");
    expect(kept.removed).toBe(false);
    expect(kept.alert?.id).toBe("7");
    await expect(alertClient.reportClear("7")).rejects.toThrow();
    await expect(alertClient.reportClear("7")).rejects.toThrow("sumiu");
  });
});

describe("auth client", () => {
  it("registers, logs in and stores the session", async () => {
    const fetchMock = mockFetch(
      jsonResponse(authPayload),
      jsonResponse({ ...authPayload, role: undefined, pictureUrl: "p.png" }),
      jsonResponse(authPayload),
    );

    const registered = await authClient.register({ email: "ana@x.com", password: "12345678" });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ name: "ana" });
    expect(registered.user.role).toBe("ADMIN");

    const loggedIn = await authClient.login({ email: "ana@x.com", password: "12345678" });
    expect(loggedIn.user).toMatchObject({ role: "USER", pictureUrl: "p.png" });

    await authClient.loginWithGoogle("google-token");
    expect(fetchMock.mock.calls[2][0]).toBe(`${BASE}/api/auth/google`);
    expect(authClient.getSession()?.token).toBe("jwt");

    await authClient.logout();
    expect(authClient.getSession()).toBeNull();
  });

  it("reads legacy sessions without role and ignores corrupt storage", () => {
    localStorage.setItem("alagou.auth.session", JSON.stringify({ token: "t", user: { id: "1" } }));
    expect(authClient.getSession()?.user.role).toBe("USER");

    localStorage.setItem("alagou.auth.session", "{corrupt");
    expect(authClient.getSession()).toBeNull();
  });

  it("surfaces login errors", async () => {
    mockFetch(jsonResponse({ detail: "Credenciais inválidas" }, 401), textResponse("", 500));

    await expect(authClient.login({ email: "a@b.c", password: "x" })).rejects.toThrow("Credenciais inválidas");
    await expect(authClient.login({ email: "a@b.c", password: "x" })).rejects.toThrow(
      "Não foi possível completar a operação.",
    );
  });
});

describe("admin client", () => {
  it("sends the bearer token and normalizes counters", async () => {
    localStorage.setItem("alagou.auth.session", JSON.stringify({ token: "jwt", user: { id: "1", role: "ADMIN" } }));
    const fetchMock = mockFetch(
      jsonResponse({ totalUsers: 1, alertsByType: { USER: "3" }, alertsBySeverity: undefined }),
    );

    const overview = await adminClient.getOverview();

    expect(fetchMock.mock.calls[0][1].headers).toEqual({ Authorization: "Bearer jwt" });
    expect(overview.alertsByType).toEqual({ USER: 3 });
    expect(overview.alertsBySeverity).toEqual({});
  });

  it("builds alert queries and maps rows", async () => {
    const fetchMock = mockFetch(jsonResponse([{ ...alertPayload, active: true }]), jsonResponse([]));

    const rows = await adminClient.listAlerts({ active: false, type: "USER", severity: "CRITICAL", order: "old", limit: 10 });
    await adminClient.listAlerts();

    expect(fetchMock.mock.calls[0][0]).toBe(
      `${BASE}/api/admin/alerts?active=false&type=USER&severity=CRITICAL&order=old&limit=10`,
    );
    expect(fetchMock.mock.calls[0][1].headers).toBeUndefined();
    expect(fetchMock.mock.calls[1][0]).toBe(`${BASE}/api/admin/alerts`);
    expect(rows[0]).toMatchObject({ id: "7", active: true, location: { lat: -26.3, lng: -48.8 } });
  });

  it("fetches timeline, schedulers and status", async () => {
    const fetchMock = mockFetch(jsonResponse([]), jsonResponse([]), jsonResponse({ status: "UP" }));

    await adminClient.getAlertTimeline(30);
    await adminClient.listSchedulers();
    expect(await adminClient.getStatus()).toEqual({ status: "UP" });
    expect(fetchMock.mock.calls[0][0]).toBe(`${BASE}/api/admin/alerts/timeline?days=30`);
  });

  it.each([
    [401, "Você precisa entrar novamente."],
    [403, "Acesso restrito."],
    [500, "Não foi possível completar a operação."],
  ])("maps status %i to a friendly message", async (status, message) => {
    mockFetch(textResponse("", status), jsonResponse({ detail: "detalhe" }, status));

    await expect(adminClient.getStatus()).rejects.toThrow(message);
    await expect(adminClient.getStatus()).rejects.toThrow("detalhe");
  });
});

describe("presence and push clients", () => {
  it("sends heartbeats", async () => {
    mockFetch(jsonResponse({ activeUsers: 4 }), jsonResponse({ detail: "deviceId inválido" }, 400));

    await expect(presenceClient.sendHeartbeat("id")).resolves.toEqual({ activeUsers: 4 });
    await expect(presenceClient.sendHeartbeat("id")).rejects.toThrow("deviceId inválido");
  });

  it("manages push subscriptions", async () => {
    const payload = {
      endpoint: "https://push",
      keys: { p256dh: "p", auth: "a" },
      nearbyEnabled: true,
      climaticEnabled: true,
      civilDefenseEnabled: false,
    };
    const fetchMock = mockFetch(
      jsonResponse({ key: "vapid" }),
      jsonResponse(undefined, 201),
      jsonResponse(undefined, 200),
      jsonResponse(undefined, 204),
      textResponse("", 500),
      jsonResponse({ detail: "push off" }, 503),
      textResponse("", 500),
    );

    await expect(pushClient.getVapidPublicKey()).resolves.toBe("vapid");
    await pushClient.upsertSubscription(payload);
    await pushClient.updateSubscription(payload);
    await pushClient.deleteSubscription("https://push");
    expect(fetchMock.mock.calls.map((call) => call[1]?.method)).toEqual([undefined, "POST", "PUT", "DELETE"]);

    await expect(pushClient.getVapidPublicKey()).rejects.toThrow("Não foi possível");
    await expect(pushClient.upsertSubscription(payload)).rejects.toThrow("push off");
    await expect(pushClient.deleteSubscription("https://push")).rejects.toThrow();
  });
});
