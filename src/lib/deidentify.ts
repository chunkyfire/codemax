// Local, deterministic removal of direct identifiers from letter text.
// Runs in the browser before any server call; no network, no logging.
// Conservative by design: names are only replaced after explicit trigger words,
// so eponyms and clinical terms stay intact. Idempotent: placeholders are never
// matched again.

import { FIRST_NAMES } from "./deidentify-names";

export type Kind = "name" | "arzt" | "geburtsdatum" | "adresse" | "telefon" | "email" | "nummer";
export type DeidCounts = Record<Kind, number>;

const PH: Record<Kind, string> = {
  name: "[NAME]",
  arzt: "[ARZT]",
  geburtsdatum: "[GEBURTSDATUM]",
  adresse: "[ADRESSE]",
  telefon: "[TELEFON]",
  email: "[E-MAIL]",
  nummer: "[NUMMER]",
};

const W = String.raw`\p{Lu}[\p{Ll}ß]+(?:-\p{Lu}[\p{Ll}ß]+)?`;
const INIT = String.raw`(?:\p{Lu}\.\s*)*`;
const DATE = String.raw`\d{1,2}\.\s?\d{1,2}\.\s?(?:\d{4}|\d{2})(?!\d)`;
const MONTH = "Januar|Jänner|Februar|März|April|Mai|Juni|Juli|August|September|Oktober|November|Dezember";
const TITLE = String.raw`(?:(?:Univ\.-)?Prof\.(?:\s*Dr\.)?(?:\s*med\.)?(?:\s*(?:habil|dent|univ)\.)?|Priv\.-Doz\.(?:\s*Dr\.)?(?:\s*med\.)?|PD(?:\s*Dr\.)?(?:\s*med\.)?|Dr\.(?:\s*med\.)?(?:\s*(?:habil|dent|univ)\.)?|Dipl\.-Med\.|OÄ|OA|Oberärztin|Oberarzt|Chefärztin|Chefarzt|Assistenzärztin|Assistenzarzt|Fachärztin|Facharzt|Kollegin|Kollegen|Kollege)`;

/** Capitalised words that follow trigger words without being names. */
export const STOP = new Set(
  "Herr Herrn Frau Dr Prof Patient Patientin Patienten Pat Die Der Das Den Dem Des Ein Eine Einen Am Im In Bei Mit Seit Nach Zur Zum Von Vom Wurde Wurden War Ist Hat Kam Klagt Klagte Berichtet Gibt Zeigt Stellte Und Oder Aufnahme Vorstellung Name Vorname Nachname Geburtsdatum Datum Sehr Kollege Kollegin Med Notaufnahme Station Klinik Praxis".split(" "),
);
/** Never replaced globally, even when they appeared after a trigger. */
export const PROTECTED = new Set(
  "Crohn Parkinson Babinski Lasègue Murphy Glasgow Marcumar Alzheimer Basedow Hashimoto Cushing Addison Bechterew Raynaud Hodgkin Wilson Lyme Down Tourette Huntington Meniere Menière Barrett Bell Quincke Horner Kussmaul Cheyne Stokes Trendelenburg Lachman Romberg Kernig Brudzinski Homans Payr Glasgow Wells Duchenne".split(" "),
);

