import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { FolderOpen, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { deleteCase, listCases, updateCase, type CaseSummary } from "@/lib/cases";
import { formatEuro } from "@/lib/fees";
import { cn } from "@/lib/utils";

export const CASES_KEY = ["cases"];

export function CaseList({
  currentId,
  onOpen,
  onNew,
}: {
  currentId: string | null;
  onOpen: (id: string) => void;
  onNew: () => void;
}) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const { data = [], isLoading } = useQuery({ queryKey: CASES_KEY, queryFn: listCases });
  const shown = data.filter((c) => !q || c.title.toLowerCase().includes(q.toLowerCase()));

  const remove = async (c: CaseSummary) => {
    if (!confirm(`Fall „${c.title}“ endgültig löschen?`)) return;
    await deleteCase(c.id);
    if (c.id === currentId) onNew();
    qc.invalidateQueries({ queryKey: CASES_KEY });
  };
  const rename = async (c: CaseSummary) => {
    const t = prompt("Neuer Fallname", c.title)?.trim();
    if (!t) return;
    await updateCase(c.id, { title: t.slice(0, 120) });
    qc.invalidateQueries({ queryKey: CASES_KEY });
  };
  const fmt = (s: string) =>
    new Date(s).toLocaleString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="outline" className="h-10 rounded-xl">
          <FolderOpen className="mr-2 h-4 w-4" />
          Fälle ({data.length})
        </Button>
      </SheetTrigger>
      <SheetContent side="left" className="flex w-full flex-col sm:max-w-md">
        <SheetHeader>
          <SheetTitle>Gespeicherte Fälle</SheetTitle>
        </SheetHeader>
        <div className="flex gap-2">
          <Input placeholder="Suchen …" value={q} onChange={(e) => setQ(e.target.value)} />
          <Button
            variant="secondary"
            onClick={() => {
              onNew();
              setOpen(false);
            }}
          >
            <Plus className="mr-1 h-4 w-4" />
            Neu
          </Button>
        </div>
        <div className="-mx-2 flex-1 overflow-y-auto">
          {isLoading && <Loader2 className="mx-auto mt-6 h-5 w-5 animate-spin text-muted-foreground" />}
          {!isLoading && !shown.length && (
            <p className="mt-6 text-center text-sm text-muted-foreground">Noch keine Fälle gespeichert.</p>
          )}
          {shown.map((c) => (
            <div
              key={c.id}
              className={cn(
                "group flex items-start gap-2 rounded-xl px-2 py-2.5 hover:bg-accent",
                c.id === currentId && "bg-secondary",
              )}
            >
              <button
                type="button"
                className="min-w-0 flex-1 text-left"
                onClick={() => {
                  onOpen(c.id);
                  setOpen(false);
                }}
              >
                <div className="truncate text-sm font-medium text-foreground">{c.title}</div>
                <div className="mt-0.5 text-xs text-muted-foreground">
                  {fmt(c.service_at ?? c.created_at)} · {c.setting === "na" ? "Notaufnahme" : "KV-Praxis"} ·{" "}
                  {c.system === "GOAE" ? "GOÄ" : "EBM"} · {c.code_count} Ziffern
                  {c.euro_total ? ` · ${formatEuro({ min: Number(c.euro_total), max: Number(c.euro_total), basis: "" })}` : ""}
                </div>
              </button>
              <button type="button" aria-label="Umbenennen" className="p-1 text-muted-foreground hover:text-foreground" onClick={() => rename(c)}>
                <Pencil className="h-4 w-4" />
              </button>
              <button type="button" aria-label="Löschen" className="p-1 text-muted-foreground hover:text-destructive" onClick={() => remove(c)}>
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      </SheetContent>
    </Sheet>
  );
}
