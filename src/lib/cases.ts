// Shared case storage. All access runs in server functions behind the password
// gate (requireGate) with the admin client; the tables have no public grants.
// Never log letter text.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireGate } from "@/lib/gate.functions";
import type { Database, Json } from "@/integrations/supabase/types";
import type { AnalyzeResult } from "@/lib/analyze.server";

export interface CaseSummary {
  id: string;
  title: string;
  setting: string;
  system: string;
  service_at: string | null;
  code_count: number;
  euro_total: number | null;
  created_by_email: string | null;
  created_at: string;
}
export interface CaseFull extends CaseSummary {
  patient_age: number | null;
  patient_sex: string | null;
  follow_contact: boolean | null;
  letter: string;
  result: AnalyzeResult;
  checked_ids: string[];
}

export function caseTitle(letter: string): string {
  const diag = /(?:Diagnosen?|Dx)\s*:?\s*\n?\s*([^\n]{3,80})/i.exec(letter)?.[1];
  const first = letter.split("\n").map((l) => l.trim()).find((l) => l.length > 3);
  return (diag ?? first ?? "Fall").replace(/^[-•*\d.)\s]+/, "").slice(0, 80);
}

const SUMMARY = "id,title,setting,system,service_at,code_count,euro_total,created_by_email,created_at";

const listCasesFn = createServerFn({ method: "GET" })
  .middleware([requireGate])
  .handler(async (): Promise<CaseSummary[]> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin.from("cases").select(SUMMARY).order("created_at", { ascending: false }).limit(500);
    if (error) throw error;
    return (data ?? []) as CaseSummary[];
  });

const getCaseFn = createServerFn({ method: "GET" })
  .middleware([requireGate])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data }): Promise<CaseFull> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row, error } = await supabaseAdmin.from("cases").select("*").eq("id", data.id).single();
    if (error) throw error;
    return row as unknown as CaseFull;
  });

const CreateInput = z.object({
  letter: z.string().min(1).max(60000),
  setting: z.string().max(10),
  system: z.string().max(10),
  service_at: z.string().nullable(),
  result: z.unknown(),
  checked_ids: z.array(z.string().max(40)).max(200),
  code_count: z.number().int().min(0),
  euro_total: z.number(),
  patient_age: z.number().int().min(0).max(120).nullable(),
  patient_sex: z.enum(["w", "m"]).nullable(),
  follow_contact: z.boolean(),
});

const createCaseFn = createServerFn({ method: "POST" })
  .middleware([requireGate])
  .inputValidator((d: unknown) => CreateInput.parse(d))
  .handler(async ({ data: v }): Promise<string> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin
      .from("cases")
      .insert({ ...v, result: v.result as NonNullable<Json>, title: caseTitle(v.letter) })
      .select("id")
      .single();
    if (error) throw error;
    return data.id;
  });

const UpdateInput = z.object({
  id: z.string().uuid(),
  title: z.string().max(120).optional(),
  setting: z.string().max(10).optional(),
  system: z.string().max(10).optional(),
  service_at: z.string().nullable().optional(),
  result: z.unknown().optional(),
  checked_ids: z.array(z.string().max(40)).max(200).optional(),
  code_count: z.number().int().min(0).optional(),
  euro_total: z.number().optional(),
  patient_age: z.number().int().min(0).max(120).nullable().optional(),
  patient_sex: z.enum(["w", "m"]).nullable().optional(),
  follow_contact: z.boolean().optional(),
  copied_ids: z.array(z.string().max(40)).max(400).optional(),
  copied_at: z.string().optional(),
});

const updateCaseFn = createServerFn({ method: "POST" })
  .middleware([requireGate])
  .inputValidator((d: unknown) => UpdateInput.parse(d))
  .handler(async ({ data: { id, ...v } }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const row = Object.fromEntries(
      Object.entries({ ...(v as Omit<typeof v, "result">), ...(v.result ? { result: v.result as Json } : {}), updated_at: new Date().toISOString() })
        .filter(([, x]) => x !== undefined),
    ) as Database["public"]["Tables"]["cases"]["Update"];
    const { error } = await supabaseAdmin.from("cases").update(row).eq("id", id);
    if (error) throw error;
  });

const deleteCaseFn = createServerFn({ method: "POST" })
  .middleware([requireGate])
  .inputValidator((d: unknown) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("cases").delete().eq("id", data.id);
    if (error) throw error;
  });

export async function listCases(): Promise<CaseSummary[]> {
  return listCasesFn();
}

export async function getCase(id: string): Promise<CaseFull> {
  return getCaseFn({ data: { id } });
}

export async function createCase(v: z.infer<typeof CreateInput> & { result: AnalyzeResult }): Promise<string> {
  return createCaseFn({ data: v });
}

export async function updateCase(
  id: string,
  v: Partial<Omit<z.infer<typeof UpdateInput>, "id" | "result"> & { result: AnalyzeResult }>,
) {
  await updateCaseFn({ data: { id, ...v } });
}

export async function deleteCase(id: string) {
  await deleteCaseFn({ data: { id } });
}
