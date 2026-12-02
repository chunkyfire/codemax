import fees from "@/data/fee-values.json";
import { ageClass, hasAgeClasses } from "./patient";
// Approximate comparison values only (no HVM quota, budget or hospital-specific deductions).

const F = fees as unknown as {
  goae_point_value: number;
  ebm: Record<string, { min: number; max: number }>;
  goae: Record<string, { points: number; factor: number }>;
};

export interface Euro {
  min: number;
  max: number;
  basis: string;
  /** Resolved age class (e.g. "Altersklasse 18–53 J. (03003)"). */
  ageClass?: string;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Euro value per id ("EBM:03000", "GOAE:410"), multiplied by count. null = no source value. */
export function feeEuro(id: string, count = 1, age: number | null = null): Euro | null {
  const [sys, code] = id.split(":");
  const n = Number.isInteger(count) && count >= 1 ? count : 1;
  if (sys === "EBM" && code && hasAgeClasses(code)) {
    const c = ageClass(code, age);
    if (c) return { min: r2(c.euro * n), max: r2(c.euro * n), basis: `EBM 2026/Q4, ${c.points} Punkte`, ageClass: c.label };
  }
  if (sys === "EBM" && code && F.ebm[code]) {
    const v = F.ebm[code]!;
    return { min: r2(v.min * n), max: r2(v.max * n), basis: "EBM 2026/Q4, Orientierungswert" };
  }
  if (sys === "GOAE" && code && F.goae[code]) {
    const v = F.goae[code]!;
    const e = r2(v.points * F.goae_point_value * v.factor * n);
    return { min: e, max: e, basis: `GOÄ ${v.points} Punkte × ${v.factor.toString().replace(".", ",")}` };
  }
  return null;
}

export const euroValue = (id: string, age: number | null = null) => feeEuro(id, 1, age)?.max ?? 0;

export function formatEuro(e: Euro | null): string {
  if (!e) return "—";
  const f = (n: number) => n.toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return e.min === e.max ? `ca. ${f(e.max)} €` : `ca. ${f(e.min)}–${f(e.max)} €`;
}

// --- service time ------------------------------------------------------------------

function easter(y: number): Date {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mo = Math.floor((h + l - 7 * m + 114) / 31), da = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(y, mo - 1, da));
}

/** Gesetzliche Feiertage NRW. */
export function isHolidayNRW(y: number, m: number, d: number): boolean {
  const fixed = ["1-1", "5-1", "10-3", "11-1", "12-25", "12-26"];
  if (fixed.includes(`${m}-${d}`)) return true;
  const e = easter(y).getTime();
  const t = Date.UTC(y, m - 1, d);
  return [-2, 1, 39, 50, 60].some((o) => e + o * 86400000 === t);
}

export interface ServiceTime {
  iso: string;
  weekday: number; // 0 = Sunday
  hour: number;
  minute: number;
  weekend: boolean;
  holiday: boolean;
  night: boolean; // 19:00–07:00
  /** EBM 01212: 19–7 Uhr, Sa/So, Feiertag, 24.12., 31.12. */
  emergencyII: boolean;
  /** Sa/So, Feiertag NRW, 24.12., 31.12. */
  specialDay: boolean;
  label: string;
  year: number;
  quarter: number;
}

/** Parse "YYYY-MM-DDTHH:mm" (local wall clock, no time zone conversion). */
export function parseServiceTime(iso: string | null | undefined): ServiceTime | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(iso ?? "");
  if (!m) return null;
  const [y, mo, d, h, mi] = m.slice(1).map(Number) as [number, number, number, number, number];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d || h > 23 || mi > 59) return null;
  const weekday = dt.getUTCDay();
  const weekend = weekday === 0 || weekday === 6;
  const holiday = isHolidayNRW(y, mo, d);
  const night = h >= 19 || h < 7;
  const xmas = mo === 12 && (d === 24 || d === 31);
  const wd = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"][weekday];
  const tags = [holiday && "Feiertag", weekend && "Wochenende", xmas && `${d}.12.`, night && "Nacht"].filter(Boolean);
  return {
    iso: iso as string,
    weekday,
    hour: h,
    minute: mi,
    weekend,
    holiday,
    night,
    emergencyII: night || weekend || holiday || xmas,
    specialDay: weekend || holiday || xmas,
    label: `${wd} ${d}.${mo}.${y} ${String(h).padStart(2, "0")}:${String(mi).padStart(2, "0")}${tags.length ? ` (${tags.join(", ")})` : ""}`,
    year: y,
    quarter: Math.ceil(mo / 3),
  } as ServiceTime;
}
