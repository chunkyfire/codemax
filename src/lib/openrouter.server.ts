import { createOpenAICompatible } from "@ai-sdk/openai-compatible";

/** Direct OpenRouter API (default once OPENROUTER_API_KEY is set). */
export const OPENROUTER_DIRECT_BASE = "https://openrouter.ai/api/v1";
/**
 * TRANSITIONAL: Lovable connector gateway, used only while OPENROUTER_API_KEY is unset so the
 * live app keeps working. Remove this path (and LOVABLE_API_KEY/UDC_OPENROUTER_API_KEY use)
 * once the direct key is set and verified.
 */
export const OPENROUTER_GATEWAY_BASE = "https://connector-gateway.lovable.dev/udc_openrouter/api/v1";

type Env = Record<string, string | undefined>;
export type OpenRouterRoute = { mode: "direct" | "gateway"; baseURL: string; headers: Record<string, string> };

/** Pick the route from env; the gateway connection key is never sent to OpenRouter directly. */
export function openRouterRoute(env: Env = process.env): OpenRouterRoute {
  const direct = env["OPENROUTER_API_KEY"];
  if (direct) {
    const baseURL = (env["OPENROUTER_BASE_URL"] || OPENROUTER_DIRECT_BASE).replace(/\/+$/, "");
    return { mode: "direct", baseURL, headers: { Authorization: `Bearer ${direct}`, "Content-Type": "application/json" } };
  }
  const key = env["LOVABLE_API_KEY"];
  const connection = env["UDC_OPENROUTER_API_KEY"];
  if (!key || !connection) throw new Error("OpenRouter-Zugang nicht konfiguriert.");
  return {
    mode: "gateway", baseURL: OPENROUTER_GATEWAY_BASE,
    headers: { Authorization: `Bearer ${key}`, "X-Connection-Api-Key": connection, "Content-Type": "application/json" },
  };
}

/** True when some AI route is configured (no throw). */
export function openRouterConfigured(env: Env = process.env): boolean {
  return Boolean(env["OPENROUTER_API_KEY"] || (env["LOVABLE_API_KEY"] && env["UDC_OPENROUTER_API_KEY"]));
}

export function openRouterBase(): string { return openRouterRoute().baseURL; }
export const OPENROUTER_JEV = "~typesafe/jev-latest";
export const OPENROUTER_GEMINI = "google/gemini-3.8-flash";

export function openRouterHeaders(): Record<string, string> { return openRouterRoute().headers; }

/** Capture only terminal usage, never letter or provider content. */
export function createOpenRouterProvider(onUsage?: (usage: unknown) => void) {
  const route = openRouterRoute();
  return createOpenAICompatible({
    name: "openrouter", baseURL: route.baseURL, headers: route.headers,
    fetch: async (input, init) => {
      const response = await fetch(input, init);
      if (!response.ok || !response.body || !onUsage) return response;
      let buffer = "";
      const decoder = new TextDecoder();
      const stream = response.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
        transform(chunk, controller) {
          buffer += decoder.decode(chunk, { stream: true });
          let end;
          while ((end = buffer.indexOf("\n")) >= 0) {
            const line = buffer.slice(0, end).trim();
            buffer = buffer.slice(end + 1);
            if (!line.startsWith("data:") || line.includes("[DONE]")) continue;
            try {
              const event = JSON.parse(line.slice(5));
              if (event.usage) onUsage(event.usage);
            } catch { /* Incomplete/non-JSON event; SDK owns protocol validation. */ }
          }
          controller.enqueue(chunk);
        },
      }));
      return new Response(stream, { status: response.status, headers: response.headers });
    },
  });
}