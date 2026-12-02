import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { Loader2, Lock } from "lucide-react";
import { unlockSite } from "@/lib/gate.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/unlock")({
  head: () => ({
    meta: [
      { title: "Freischalten – Lisas Liste" },
      { name: "description", content: "Zugang zu Lisas Liste mit dem gemeinsamen Passwort." },
      { property: "og:title", content: "Freischalten – Lisas Liste" },
      { property: "og:description", content: "Zugang zu Lisas Liste mit dem gemeinsamen Passwort." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Unlock,
});

function Unlock() {
  const router = useRouter();
  const unlock = useServerFn(unlockSite);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(false);
    try {
      const password = new FormData(e.currentTarget).get("password") as string;
      const { ok } = await unlock({ data: { password } });
      if (ok) {
        await router.invalidate();
        await router.navigate({ to: "/" });
      } else setError(true);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <form onSubmit={onSubmit} method="post" className="w-full max-w-sm space-y-5 rounded-2xl border bg-card p-8 shadow-sm">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold text-foreground">
            <Lock className="h-5 w-5 text-muted-foreground" />
            Lisas Liste
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">Bitte mit dem gemeinsamen Passwort freischalten.</p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="pw">Passwort</Label>
          <Input id="pw" name="password" type="password" required autoFocus autoComplete="current-password" />
        </div>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            Das Passwort stimmt nicht.
          </p>
        )}
        <Button type="submit" className="w-full" disabled={busy}>
          {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          Freischalten
        </Button>
      </form>
    </div>
  );
}
