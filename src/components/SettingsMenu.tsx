import { Settings } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { JEV_THRESHOLDS } from "@/lib/result-display";
import { cn } from "@/lib/utils";

/** Display-only settings; never changes preselection or stored results. */
export function SettingsMenu({ threshold, onChange }: { threshold: number; onChange: (t: number) => void }) {
  return <Popover>
    <PopoverTrigger asChild>
      <Button variant="outline" size="sm" className="h-10 gap-1.5" aria-label="Einstellungen">
        <Settings className="h-4 w-4" /> <span className="hidden sm:inline">Einstellungen</span>
      </Button>
    </PopoverTrigger>
    <PopoverContent align="end" className="w-64">
      <p className="text-sm font-semibold">Ziffern anzeigen ab Jev</p>
      <div role="radiogroup" aria-label="Ziffern anzeigen ab Jev" className="mt-2 grid grid-cols-3 gap-1">
        {JEV_THRESHOLDS.map((t) => <button key={t} type="button" role="radio" aria-checked={threshold === t}
          onClick={() => onChange(t)}
          className={cn("rounded-md border px-2 py-1.5 text-sm tabular-nums", threshold === t ? "border-primary bg-primary text-primary-foreground" : "hover:bg-accent")}>
          {Math.round(t * 100)} %</button>)}
      </div>
      <p className="mt-2 text-xs text-muted-foreground">Nur Anzeige. Die Vorauswahl bleibt bei 90 %, angehakte Ziffern bleiben sichtbar.</p>
    </PopoverContent>
  </Popover>;
}
