// Shared-password site gate. No accounts: everyone unlocks with SITE_PASSWORD.
// The password and session secret are server-only env vars; the client never sees either.
import { createMiddleware, createServerFn } from "@tanstack/react-start";
import { useSession } from "@tanstack/react-start/server";
import { z } from "zod";

type GateSession = { unlocked?: boolean };

// Read env inside the call: this module also loads in the browser, where process.env is absent.
function sessionConfig() {
  return {
    password: process.env["SESSION_SECRET"]!,
    name: "lisas-gate",
    maxAge: 60 * 60 * 24 * 30, // 30 days
    cookie: { httpOnly: true, secure: true, sameSite: "lax" as const, path: "/" },
  };
}

export const GATE_LOCKED_MESSAGE = "Gesperrt: Bitte zuerst mit dem Passwort entsperren.";

/** Server-function middleware: rejects every call while the site is locked. */
export const requireGate = createMiddleware({ type: "function" }).server(async ({ next }) => {
  const session = await useSession<GateSession>(sessionConfig());
  if (!session.data.unlocked) throw new Error(GATE_LOCKED_MESSAGE);
  return next();
});

export const unlockSite = createServerFn({ method: "POST" })
  .inputValidator((d: unknown) => z.object({ password: z.string().max(200) }).parse(d))
  .handler(async ({ data }) => {
    const expected = process.env["SITE_PASSWORD"];
    if (!expected) throw new Error("SITE_PASSWORD is not set");
    const { passwordMatches } = await import("./gate.server");
    if (!passwordMatches(data.password, expected)) return { ok: false as const }; // generic failure — reveal nothing more
    const session = await useSession<GateSession>(sessionConfig());
    await session.update({ unlocked: true });
    return { ok: true as const };
  });

export const isUnlocked = createServerFn({ method: "GET" }).handler(async () => {
  const session = await useSession<GateSession>(sessionConfig());
  return { unlocked: !!session.data.unlocked };
});

export const lockSite = createServerFn({ method: "POST" }).handler(async () => {
  const session = await useSession<GateSession>(sessionConfig());
  await session.clear();
  return { ok: true as const };
});