/** Role and relative words after which a name may follow (strict check in roleName). */
const ROLE_RE = String.raw`(?:Schwiegertochter|Schwiegersohn|Schwiegermutter|Schwiegervater|Lebensgefährtin|Lebensgefährte|Stationsärztin|Stationsarzt|Hausärztin|Hausarzt|Notfallsanitäterin|Notfallsanitäter|Rettungsassistentin|Rettungsassistent|Pflegekraft|Pflegerin|Pfleger|Betreuerin|Betreuer|Nachbarin|Nachbar|Partnerin|Partner|Ehefrau|Ehemann|Gattin|Gatte|Tochter|Sohn|Mutter|Vater|Bruder|Schwester|Enkelin|Enkel|Neffe|Nichte)`;
const MED_END = /(?:itis|om|ose|ie|ung|krebs|infarkt|karzinom|syndrom|ämie|urie|algie|pathie|insuffizienz|tumor|fraktur|ektomie|plegie|ismus|abusus|anfall|leiden|schaden|stenose|ulkus|ulcus|asthma|tion|steine?|ödem|blutung|zyste|polyp|operation|op)$/i;
const MED_WORDS = new Set(
  "Diabetes Asthma Demenz Apoplex Schlaganfall Hypertonus Hypertonie COPD Adipositas Epilepsie Krebs Insult Gicht Rheuma Migräne Depression Psoriasis Glaukom Herzinfarkt Herzfehler Herzinsuffizienz Fieber Husten Schmerzen Atemnot Übelkeit Erbrechen Durchfall Schwindel Infekt Thrombose Embolie Alkohol Nikotin Raucher Raucherin Herz Lunge Niere Leber Darm Magen Brust Prostata Haut Blut Zucker Mamma Colon Kolon Kolonkarzinom Leukämie Lymphom Melanom MS ALS KHK pAVK Herzrhythmusstörungen Vorhofflimmern Gesund Verstorben Unbekannt Keine Kein Ebenfalls Auch Selbst Väterlicherseits Mütterlicherseits Hier Dort Heute Gestern Bitte Lt Laut Zuhause Daheim Telefonisch".split(" "),
);
const plausibleSurname = (w: string) => !STOP.has(w) && !PROTECTED.has(w) && !MED_WORDS.has(w) && !MED_END.test(w);

const ok = (w: string | undefined) => !!w && !STOP.has(w.replace(/\.$/, ""));

