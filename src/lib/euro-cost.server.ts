import { usageUsdEstimate, type Usage } from "./ai-cost";

// ECB reference snapshot, not a card settlement rate. Refreshed on new AI runs.
let rate = { usdPerEuro: 1.1172, date: "2026-10-30" };
let checkedAt = 0;
export async function stampEuroUsage(usage: Usage[]) {
  if (Date.now() - checkedAt > 3600000) {
    checkedAt = Date.now();
    try {
      const response = await fetch("https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml");
      if (response.ok) {
        const xml = await response.text();
        const date = xml.match(/time=['"]([\d-]+)['"]/)?.[1];
        const usd = Number(xml.match(/currency=['"]USD['"]\s+rate=['"]([\d.]+)['"]/)?.[1]);
        if (date && Number.isFinite(usd) && usd > 0) rate = { date, usdPerEuro: usd };
      }
    } catch { /* Keep dated last-known reference; never fail an analysis for FX. */ }
  }
  for (const row of usage) {
    const usd = usageUsdEstimate(row);
    row.euro = usd === null ? null : usd / rate.usdPerEuro;
    row.fxDate = rate.date;
    row.usdPerEuro = rate.usdPerEuro;
  }
}