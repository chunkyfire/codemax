import { describe, expect, it } from "vitest";
import { addUsage, summarizeCost, summarizeEuro, summarizeWorkflowEuro, usageUsdEstimate, usageCredits, type Usage, type CostEntry } from "@/lib/ai-cost";
describe("AI cost estimate", () => {
  it("combines historic and current second opinions without losing or double-counting costs", () => {
    const log: CostEntry[] = [
      { kind: "jev", at: "", letterHash: "h", usage: [{ model: "~typesafe/jev-latest", calls: 1, inTok: 100, outTok: 0, euro: 0.001 }] },
      { kind: "fallback", at: "", letterHash: "h", usage: [{ model: "openai/gpt-6-astra", calls: 1, inTok: 100, outTok: 100, euro: 0.02 }] },
      { kind: "astra", at: "", letterHash: "h", usage: [{ model: "openai/gpt-6-astra", calls: 1, inTok: 100, outTok: 100, euro: 0.08 }] },
      { kind: "gemini", at: "", letterHash: "h", usage: [{ model: "google/gemini-3.8-flash", calls: 1, inTok: 100, outTok: 100, euro: 0.0033 }] },
    ];
    const costs = summarizeWorkflowEuro(log);
    expect(costs.analysis.euro).toBeCloseTo(0.021, 10);
    expect(costs.secondOpinion.euro).toBeCloseTo(0.0833, 10);
    expect(costs.total.euro).toBeCloseTo(0.1043, 10);
    expect(costs.hasHistoricalSecondOpinion).toBe(true);
    expect(log[2]?.usage[0]?.model).toBe("openai/gpt-6-astra");
  });
  it("uses the stored exchange rate when a stored euro amount is absent", () => {
    const log: CostEntry[] = [{ kind: "gemini", at: "", letterHash: "h", usage: [{ model: "google/gemini-3.8-flash", calls: 1, inTok: 1, outTok: 1, cost: 0.12, costCurrency: "USD", usdPerEuro: 1.2 }] }];
    expect(summarizeWorkflowEuro(log).total.euro).toBeCloseTo(0.1, 10);
  });
  it("uses OpenRouter-reported USD, never historical credits as dollars", () => {
    expect(usageUsdEstimate({ model: "google/gemini-3.1-pro-preview", calls: 1, inTok: 1000, outTok: 100, cost: 0.01, costCurrency: "USD" })).toBe(0.01);
    expect(usageUsdEstimate({ model: "google/gemini-3.1-pro-preview", calls: 1, inTok: 1000, outTok: 100, cost: 100 })).toBeCloseTo(0.0032, 8);
    expect(usageUsdEstimate({ model: "~typesafe/jev-latest", calls: 1, inTok: 1000, outTok: 100 })).toBeCloseTo(0.000042, 8);
    expect(usageUsdEstimate({ model: "google/gemini-3.8-flash", calls: 1, inTok: 1000000, outTok: 1000000 })).toBeCloseTo(4.95, 8);
    expect(usageUsdEstimate({ model: "google/gemini-3.1-pro-preview", calls: 1, inTok: 200001, outTok: 100 })).toBeCloseTo(0.801804, 8);
  });
  it("sums dated euro amounts and estimates legacy usage with the ECB reference", () => {
    const log: CostEntry[] = [{ kind: "gemini", at: "", letterHash: "", usage: [{ model: "google/gemini-3.1-pro-preview", calls: 1, inTok: 1000, outTok: 100, costCurrency: "USD", euro: 0.03 }] }];
    expect(summarizeEuro(log, ["gemini"]).euro).toBe(0.03);
    expect(summarizeEuro([{ kind: "jev", at: "", letterHash: "", usage: [{ model: "typesafe/jev-1.13", calls: 1, inTok: 1000, outTok: 0, cost: 10 }] }], ["jev"]).euro).toBeCloseTo(0.000042 / 1.1172, 10);
  });
  it("uses Gemini catalogue rates and preserves gateway-reported costs", () => {
    expect(usageCredits({ model: "google/gemini-3.1-pro-preview", calls: 1, inTok: 1000, outTok: 100 })).toBeCloseTo(0.0128, 8);
    expect(usageCredits({ model: "google/gemini-3.1-pro-preview", calls: 1, inTok: 200001, outTok: 100 })).toBeCloseTo(3.207216, 8);
    expect(usageCredits({ model: "google/gemini-3.1-pro-preview", calls: 1, inTok: 1000, outTok: 100, cost: 0.01 })).toBe(0.01);
  });
  it("matches gateway-logged credits for Jev and GPT-Astra", () => {
    expect(usageCredits({ model: "typesafe/jev-1.13", calls: 1, inTok: 13761, outTok: 1490 })).toBeCloseTo(0.002311848, 7);
    expect(usageCredits({ model: "openai/gpt-6-astra", calls: 1, inTok: 4547, outTok: 7908 })).toBeCloseTo(1.80895, 3);
  });
  it("sums several calls and keeps second opinion separate", () => {
    const u: Usage[] = [];
    addUsage(u, "typesafe/jev-1.13", { input_tokens: 1000, output_tokens: 10 });
    addUsage(u, "typesafe/jev-1.13", { input_tokens: 2000, output_tokens: 10 });
    expect(u[0]).toMatchObject({ calls: 2, inTok: 3000 });
    const log: CostEntry[] = [{ kind: "jev", at: "", letterHash: "h", usage: u },
      { kind: "astra", at: "", letterHash: "h", usage: [{ model: "openai/gpt-6-astra", calls: 1, inTok: 100, outTok: 100 }] }];
    expect(summarizeCost(log, ["jev"]).credits).toBeCloseTo(3000 * 1.68e-7, 9);
    expect(summarizeCost(log, ["astra"]).credits).toBeCloseTo(0.025, 6);
  });
  it("unknown model or missing tokens is unknown, never invented", () => {
    expect(usageCredits({ model: "x/y", calls: 1, inTok: 1, outTok: 1 })).toBeNull();
    const u: Usage[] = []; addUsage(u, "typesafe/jev", undefined);
    expect(summarizeCost([{ kind: "jev", at: "", letterHash: "h", usage: u }], ["jev"]).credits).toBeNull();
  });
});
