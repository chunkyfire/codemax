import { useState, type ReactNode } from "react";
import { ChevronDown, Check, HelpCircle, X } from "lucide-react";
import { ALTERNATIVE_TRAITS, fitStatus, jevPercent, manualSelectable, recommendedInGroup, type DisplayGroup } from "@/lib/result-display";
import type { ResultItem } from "@/lib/workbench";
import { feeEuro, formatEuro } from "@/lib/fees";
import { cn } from "@/lib/utils";
import { SoBadge, SoReason } from "@/components/SecondOpinion";

/** One-click choice among similar codes; arrow per row for a short deep dive. */
export function ResultAlternatives({ group, selected, age, onSelect, renderDetail, recommend = true, manual = false }: {
  group: DisplayGroup; selected: Set<string>; age: number | null; recommend?: boolean; manual?: boolean;
  onSelect: (item: ResultItem, checked: boolean) => void;
  renderDetail: (item: ResultItem) => ReactNode;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const chosen = group.items.find((it) => selected.has(it.id));
  const multi = group.items.length > 1;
  const rec = chosen || !recommend || !multi ? null : recommendedInGroup(group.items, age);
  return <li className="list-none px-3 py-3 sm:px-4" data-testid="alternative-group">
    {multi && <div className="mb-1.5 flex items-baseline justify-between gap-2 text-sm font-semibold">
      <span>{group.label}</span>
      <span className="text-xs font-normal text-muted-foreground">{chosen ? `Ausgewählt: ${chosen.code}` : "Bitte wählen"}</span>
    </div>}
    <div role={multi ? "radiogroup" : undefined} aria-label={multi ? group.label : undefined} className="grid gap-1">
      {group.items.map((it) => {
        const f = fitStatus(it);
        const isSel = selected.has(it.id);
        const can = (manual ? manualSelectable(it) : it.selectable) && !it.blocked;
        const isOpen = open === it.id;
        return <div key={it.id} className={cn("rounded-md border", isSel ? "border-primary bg-accent/40" : "border-transparent")}>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-1">
            <button type="button" role={multi ? "radio" : "checkbox"} aria-label={`Ziffer ${it.code} auswählen`} aria-checked={isSel} disabled={!can}
              onClick={() => onSelect(it, !isSel)}
              className={cn("grid grid-cols-[auto_auto_minmax(0,1fr)_auto] items-start gap-x-2 px-2 py-1.5 text-left",
                can ? "cursor-pointer" : "cursor-not-allowed opacity-70")}>
              <span className={cn("mt-1.5 flex h-4 w-4 items-center justify-center border", multi ? "rounded-full" : "rounded-sm", isSel ? "border-primary" : "border-muted-foreground/50")}>
                {isSel && <span className={cn("h-2 w-2 bg-primary", multi ? "rounded-full" : "rounded-[1px]")} />}
              </span>
              <span className="pt-1.5">{f.status === "ok" || isSel ? <Check className="h-3.5 w-3.5 text-primary" aria-label="erfüllt" />
                : f.status === "no" ? <X className="h-3.5 w-3.5 text-destructive" aria-label="nicht erfüllt" />
                : <HelpCircle className="h-3.5 w-3.5 text-warning" aria-label="offen" />}</span>
              <span className="min-w-0">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-lg font-bold">{it.code}{it.count > 1 ? ` ×${it.count}` : ""}</span>
                  {it.priority && <span className="h-2 w-2 shrink-0 rounded-sm bg-success/70" title="Lisas Liste" aria-label="Lisas Liste" role="img" />}
                  {rec?.id === it.id && <span className="rounded bg-primary/10 px-1.5 text-[11px] font-medium text-primary">empfohlen</span>}
                </span>
                <span className="block text-xs text-foreground/80">{ALTERNATIVE_TRAITS[it.id] ?? it.label}</span>
                {f.status !== "ok" && !isSel && f.reason && <span className="block truncate text-xs text-muted-foreground" title={f.reason}>{f.status === "no" ? "✕ " : "Offen: "}{f.reason}</span>}
                <SoReason id={it.id} />
              </span>
              <span className="flex flex-col items-end pt-1">
                <span className="font-mono font-semibold tabular-nums text-success">{formatEuro(feeEuro(it.id, it.count, age))}</span>
                {jevPercent(it) !== null && <span className={cn("text-[11px] tabular-nums leading-tight", jevPercent(it)! < 90 ? "font-medium text-warning-foreground" : "text-muted-foreground")}
                  title="Wie sicher Jev ist, dass der Brief diese Leistung belegt. Das ist keine Abrechnungsfreigabe.">Jev {jevPercent(it)} %</span>}
                <SoBadge id={it.id} />
              </span>
            </button>
            <button type="button" onClick={() => setOpen(isOpen ? null : it.id)} aria-expanded={isOpen}
              aria-label={`Details zu Ziffer ${it.code}`} className="p-2 text-muted-foreground hover:text-foreground">
              <ChevronDown className={cn("h-4 w-4 transition-transform", isOpen && "rotate-180")} />
            </button>
          </div>
          {isOpen && <div className="px-2 pb-2">{renderDetail(it)}</div>}
        </div>;
      })}
    </div>
  </li>;
}