export function deidentify(input: string): { text: string; counts: DeidCounts } {
  const counts: DeidCounts = { name: 0, arzt: 0, geburtsdatum: 0, adresse: 0, telefon: 0, email: 0, nummer: 0 };
  const patients = new Set<string>();
  const doctors = new Set<string>();
  let t = input;
  const rep = (re: RegExp, kind: Kind, keepGroup = true) => {
    t = t.replace(re, (...a) => {
      counts[kind]++;
      return (keepGroup && typeof a[1] === "string" ? a[1] : "") + PH[kind];
    });
  };

  // E-Mail, IBAN, Telefon
  rep(/()[\w.+-]+@[\w-]+(?:\.[\w-]+)+/gu, "email");
  rep(/()\bDE\d{2}(?:\s?\d{4}){4}\s?\d{2}\b/g, "nummer");
  rep(/(\b(?:Tel(?:efon)?|Fax|Mobil|Handy|Telefax|Tel\.-Nr|Durchwahl)\.?\s*(?:Nr\.?)?\s*:?\s*)\+?\(?\d[\d\s/().-]{4,}\d/gi, "telefon");
  rep(/()(?<![\w[])\+49[\d\s/()-]{6,}\d/g, "telefon");
  // Unlabelled numbers: never code ranges with a five-digit right side (01210-01212, 03220 / 03221).
  // German mobile numbers (015x/016x/017x) and numbers announced by "unter"/"Rückruf".
  rep(/()(?<![\w.,[])01[5-7]\d[ \t/-]?\d{6,8}(?![\d])/g, "telefon");
  rep(/(\b(?:unter|Rückruf(?:\s+unter)?|erreichbar)[ \t]+)(?:\+49[ \t]?|0)\d{2,5}[ \t/-]?\d[\d \t-]{3,}\d(?![\d])/g, "telefon");
  rep(/()(?<![\w.,[])0\d{2,5}[ \t]?[/-][ \t]?(?!\d{5}(?!\d))\d[\d \t-]{2,}\d\b/g, "telefon");

  // Geburtsdatum
  rep(new RegExp(String.raw`((?:\bgeb\.(?:\s*am)?|\bgeboren(?:\s+am)?|\bGeburtsdatum|\bGD|(?<![\w*])\*)\s*:?\s*)${DATE}`, "giu"), "geburtsdatum");

  // Nummern (labelled) and KVNR pattern
  rep(
    /(\b(?:Fall-?(?:nummer|nr\.?|ID)|Aufn(?:ahme)?\.?-?(?:nummer|nr\.?)|Patienten-?(?:nummer|nr\.?|ID)|Pat\.-?(?:Nr|ID)\.?|(?:Kranken)?[Vv]ersicherten-?(?:nummer|nr\.?)|KVNR|KV-Nr\.?|IK(?:-Nr\.?)?|Institutionskennzeichen|IBAN)\s*[:.]?\s*)(?=[A-Z0-9/-]*\d)[A-Z0-9][A-Z0-9/-]{2,}(?:\s\d{3,}(?!\.\d))*/g,
    "nummer",
  );
  rep(/()\b[A-Z]\d{9}\b/g, "nummer");

  // Adresse
  rep(
    new RegExp(String.raw`()(?:\p{Lu}[\p{L}-]*er\s+)?(?:\p{Lu}[\p{L}-]*?)?(?:straße|strasse|str\.|weg|platz|allee|gasse|ring|damm|ufer|Straße|Str\.|Weg|Platz|Allee|Gasse|Ring|Damm|Ufer)[ \t]*\d{1,4}[ \t]?[a-zA-Z]?\b`, "gu"),
    "adresse",
  );
  // PLZ + Ort only on one line, at line start (optional "D-") or after a separator / address placeholder.
  rep(new RegExp(String.raw`((?:^[ \t]*|(?:,|·|\||\[ADRESSE\])[ \t]*))(?:D-)?\d{5}[ \t]+${W}(?:[ \t](?:am|an der|im|bei|ob der)[ \t]${W})?`, "gmu"), "adresse");

  // Written-out birth date and street + number after an address word without a typical ending.
  rep(new RegExp(String.raw`((?:\bgeb\.|\bgeboren|\bGeburtsdatum|\bGeburtstag)(?:\s+am)?\s*:?\s*)\d{1,2}\.\s*(?:${MONTH})\s+\d{4}`, "giu"), "geburtsdatum");
  const streets = new Set<string>();
  t = t.replace(new RegExp(String.raw`(\b(?:wohnhaft|wohnt|Anschrift|Adresse|Wohnort|Wohnadresse)(?:\s+(?:in der|in|im|an der|am))?\s*:?\s*)(?:(?:Am|An der|An den|Im|In der|Auf dem|Auf der|Zum|Zur|Unter den)\s+)?\p{Lu}[\p{L}-]+(?:\s+\p{Lu}[\p{L}-]+)?[ \t]+\d{1,4}[ \t]?[a-z]?\b`, "gu"), (m, pre: string) => {
    streets.add(m.slice(pre.length));
    counts.adresse++;
    return pre + PH.adresse;
  });
  // The same street elsewhere (e.g. in the letter head) is replaced too.
  for (const st of streets) {
    const esc = st.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    rep(new RegExp(String.raw`()(?<![\p{L}\[])${esc}(?![\p{L}\d])`, "gu"), "adresse");
  }

  // Ärzte: salutation, titles, signature fields
  const doc = (re: RegExp) =>
    (t = t.replace(re, (_m, pre: string, n1: string, n2?: string) => {
      const last = n2 && ok(n2) ? n2 : n1;
      if (!ok(n1)) return _m;
      doctors.add(last);
      counts.arzt++;
      return pre + PH.arzt;
    }));
  doc(new RegExp(String.raw`(Sehr geehrte[rs]?\s+(?:Frau|Herrn?)\s+)(?!${TITLE})${INIT}(${W})()`, "gu"));
  doc(new RegExp(String.raw`(${TITLE}\s*)${INIT}(${W})(?:[ \t]+(${W}))?`, "gu"));
  doc(new RegExp(String.raw`(\b(?:Behandelnde[rs]?\s+Ärzt(?:in)?(?:\s*/\s*(?:Arzt|Ärztin))?|Unterschrift|gez\.)\s*:?\s+)${INIT}(${W})(?:[ \t]+(${W}))?`, "gu"));
  // Signature block after the closing greeting
  t = t.replace(/(Mit (?:freundlichen|kollegialen|besten) Grüßen[^\n]*\n)((?:[^\n]*\n?){1,3})/u, (_m, g: string, block: string) => {
    const lines = block.split("\n").map((l) => {
      const m = new RegExp(String.raw`^(\s*)${INIT}(${W})(?:\s+(${W}))?(?:\s+(${W}))?\s*$`, "u").exec(l);
      if (!m || !ok(m[2]) || STOP.has(m[2]!)) return l;
      doctors.add(m[4] ?? m[3] ?? m[2]!);
      counts.arzt++;
      return m[1] + PH.arzt;
    });
    return g + lines.join("\n");
  });

  // Angehörige, Pflege, Hausärzte: strict, so family history ("Mutter Mammakarzinom") stays.
  t = t.replace(
    new RegExp(String.raw`(\b${ROLE_RE}[ \t]+)(${W})(?:([ \t]+)(${W}))?(?=([^\n]{0,2}))`, "gu"),
    (m, pre: string, n1: string, sp?: string, n2?: string, next?: string) => {
      const n2ok = !!n2 && plausibleSurname(n2);
      if (FIRST_NAMES.has(n1)) {
        patients.add(n1);
        if (n2ok) patients.add(n2!);
        counts.name++;
        return pre + PH.name + (n2 && !n2ok ? sp! + n2 : "");
      }
      // Surname only: must be directly followed by a lowercase word or punctuation.
      const follow = n2 ? "" : next ?? "";
      if (!n2 && plausibleSurname(n1) && /^(?:[ \t]\p{Ll}|[.,;:!?)])/u.test(follow)) {
        patients.add(n1);
        counts.name++;
        return pre + PH.name;
      }
      return m;
    },
  );

  // Patienten
  const pat = (re: RegExp, pickFirst = false) =>
    (t = t.replace(re, (m, pre: string, n1: string, sep?: string, n2?: string) => {
      if (!ok(n1)) return m;
      const two = !!n2 && ok(n2);
      patients.add(pickFirst || (two && sep?.includes(",")) ? n1 : two ? n2! : n1);
      counts.name++;
      // A second word that is not a name ("Name: Becker, Vorname: …") stays.
      const rest = m.slice(pre.length + n1.length);
      return pre + PH.name + (n2 && !two ? rest.slice(rest.indexOf(n2)) : "");
    }));
  pat(new RegExp(String.raw`(\b(?:Patient(?:in)?|Patientenname|Name|Nachname|Vorname)\s*:\s*)(${W})(?:(,?[ \t]+)(${W}))?(?:[ \t]+${W})?`, "gu"));
  pat(new RegExp(String.raw`(\b(?:Herrn?|Frau|Patientin|Patienten|Patient|Pat\.)[ \t]+)${INIT}(${W})(?:([ \t]+)(${W}))?`, "gu"));
  pat(new RegExp(String.raw`(^[ \t]*)(${W})(,[ \t]+)(${W})(?=[ \t]*(?:,|\(|\*|geb|$))`, "gmu"), true);
  pat(new RegExp(String.raw`(^|[\s(])(${W})(?:([ \t]+)(${W}))?(?=,?[ \t]*\(?(?:geb\.|geboren|\*))`, "gmu"));

  // All further occurrences of recognised surnames
  const global = (names: Set<string>, kind: Kind) => {
    for (const n of names) {
      if (PROTECTED.has(n) || STOP.has(n)) continue;
      const esc = n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      rep(new RegExp(String.raw`()(?<![\p{L}\[])${esc}(?:s|')?(?![\p{L}])`, "gu"), kind);
    }
  };
  global(patients, "name");
  global(doctors, "arzt");

  return { text: t, counts };
}

const LABEL: Record<Kind, [string, string]> = {
  name: ["Name", "Namen"],
  arzt: ["Arztname", "Arztnamen"],
  geburtsdatum: ["Geburtsdatum", "Geburtsdaten"],
  adresse: ["Adresse", "Adressen"],
  telefon: ["Telefonnummer", "Telefonnummern"],
  email: ["E-Mail", "E-Mails"],
  nummer: ["Nummer", "Nummern"],
};

export function addCounts(a: DeidCounts, b: DeidCounts): DeidCounts {
  const o = { ...a };
  for (const k of Object.keys(b) as Kind[]) o[k] += b[k];
  return o;
}

/** "2 Namen · 1 Geburtsdatum" or null when nothing was removed. */
export function formatCounts(c: DeidCounts): string | null {
  const parts = (Object.keys(LABEL) as Kind[]).filter((k) => c[k] > 0).map((k) => `${c[k]} ${LABEL[k][c[k] === 1 ? 0 : 1]}`);
  return parts.length ? parts.join(" · ") : null;
}
