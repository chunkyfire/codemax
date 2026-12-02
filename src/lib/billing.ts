// Pilot: actual billing per case (separate table, so case autosave never overwrites it).
// All access runs in server functions behind the password gate (requireGate) with the admin client.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireGate } from "@/lib/gate.functions";
import type { Json } from "@/integrations/supabase/types";
import type { AnalyzeResult } from "@/lib/analyze.server";
import { isVisibleResult } from "@/lib/result-display";
import type { PilotCase, Review } from "@/lib/pilot";

export interface Billing {
  case_id: string;
  billed: string[];
  raw: string;
  independent: boolean;
  review: Record<string, Review>;
}
export const BILLING_KEY = (id: string) => ["billing", id];
export const PILOT_KEY = ["pilot"];

const ReviewMap = z.record(z.string(), z.enum(["berechtigt", "unberechtigt"]));

const getBillingFn = createServerFn({ method: "GET" })
  .middleware([requireGate])
  .inputValidator((d: unknown) => z.object({ caseId: z.string().uuid() }).parse(d))
  .handler(async ({ data }): Promise<Billing | null> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row, error } = await supabaseAdmin.from("case_billing").select("case_id,billed,raw,independent,review").eq("case_id", data.caseId).maybeSingle();
    if (error) throw error;
    return (row as unknown as Billing) ?? null;
  });

const saveBillingFn = createServerFn({ method: "POST" })
  .middleware([requireGate])
  .inputValidator((d: unknown) =>
    z.object({
      case_id: z.string().uuid(),
      billed: z.array(z.string().max(40)).max(400),
      raw: z.string().max(20000),
      independent: z.boolean(),
      review: ReviewMap,
    }).parse(d),
  )
  .handler(async ({ data: b }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("case_billing")
      .upsert({ ...b, review: b.review as unknown as NonNullable<Json> }, { onConflict: "case_id" });
    if (error) throw error;
  });

const setReviewFn = createServerFn({ method: "POST" })
  .middleware([requireGate])
  .inputValidator((d: unknown) => z.object({ caseId: z.string().uuid(), review: ReviewMap }).parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("case_billing").update({ review: data.review as unknown as NonNullable<Json> }).eq("case_id", data.caseId);
    if (error) throw error;
  });

const deleteBillingFn = createServerFn({ method: "POST" })
  .middleware([requireGate])
  .inputValidator((d: unknown) => z.object({ caseId: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("case_billing").delete().eq("case_id", data.caseId);
    if (error) throw error;
  });

const repeat = (id: string, n: number) => Array(Number.isInteger(n) && n >= 1 && n <= 10 ? n : 1).fill(id) as string[];

/** App sets of a stored analysis: V Vorschlag, S Auswahl (copied, else checked), E erkannt. */
export function appSets(result: AnalyzeResult | null, checked: string[], copied: string[] | null) {
  const items = (result?.items ?? []).filter((x) => isVisibleResult(x));
  const byId = new Map(items.map((i) => [i.id, i]));
  return {
    V: items.filter((i) => i.preselect).flatMap((i) => repeat(i.id, i.count)),
    S: copied ?? checked.flatMap((id) => repeat(id, byId.get(id)?.count ?? 1)),
    E: items.filter((i) => i.selectable).flatMap((i) => repeat(i.id, i.count)),
    labels: Object.fromEntries(items.map((i) => [i.id, i.label])) as Record<string, string>,
  };
}

export interface PilotRow extends PilotCase {
  labels: Record<string, string>;
}

const listPilotFn = createServerFn({ method: "GET" })
  .middleware([requireGate])
  .handler(async (): Promise<PilotRow[]> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin
      .from("case_billing")
      .select(
        "case_id,billed,independent,review,cases(id,title,created_at,service_at,setting,system,patient_age,patient_sex,follow_contact,result,checked_ids,copied_ids)",
      );
    if (error) throw error;
    return (data ?? []).flatMap((r: any) => {
      const c = r.cases;
      if (!c || !(r.billed ?? []).length) return [];
      const result = c.result as AnalyzeResult;
      const s = appSets(result, c.checked_ids ?? [], c.copied_ids ?? null);
      return [
        {
          id: c.id,
          title: c.title,
          created_at: c.created_at,
          service_at: c.service_at,
          setting: c.setting,
          system: c.system,
          age: c.patient_age,
          sex: c.patient_sex,
          follow: c.follow_contact,
          V: s.V,
          S: s.S,
          E: s.E,
          I: r.billed,
          review: (r.review ?? {}) as Record<string, Review>,
          independent: r.independent,
          rulesVersion: result?.rulesVersion ?? null,
          catalogVersion: result?.catalogVersion ?? null,
          labels: s.labels,
        },
      ];
    });
  });

export async function getBilling(caseId: string): Promise<Billing | null> {
  return getBillingFn({ data: { caseId } });
}

export async function saveBilling(b: Billing) {
  await saveBillingFn({ data: b });
}

export async function setReview(caseId: string, review: Record<string, Review>) {
  await setReviewFn({ data: { caseId, review } });
}

export async function deleteBilling(caseId: string) {
  await deleteBillingFn({ data: { caseId } });
}

/** All cases with an entered actual billing (only these count). */
export async function listPilot(): Promise<PilotRow[]> {
  return listPilotFn();
}
