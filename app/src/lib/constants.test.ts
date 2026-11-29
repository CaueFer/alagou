import { afterEach, describe, expect, it, vi } from "vitest";

async function loadApiBaseUrl(): Promise<string> {
  vi.resetModules();
  const { API_BASE_URL } = await import("@/lib/constants");
  return API_BASE_URL;
}

describe("API_BASE_URL on a loopback page", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("targets port 8080 on the page host when nothing is configured", async () => {
    vi.stubEnv("VITE_API_BASE_URL", "");
    expect(await loadApiBaseUrl()).toBe("http://localhost:8080");
  });

  it("uses the configured url as is", async () => {
    vi.stubEnv("VITE_API_BASE_URL", "http://127.0.0.1:9000");
    expect(await loadApiBaseUrl()).toBe("http://127.0.0.1:9000");
  });
});
