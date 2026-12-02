import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireGate } from "./gate.functions";

/** Short catalogue labels for ids ("EBM:01210"); null = not in the catalogue ("unbekannt"). */
export const getLabels = createServerFn({ method: "POST" })
  .middleware([requireGate])
  .inputValidator((d: unknown) => z.object({ ids: z.array(z.string().max(20)).max(300) }).parse(d))
  .handler(async ({ data }): Promise<Record<string, string | null>> => {
    // Catalogue stays server-side; loaded only inside the handler.
    const { ENTRIES } = await import("./workbench");
    return Object.fromEntries(data.ids.map((id) => [id, ENTRIES.get(id)?.label ?? null]));
  });
