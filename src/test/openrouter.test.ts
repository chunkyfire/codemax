import { describe, expect, it } from "vitest";
import { OPENROUTER_DIRECT_BASE, OPENROUTER_GATEWAY_BASE, openRouterConfigured, openRouterRoute } from "@/lib/openrouter.server";

describe("OpenRouter route", () => {
  it("uses the direct API with the OpenRouter key when OPENROUTER_API_KEY is set", () => {
    const r = openRouterRoute({ OPENROUTER_API_KEY: "or-test", LOVABLE_API_KEY: "lov-test", UDC_OPENROUTER_API_KEY: "conn-test" });
    expect(r.mode).toBe("direct");
    expect(r.baseURL).toBe(OPENROUTER_DIRECT_BASE);
    expect(r.baseURL).toBe("https://openrouter.ai/api/v1");
    expect(r.headers["Authorization"]).toBe("Bearer or-test");
    expect(r.headers["X-Connection-Api-Key"]).toBeUndefined();
    expect(JSON.stringify(r.headers)).not.toContain("conn-test");
    expect(JSON.stringify(r.headers)).not.toContain("lov-test");
  });
  it("lets OPENROUTER_BASE_URL override the direct base", () => {
    expect(openRouterRoute({ OPENROUTER_API_KEY: "or-test", OPENROUTER_BASE_URL: "https://proxy.example/v1/" }).baseURL).toBe("https://proxy.example/v1");
  });
  it("does not need LOVABLE_API_KEY on the direct route", () => {
    expect(openRouterConfigured({ OPENROUTER_API_KEY: "or-test" })).toBe(true);
    expect(() => openRouterRoute({ OPENROUTER_API_KEY: "or-test" })).not.toThrow();
  });
  it("falls back to the connector gateway without a direct key", () => {
    const r = openRouterRoute({ LOVABLE_API_KEY: "lov-test", UDC_OPENROUTER_API_KEY: "conn-test" });
    expect(r.mode).toBe("gateway");
    expect(r.baseURL).toBe(OPENROUTER_GATEWAY_BASE);
    expect(r.headers["Authorization"]).toBe("Bearer lov-test");
    expect(r.headers["X-Connection-Api-Key"]).toBe("conn-test");
  });
  it("refuses when neither route is configured", () => {
    expect(openRouterConfigured({ LOVABLE_API_KEY: "lov-test" })).toBe(false);
    expect(() => openRouterRoute({})).toThrow();
  });
});
