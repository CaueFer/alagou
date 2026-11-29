// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";

async function loadApiBaseUrl(): Promise<string> {
  vi.resetModules();
  const { API_BASE_URL } = await import("@/lib/constants");
  return API_BASE_URL;
}

describe("API_BASE_URL outside the browser", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("falls back to localhost", async () => {
    vi.stubEnv("VITE_API_BASE_URL", undefined as unknown as string);
    expect(await loadApiBaseUrl()).toBe("http://localhost:8080");
  });

  it("uses the configured url", async () => {
    vi.stubEnv("VITE_API_BASE_URL", "https://api.alagou.app");
    expect(await loadApiBaseUrl()).toBe("https://api.alagou.app");
  });
});
