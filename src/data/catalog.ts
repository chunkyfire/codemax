// Closed catalog of allowed codes. Replace TEST_CATALOG with the official JSON
// (same shape) once supplied. Until `complete` is true, results are flagged as
// test-only in the UI and must not be treated as a working analysis.

export type Gebuehrenordnung = "EBM" | "GOAE";
export type Setting = "kv" | "na";

export interface CatalogEntry {
  code: string;
  system: Gebuehrenordnung;
  settings: Setting[];
  family: string; // family id, see families
  title: string;
  criteria: string[]; // documented requirements to check against the letter
  sourceUrl: string;
}

export interface CatalogFamily {
  id: string;
  label: string; // short description used for candidate pre-selection
}

export interface Catalog {
  version: string;
  complete: boolean;
  families: CatalogFamily[];
  entries: CatalogEntry[];
  // Codes never proposed separately in the hausärztlichen EBM (KV-Praxis).
  kvHausarztExcluded: string[];
}

// TEST DATA ONLY — minimal synthetic sonography test case.
// Titles/criteria are placeholders to exercise the flow and MUST be replaced by
// the official catalog JSON before productive use.
export const TEST_CATALOG: Catalog = {
  version: "testfall-sonographie-0",
  complete: false,
  families: [
    { id: "sono", label: "Ultraschall / Sonographie" },
  ],
  entries: [
    {
      code: "33042",
      system: "EBM",
      settings: ["kv", "na"],
      family: "sono",
      title: "Sonographie des Abdomens (Testeintrag)",
      criteria: [
        "Sonographische Untersuchung des Abdomens bzw. dessen Organe wurde durchgeführt",
        "Ein Befund bzw. eine Bilddokumentation ist dokumentiert",
      ],
      sourceUrl: "https://www.kbv.de/html/online-ebm.php",
    },
    {
      code: "410",
      system: "GOAE",
      settings: ["kv", "na"],
      family: "sono",
      title: "Ultraschalluntersuchung eines Organs (Testeintrag)",
      criteria: [
        "Ultraschalluntersuchung mindestens eines Organs wurde durchgeführt",
        "Das untersuchte Organ ist benannt",
      ],
      sourceUrl: "https://www.gesetze-im-internet.de/go__1982/",
    },
    {
      code: "420",
      system: "GOAE",
      settings: ["kv", "na"],
      family: "sono",
      title: "Ultraschalluntersuchung weiterer Organe, je Organ (Testeintrag)",
      criteria: [
        "Zusätzlich zum ersten Organ wurde mindestens ein weiteres Organ sonographisch untersucht",
        "Die weiteren Organe sind einzeln benannt",
      ],
      sourceUrl: "https://www.gesetze-im-internet.de/go__1982/",
    },
  ],
  kvHausarztExcluded: ["03320", "02100", "02101"],
};

export const CATALOG: Catalog = TEST_CATALOG;
