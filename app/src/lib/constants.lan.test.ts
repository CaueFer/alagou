// @vitest-environment-options {"url":"http://192.168.0.5:5173/"}
import { afterEach, describe, expect, it, vi } from "vitest";

async function loadApiBaseUrl(): Promise<string> {
  vi.resetModules();
  const { API_BASE_URL } = await import("@/lib/constants");
  return API_BASE_URL;
}

describe("API_BASE_URL when the app is opened from another device on the LAN", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("swaps a loopback configured host for the page host", async () => {
    vi.stubEnv("VITE_API_BASE_URL", "http://localhost:8080/");
    expect(await loadApiBaseUrl()).toBe("http://192.168.0.5:8080");
  });

  it("keeps a public configured host", async () => {
    vi.stubEnv("VITE_API_BASE_URL", "https://api.alagou.app");
    expect(await loadApiBaseUrl()).toBe("https://api.alagou.app");
  });

  it("keeps an unparseable configured value", async () => {
    vi.stubEnv("VITE_API_BASE_URL", "not a url");
    expect(await loadApiBaseUrl()).toBe("not a url");
  });
});
