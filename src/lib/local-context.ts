// Pure, deterministic letter parsing: clinical anchors → candidate selectors,
// grounded excerpts (exact letter substrings) and local case context.
// No network, no logging. Generic words ("Behandlung", "Untersuchung") are never anchors.

export type Sys = "EBM" | "SNR" | "GOAE";

export interface Selector {
  codes?: Partial<Record<Sys, string[]>> | undefined;
  /** Title regex, applied within the given system (and optional catalogue module regex). */
  titles?: { system: Sys; re: RegExp; module?: RegExp }[];
}

export interface AnchorGroup {
  id: string;
  label: string;
  /** All regexes must match within the same sentence. */
  all: RegExp[];
  select: Selector;
}

const LAB = /^(Labor|M\. Laboratoriumsuntersuchungen)$/;
const RAD = /^(Radiologie|O\. Strahlendiagnostik.*)$/;

const lab = (id: string, label: string, letterRe: RegExp, titleRe: RegExp, extra?: Selector["codes"]): AnchorGroup => ({
  id: `lab:${id}`,
  label: `Labor: ${label}`,
  all: [letterRe],
  select: {
    codes: extra,
    titles: [
      { system: "EBM", re: titleRe, module: LAB },
      { system: "GOAE", re: titleRe, module: LAB },
    ],
  },
});

const SONO = /(Sonograph\w*|Ultraschall\w*|\bSono\b|POCUS|B-Mode|FAST-Sono\w*|sonographisch)/i;

export const ANCHOR_GROUPS: AnchorGroup[] = [
  {
    id: "strep-a",
    label: "Strep-A-Schnelltest",
    all: [/(Strep(tokokken)?-?A-?Schnelltest|Streptokokken-?Schnelltest|Strep-?Test|Rachenabstrich-?Schnelltest|Strep-?A-?Test)/i],
    select: { codes: { EBM: ["32030", "32152"] } },
  },
  {
    id: "sono:hip",
    label: "Hüftsonographie",
    all: [/(Hüftsono\w*|Hüftultraschall\w*|Säuglingshüfte\w*|Hüft-?Sonographie)/i],
    select: { codes: { EBM: ["33050", "33051"] } },
  },
  {
    id: "schweregrad",
    label: "Schweregrad-Diagnose",
    all: [
      /(Pneumonie|Fraktur|Divertikulitis|Thrombose|\bTVT\b|hypertensive\w* (Krise|Entgleisung)|Angina pectoris|instabile\w* AP\b|\bACS\b|Commotio|\bSHT\b|Schädel-Hirn-Trauma|Demenz|Parkinson|\b(S42|S52|S62|S72|S82|S92|S06|I80|I1[0-5]|I20|J1[2-8]|K57|F0[0-2]|G30|G20)\.\d)/i,
    ],
    select: { codes: { EBM: ["01223", "01224", "01226"] } },
  },
  {
    id: "consultation",
    label: "Ärztliche Beratung",
    all: [/(Beratung|beraten|aufgeklärt|Aufklärung|Gespräch|Vorgehen (wurde )?besprochen)/i],
    select: { codes: { GOAE: ["1"] } },
  },
  {
    id: "physical-examination",
    label: "Körperliche Untersuchung",
    all: [
      /(körperlich\w* Untersuch\w*|symptombezogen\w* Untersuch\w*|Untersuchungsbefund|\b(Auskultation|Palpation|Perkussion)\b|Abdomen\s*:\s*weich|Pulmo\s*:\s*|Cor\s*:\s*|Patient(in)? (wurde )?untersucht)/i,
    ],
    select: { codes: { GOAE: ["5", "6", "7", "8"] } },
  },
  {
    id: "sono:abdomen",
    label: "Sonographie Abdomen",
    all: [SONO, /(Abdomen|Leber|Gallenblase|Milz|Niere|Pankreas|Harnblase|Retroperiton|Aorta|Bauch)/i],
    select: { codes: { EBM: ["33042"], GOAE: ["410", "420"] } },
  },
  {
    id: "sono:thyroid",
    label: "Sonographie Schilddrüse",
    all: [SONO, /Schilddrüse/i],
    select: { codes: { EBM: ["33012"], GOAE: ["410"] } },
  },
  {
    id: "sono:veins",
    label: "Venensonographie",
    all: [SONO, /(Vene|venös|Thrombose|Kompressions)/i],
    select: { codes: { EBM: ["33076"], GOAE: ["410", "401"] } },
  },
  {
    id: "sono:duplex",
    label: "Duplex",
    all: [/(Duplex|Doppler|farbkodiert)/i],
    select: {
      codes: { GOAE: ["401"] },
      titles: [{ system: "EBM", re: /Duplex/i, module: /Sonographie/ }],
    },
  },
  {
    id: "sono:echo",
    label: "Echokardiographie",
    all: [/(Echokardiograph\w*|\bEcho\b|\bTTE\b)/i],
    select: {
      titles: [
        { system: "EBM", re: /Echokardiograph/i },
        { system: "GOAE", re: /Echokardiograph/i },
      ],
    },
  },
  {
    id: "wound",
    label: "Wundversorgung",
    all: [
      /(Platzwunde|Risswunde|Schnittwunde|Schürfwunde|Bisswunde|Wundversorgung|Wundverschluss|Einzelknopfn\w*|genäht|Naht\b|Hautnaht|Steri-?Strip\w*|Wundkleber|Wunde)/i,
    ],
    select: {
      codes: {
        EBM: ["02300", "02301", "02302"],
        GOAE: ["2000", "2001", "2002", "2003", "2004", "2005", "2006"],
      },
    },
  },
  {
    id: "wound:threads",
    label: "Fäden/Klammern entfernt",
    all: [/(Fäden|Fadenzug|Fadenentfernung|Klammer\w* entfernt|Klammerentfernung)/i],
    select: { codes: { GOAE: ["2007"] } },
  },
  {
    id: "abscess",
    label: "Abszess/Inzision",
    all: [/(Abszess\w*|Inzision|inzidiert|gespalten|Spaltung)/i],
    select: { codes: { EBM: ["02301"], GOAE: ["2428", "2430"] } },
  },
  {
    id: "foreign-body",
    label: "Fremdkörper",
    all: [/Fremdkörper/i],
    select: {
      titles: [
        { system: "EBM", re: /Fremdkörper/i },
        { system: "GOAE", re: /Fremdkörper/i },
      ],
    },
  },
  {
    id: "ecg",
    label: "EKG",
    all: [/(\bEKG\b|Elektrokardiogra\w*|Ruhe-EKG|12-Kanal|Rhythmusstreifen)/i],
    select: { codes: { EBM: ["03320"], GOAE: ["650", "651"] } },
  },
  {
    id: "infusion",
    label: "Infusion",
    all: [/(Infusion\w*|NaCl 0,9|Ringer|Jonosteril|i\.\s?v\.\s?(gegeben|verabreicht|appliziert))/i],
    select: { codes: { EBM: ["02100", "02101"], GOAE: ["270", "271", "272", "273", "253"] } },
  },
  {
    id: "injection",
    label: "Injektion",
    all: [
      /(Injektion|injiziert|i\.\s?m\.|s\.\s?c\.|intramuskulär|subkutan|intravenös (gegeben|verabreicht|appliziert))/i,
    ],
    select: { codes: { GOAE: ["252", "253"] } },
  },
  {
    id: "blood-draw",
    label: "Blutentnahme",
    all: [/(Blutentnahme|Blut (wurde )?abgenommen|Blutabnahme|Venenpunktion|venöse Blut)/i],
    select: { codes: { GOAE: ["250"] } },
  },
  {
    id: "vaccination",
    label: "Impfung",
    all: [/(Impfung|geimpft|Impfstoff|Auffrischimpfung|Boostrix|Td-?Impf\w*|Influvac|Vaxigrip|Efluelda)/i],
    select: {
      codes: { SNR: ["89111", "89112", "89112Y", "89201R"], GOAE: ["375", "377"] },
    },
  },
  {
    id: "urine-strip",
    label: "Urinteststreifen",
    all: [/((Urin|Harn)[- ]?(stix|streifen|teststreifen|status)|U-?Stix|Teststreifen)/i],
    select: { codes: { EBM: ["32030", "32033"], GOAE: ["3511"] } },
  },
  {
    id: "pregnancy",
    label: "Schwangerschaftstest",
    all: [/(Schwangerschaftstest|β-?HCG|beta-?HCG|\bHCG\b)/i],
    select: { codes: { EBM: ["32132"], GOAE: ["3528"] } },
  },
  {
    id: "bga",
    label: "Blutgasanalyse",
    all: [/(\bBGA\b|Blutgas\w*|Säure-Basen)/i],
    select: { codes: { EBM: ["32247", "13256"], GOAE: ["3710"] } },
  },
  {
    id: "poct-glucose",
    label: "Blutzucker",
    all: [/(\bBZ\b|BZ-?Stix|Blutzucker|kapillär\w* Glu[ck]ose|Glukose|Glucose)/i],
    // 32025 only in the KV practice; 32057 + 32089 in the Notaufnahme (setting filter in workbench).
    select: { codes: { EBM: ["32025", "32057", "32089"], GOAE: ["3511"] } },
  },
  {
    id: "oximetry",
    label: "Pulsoxymetrie",
    all: [/(SpO2|Sauerstoffsättigung|Pulsoxy\w*|O2-Sättigung|Sättigung \d)/i],
    select: { codes: { GOAE: ["602"] } },
  },
  {
    id: "dressing",
    label: "Verband/Schiene",
    all: [
      /(Verband|verbunden|Kompressionsverband|Tape-?Verband|Schiene|geschient|Gips\w*|Orthese|Rucksackverband|Desault)/i,
    ],
    select: {
      codes: { GOAE: ["200", "204"] },
      titles: [
        { system: "EBM", re: /(fixierende[rn]? Verband|Schienen|Gips)/i },
        { system: "GOAE", re: /(Schiene|Gips|Verband)/i, module: /^[CL]\./ },
      ],
    },
  },
  {
    id: "externa",
    label: "Externa",
    all: [/(Salbe aufgetragen|Externa|eingecremt|großflächig aufgetragen)/i],
    select: { codes: { GOAE: ["209"] } },
  },
  {
    id: "reposition",
    label: "Reposition",
    all: [/(Reposition|reponiert|eingerenkt|Einrenkung)/i],
    select: {
      titles: [
        { system: "EBM", re: /Reposition/i },
        { system: "GOAE", re: /(Reposition|Einrenkung)/i },
      ],
    },
  },
  {
    id: "catheter",
    label: "Blasenkatheter",
    all: [
      /(Blasenkatheter|Dauerkatheter|transurethral\w*|\bDK\b|Katheterisierung der Harnblase|Einmalkatheter|Harnblasenkatheter)/i,
    ],
    select: {
      codes: { EBM: ["02323"] },
      titles: [
        { system: "EBM", re: /(Katheter.*Harnblase|Harnblase.*Katheter|Blasenkatheter)/i },
        {
          system: "GOAE",
          re: /(Katheter.*Harnblase|Harnblase.*Katheter|Blasenkatheter|Katheterisierung)/i,
        },
      ],
    },
  },
  {
    id: "neuro",
    label: "Neurologische Untersuchung",
    all: [/(neurologisch\w* (Untersuchung|Status|Befund)|Hirnnerven|Meningismus|Romberg|Finger-Nase)/i],
    select: { codes: { GOAE: ["800"] } },
  },
  {
    id: "report",
    label: "Bericht/Arztbrief",
    all: [/(Arztbrief|Befundbericht|Epikrise|Entlassbrief|Bericht an|ärztliche[rn]? Bericht)/i],
    select: { codes: { EBM: ["01600", "01601"], GOAE: ["75"] } },
  },
  {
    id: "au",
    label: "Arbeitsunfähigkeit",
    all: [/(Arbeitsunfähigkeit|AU-?Bescheinigung|krankgeschrieben|\bAU\b (bis|ausgestellt))/i],
    select: { codes: { GOAE: ["70"] } },
  },
  {
    id: "anticoag",
    label: "Orale Antikoagulation (VKA)",
    all: [/(Marcumar|Phenprocoumon|Falithrom|Warfarin|INR-?(Kontrolle|Wert|Einstellung))/i],
    select: { codes: { EBM: ["32015"] } },
  },
  {
    id: "spirometry",
    label: "Lungenfunktion",
    all: [/(Spirometr\w*|Lungenfunktion)/i],
    select: {
      titles: [
        { system: "EBM", re: /(Spirograph|Spirometr)/i },
        { system: "GOAE", re: /(Spirograph|Spirometr)/i },
      ],
    },
  },
  {
    id: "cardioversion",
    label: "Kardioversion/Defibrillation",
    all: [/(Kardioversion|Defibrillation|defibrilliert|kardiovertiert)/i],
    select: {
      titles: [
        { system: "EBM", re: /(Kardioversion|Defibrillation)/i },
        { system: "GOAE", re: /(Kardioversion|Defibrillation)/i },
      ],
    },
  },
  {
    id: "resuscitation",
    label: "Reanimation",
    all: [/(Reanimation|\bCPR\b|Herzdruckmassage)/i],
    select: {
      titles: [
        { system: "EBM", re: /(Reanimation|Wiederbelebung)/i },
        { system: "GOAE", re: /(Wiederbelebung|Reanimation)/i },
      ],
    },
  },
  {
    id: "consult-minutes",
    label: "Gespräch mit Dauer",
    all: [/(Gespräch|Beratung|Aufklärung)/i, /\d{1,3}\s*(Min\.?|Minuten)\b/i],
    select: { codes: { EBM: ["03230"], GOAE: ["3"] } },
  },
  {
    id: "psychosomatic",
    label: "Psychosomatik",
    all: [/(psychosomatisch\w*|psychische Belastung|Somatisierung)/i],
    select: { codes: { EBM: ["35100", "35110"] } },
  },
  {
    id: "geriatric",
    label: "Geriatrisches Assessment",
    all: [/(geriatrisch\w* (Basis)?assessment|Barthel|Timed up and go|Geldzähltest|Mini-Mental)/i],
    select: { codes: { EBM: ["03360"] } },
  },
  {
    id: "rad:xray-chest",
    label: "Röntgen Thorax",
    all: [/(Röntgen|Rö\.?-?|Röntgenaufnahme)/i, /(Thorax|Brustkorb|Lunge)/i],
    select: {
      titles: [
        { system: "EBM", re: /Brustorgane/i, module: RAD },
        { system: "GOAE", re: /Brustorgane/i, module: RAD },
      ],
    },
  },
  {
    id: "rad:xray",
    label: "Röntgen Skelett",
    all: [
      /(Röntgen\w*|Rö\.?-)/i,
      /(Hand|Fuß|Knie|Sprunggelenk|Schulter|Handgelenk|Wirbelsäule|Becken|Hüfte|Ellenbogen|Finger|Zehe)/i,
    ],
    select: {
      titles: [
        { system: "EBM", re: /(Skelett|Extremität|Wirbelsäule|Becken|Hand|Fuß)/i, module: RAD },
        {
          system: "GOAE",
          re: /(Skelett|Extremität|Wirbelsäule|Becken|Hand|Fuß|Gelenk)/i,
          module: RAD,
        },
      ],
    },
  },
  {
    id: "rad:ct",
    label: "CT",
    all: [/(\bCT\b|cCT|Computertomograph\w*|CT-Angio\w*)/i],
    select: {
      titles: [
        { system: "EBM", re: /Computertomograph/i, module: RAD },
        { system: "GOAE", re: /Computertomograph/i, module: RAD },
      ],
    },
  },
  {
    id: "rad:mri",
    label: "MRT",
    all: [/(\bMRT\b|Kernspin\w*|Magnetresonanz\w*)/i],
    select: {
      titles: [
        { system: "EBM", re: /(MRT|Magnet-?Resonanz)/i, module: RAD },
        { system: "GOAE", re: /(Magnetresonanz|MRT)/i, module: RAD },
      ],
    },
  },
  {
    id: "catheter:suprapubic",
    label: "Suprapubischer Katheter",
    all: [/(suprapubisch\w*|\bSPK\b|Zystofix|Cystofix)/i],
    select: { codes: { EBM: ["02321", "02322"] } },
  },
  {
    id: "nephrostomy",
    label: "Nierenfistel",
    all: [/(Nierenfistel\w*|\bPNF\b|Nephrostom\w*)/i],
    select: { codes: { EBM: ["26325"] } },
  },
  {
    id: "cystoscopy",
    label: "Zystoskopie",
    all: [/(Zystoskop\w*|Cystoskop\w*|Urethro-?\(?zysto\)?skop\w*|Urethroskop\w*)/i],
    select: { codes: { EBM: ["26310", "26311"] } },
  },
  {
    id: "puncture:joint",
    label: "Gelenkpunktion",
    all: [/(Gelenk\w*punktion|Arthrozentese|Gelenk\w*[^.\n]{0,30}punktiert|Punktion d\w+ \w*gelenk\w*)/i],
    select: { codes: { EBM: ["02341"] } },
  },
  {
    id: "puncture:soft",
    label: "Punktion Hämatom/Bursa/Serom/Ganglion",
    all: [/punkt\w*/i, /(Hämatom|Haematom|Bursa|Schleimbeutel|Serom|Ganglion)/i],
    select: { codes: { EBM: ["02340"] } },
  },
  {
    id: "puncture:lumbar",
    label: "Lumbalpunktion",
    all: [/(Lumbalpunktion|\bLP\b (durchgeführt|erfolgt)|Liquorpunktion)/i],
    select: { codes: { EBM: ["02342"] } },
  },
  {
    id: "inhalation",
    label: "Inhalation",
    all: [/(Feuchtinhalation|vernebelt|Vernebler|Inhalation mit\b|Inhalation\w* (durchgeführt|erfolgt|verabreicht))/i],
    select: { codes: { EBM: ["02500"] } },
  },
  {
    id: "proctoscopy",
    label: "Prokto-/Rektoskopie",
    all: [/(Proktoskop\w*|Rektoskop\w*)/i],
    select: { codes: { EBM: ["03331"] } },
  },
  {
    id: "anesthesia",
    label: "Narkose",
    all: [/(Narkose|Kurznarkose|Larynxmaske|Intubation|intubiert|Plexus\w*(anästhesie|blockade)?)/i],
    select: { codes: { EBM: ["05330"] } },
  },
  {
    id: "sedation",
    label: "Analgosedierung",
    all: [/(Analgosedierung|Sedierung|sediert|Propofol|Midazolam|Dormicum|Lachgas)/i],
    select: { codes: { EBM: ["05341"] } },
  },
  {
    id: "epistaxis",
    label: "Nasenbluten",
    all: [/(Epistaxis|Nasenbluten|Nasenblutung|Nasentamponade|Rhinoendoskop\w*)/i],
    select: { codes: { EBM: ["09329"] } },
  },
  { id: "sono:thorax", label: "Sonographie Thorax/Pleura", all: [SONO, /(Thorax|Pleura\w*|Lunge)/i], select: { codes: { EBM: ["33040"] } } },
  { id: "sono:mamma", label: "Sonographie Mamma", all: [SONO, /(Mamma\w*|Brustdrüse|\bBrust\b)/i], select: { codes: { EBM: ["33041"] } } },
  {
    id: "sono:uro",
    label: "Sonographie Uro-Genital",
    all: [SONO, /(Niere\w*|Harnblase|Prostata|Hoden|Skrotum|Restharn)/i],
    select: { codes: { EBM: ["33043"] } },
  },
  {
    id: "sono:gyn",
    label: "Sonographie transvaginal",
    all: [/(transvaginal\w*|gynäkologisch\w* (Sono\w*|Ultraschall\w*)|Vaginalsono\w*)/i],
    select: { codes: { EBM: ["33044"] } },
  },
  {
    id: "duplex:gyn",
    label: "Duplex weibliches Genitale",
    all: [/(Duplex|Doppler|FKDS)/i, /(Ovar\w*|Uterus|Adnex\w*|weiblich\w* Genital\w*)/i],
    select: { codes: { EBM: ["33074"] } },
  },
  {
    id: "doppler:testis",
    label: "Doppler Hoden",
    all: [/(Doppler|Duplex|FKDS)/i, /(Hoden|Skrot\w*|Testis|männlich\w* Genital\w*)/i],
    select: { codes: { EBM: ["33064"] } },
  },
  {
    id: "sono:softtissue",
    label: "Sonographie Leiste/Weichteile",
    all: [SONO, /(Leiste\w*|Weichteil\w*|Hernie)/i],
    select: { codes: { EBM: ["33081"] } },
  },
  {
    id: "sono:msk",
    label: "Sonographie Gelenk/Sehne/Muskel",
    all: [SONO, /(Gelenk\w*|Sehne\w*|Muskel\w*|Bursa|Achilles\w*)/i],
    select: { codes: { EBM: ["33050"] } },
  },
  {
    id: "sono:neck",
    label: "Sonographie Gesichts-/Halsweichteile",
    all: [SONO, /(Halsweichteil\w*|\bHals\b|Speicheldrüse\w*|Parotis|Submandibular\w*|Gesicht\w*)/i],
    select: { codes: { EBM: ["33011"] } },
  },
  {
    id: "sono:skin",
    label: "Sonographie Haut/Subkutis/Lymphknoten",
    all: [SONO, /(\bHaut\b|Subkutis|subkutan\w*|Lymphknoten)/i],
    select: { codes: { EBM: ["33080"] } },
  },
  { id: "sono:fontanelle", label: "Schädelsonographie", all: [/Fontanelle/i], select: { codes: { EBM: ["33052"] } } },
  {
    id: "doppler:extremity",
    label: "CW-Doppler Extremitäten",
    all: [/(CW-?Doppler|Doppler\w*|\bABI\b|Knöchel-?Arm)/i, /(Bein\w*|\bArm\w*|Extremität\w*|Arterie\w*|\bABI\b|Knöchel)/i],
    select: { codes: { EBM: ["33061"] } },
  },
  {
    id: "duplex:extremity",
    label: "Duplex Extremitäten",
    all: [/(Duplex|FKDS|Farbduplex)/i, /(Bein\w*|\bArm\w*|Extremität\w*|Vene\w*|Arterie\w*|femoral\w*|poplite\w*)/i],
    select: { codes: { EBM: ["33072"] } },
  },
  {
    id: "doppler:carotid",
    label: "Hirnversorgende Gefäße",
    all: [/(Doppler|Duplex|FKDS)/i, /(Carotis|Karotis|Halsgefäß\w*|hirnversorgend\w*|Vertebralis|extrakraniell\w*)/i],
    select: { codes: { EBM: ["33060", "33070"] } },
  },
  { id: "sono:tee", label: "TEE", all: [/(\bTEE\b|transösophageal\w*)/i], select: { codes: { EBM: ["33023"] } } },
  lab(
    "cbc",
    "Blutbild",
    /(Blutbild|\bBB\b|Hämoglobin|\bHb\b|Leukozyten|Thrombozyten|Erythrozyten)/i,
    /(Blutbild|Blutstatus|Hämoglobin|Erythrozytenzahl|Leukozytenzahl|Thrombozytenzahl)/i,
    { EBM: ["32120", "32122"] },
  ),
  lab("creatinine", "Kreatinin", /(Kreatinin|Creatinin)/i, /(Kreatinin|Creatinin)/i),
  lab("urea", "Harnstoff", /Harnstoff/i, /Harnstoff/i),
  lab("sodium", "Natrium", /Natrium|\bNa\b/i, /Natrium/i),
  lab("potassium", "Kalium", /Kalium|\bK\+?\b(?= ?\d)/i, /Kalium/i),
  lab("calcium", "Calcium", /Calcium|Kalzium/i, /Calcium/i),
  lab("crp", "CRP", /(\bCRP\b|C-reaktive[sn]? Prot)/i, /C-reaktive/i, { EBM: ["32128", "32460"] }),
  lab("pct", "Procalcitonin", /(Procalcitonin|\bPCT\b)/i, /Procalcitonin/i),
  lab("troponin", "Troponin", /Troponin|\bhsTn/i, /Troponin/i),
  lab("tsh", "TSH", /\bTSH\b|Thyreotropin/i, /(TSH|Thyreotropin)/i),
  lab("hba1c", "HbA1c", /HbA1c/i, /(HbA1|glykierte)/i),
  lab("inr", "Quick/INR", /(\bINR\b|Quick|Thromboplastinzeit)/i, /Thromboplastinzeit/i),
  lab("ptt", "PTT", /\b(a)?PTT\b/i, /Thromboplastinzeit|PTT/i),
  lab("ddimer", "D-Dimer", /D-?Dimer/i, /D-?Dimer|Fibrin.*Spaltprodukt/i),
  lab("lipase", "Lipase", /Lipase/i, /Lipase/i),
  lab("amylase", "Amylase", /Amylase/i, /Amylase/i),
  lab("ast", "GOT/AST", /\b(GOT|AST|ASAT)\b/i, /(Aspartat|GOT)/i),
  lab("alt", "GPT/ALT", /\b(GPT|ALT|ALAT)\b/i, /(Alanin|GPT)/i),
  lab("ggt", "GGT", /\b(GGT|Gamma-?GT)\b/i, /(Gamma-?GT|Glutamyl)/i),
  lab("bili", "Bilirubin", /Bilirubin/i, /Bilirubin/i),
  lab("ck", "CK", /\b(CK|Kreatinkinase|CK-MB)\b/i, /(Kreatinkinase|\bCK\b)/i),
  lab("ldh", "LDH", /\bLDH\b/i, /(LDH|Lactatdehydrogenase)/i),
  lab("bnp", "NT-proBNP", /(NT-?pro-?BNP|\bBNP\b)/i, /(BNP|natriuret)/i),
  lab("uric", "Harnsäure", /Harnsäure/i, /Harnsäure/i),
  lab("ferritin", "Ferritin", /Ferritin/i, /Ferritin/i),
  lab("lipids", "Lipide", /(Cholesterin|Triglycerid|\bLDL\b|\bHDL\b)/i, /(Cholesterin|Triglycerid)/i),
  lab("albumin", "Albumin", /Albumin/i, /Albumin/i),
];

/** Encounter/base/audit codes always considered for the selected context. */
export function baseCodes(
  setting: "kv" | "na",
  system: "EBM" | "GOAE",
  follow = false,
): { system: Sys; code: string }[] {
  if (system === "GOAE") return ["1", "5"].map((code) => ({ system: "GOAE" as Sys, code }));
  const na = follow
    ? ["01214", "01216", "01218"]
    : ["01210", "01212", "01205", "01207", "01223", "01224", "01226"];
  return (setting === "na" ? na : ["03000"]).map((code) => ({
    system: "EBM" as Sys,
    code,
  }));
}

// --- excerpts --------------------------------------------------------------

/** Exact letter substring: the sentence/line around idx (windowed if very long). */
export function sentenceAt(letter: string, idx: number, len = 0): string {
  let a = idx;
  while (
    a > 0 &&
    !/[\n]/.test(letter[a - 1]!) &&
    !(/[.!?]/.test(letter[a - 1]!) && /\s/.test(letter[a] ?? "") && !/\d/.test(letter[a - 2] ?? ""))
  )
    a--;
  let b = idx + len;
  while (
    b < letter.length &&
    letter[b] !== "\n" &&
    !(/[.!?]/.test(letter[b]!) && /\s|$/.test(letter[b + 1] ?? " ") && !/\d/.test(letter[b - 1] ?? ""))
  )
    b++;
  if (b < letter.length && letter[b] !== "\n") b++;
  if (b - a > 260) {
    a = Math.max(a, idx - 110);
    b = Math.min(b, idx + len + 140);
  }
  while (a < b && /\s/.test(letter[a]!)) a++;
  while (b > a && /\s/.test(letter[b - 1]!)) b--;
  return letter.slice(a, b);
}

const NEG =
  /(geplant|empfohlen|vorgesehen|angeraten|angemeldet|vereinbart|nicht (durchgeführt|erfolgt)|\bkein(e|en)?\b|wurde(n)? (keine|nicht)|anamnestisch|Z\.\s?n\.|Zustand nach|vor \d+ (Tagen|Wochen|Monaten|Jahren)|Vorbefund|Dauermedikation|Medikation:|bei Bedarf)/i;

export interface GroupHit {
  group: AnchorGroup;
  excerpt: string;
  negated: boolean;
}

function sentences(letter: string): { s: string; i: number }[] {
  const out: { s: string; i: number }[] = [];
  const seen = new Set<string>();
  const re = /[^\n.!?]+(?:[.!?](?=\d)[^\n.!?]*)*[.!?]?/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(letter))) {
    if (!m[0].trim()) continue;
    const s = sentenceAt(letter, m.index + m[0].search(/\S/), 0);
    if (!seen.has(s)) {
      seen.add(s);
      out.push({ s, i: m.index });
    }
  }
  return out;
}

/** Anchor groups that match the letter, each with the best grounded excerpt. */
export function matchAnchors(letter: string): GroupHit[] {
  const sents = sentences(letter);
  const hits: GroupHit[] = [];
  for (const g of ANCHOR_GROUPS) {
    const ms = sents.filter(({ s }) => g.all.every((r) => r.test(s)));
    if (!ms.length) continue;
    const pos = ms.find(({ s }) => !NEG.test(s));
    const pick = pos ?? ms[0]!;
    hits.push({ group: g, excerpt: pick.s, negated: !pos });
  }
  return hits;
}

export interface CatalogueTermHit {
  id: string;
  excerpt: string;
  term: string;
}

const GENERIC_TERMS = new Set([
  "untersuchung",
  "untersuchungen",
  "behandlung",
  "behandlungen",
  "durchführung",
  "durchgefuehrt",
  "leistung",
  "leistungen",
  "entsprechend",
  "einschließlich",
  "einschliesslich",
  "mindestens",
  "höchstens",
  "vollständige",
  "vollständigen",
  "vollständig",
  "vollstaendige",
  "vollstaendigen",
  "ausführliche",
  "ausführlichen",
  "ausfuehrliche",
  "ausfuehrlichen",
  "ärztliche",
  "ärztlichen",
  "aerztliche",
  "aerztlichen",
  "schriftliche",
  "schriftlichen",
  "zusätzliche",
  "zusätzlichen",
  "gegebenenfalls",
  "jeweils",
  "insgesamt",
  "minuten",
  "lebensjahr",
  "gebührenordnungsposition",
  "gebuehrenordnungsposition",
  "zuschlag",
  "zusatzpauschale",
  "grundpauschale",
  "pauschale",
  "beratung",
  "beschreibung",
  "dokumentation",
  "erstellung",
  "bescheinigung",
  "feststellung",
  "bestimmung",
  "darstellung",
  "orientierende",
  "orientierenden",
  "symptombezogene",
  "symptombezogenen",
]);

const MEDICAL_SYNONYMS: { title: RegExp; term: string; inLetter: RegExp }[] = [
  {
    title: /Lumbalpunktion|Liquorräume/i,
    term: "Lumbalpunktion/Liquorentnahme",
    inLetter: /Lumbalpunkt\w*|Liquor(?:entnahme|punktion)|\bLP\b\s*(?:erfolgt|durchgeführt)/i,
  },
  {
    title: /(?:Ö|Oe|O)so?phago|Gastro[- ]?(?:Duodeno)?skopie|Magenspiegelung/i,
    term: "Gastroskopie",
    inLetter: /Gastroskop\w*|Magenspiegel\w*|ÖGD|OeGD|Oesophago[- ]?Gastro[- ]?Duodenoskop\w*/i,
  },
  {
    title: /Kolo(?:no)?skopie|Darmspiegelung/i,
    term: "Koloskopie",
    inLetter: /Kolo(?:no)?skop\w*|Darmspiegel\w*/i,
  },
  {
    title: /Bronchoskopie/i,
    term: "Bronchoskopie",
    inLetter: /Bronchoskop\w*|Bronchienspiegel\w*/i,
  },
  {
    title: /Zystoskopie|Cystoskopie|Blasenspiegelung/i,
    term: "Zystoskopie",
    inLetter: /[ZC]ystoskop\w*|Blasenspiegel\w*/i,
  },
  {
    title: /Punktion.*Gelenk|Gelenk.*Punktion/i,
    term: "Gelenkpunktion",
    inLetter: /Gelenkpunkt\w*|(?:Knie|Schulter|Sprung|Hüft)gelenk\w*\s+punktiert/i,
  },
  {
    title: /Punktion.*Pleura|Pleura.*Punktion/i,
    term: "Pleurapunktion",
    inLetter: /Pleurapunkt\w*|Thorakozentese/i,
  },
  {
    title: /Punktion.*Aszites|Aszites.*Punktion|Bauchhöhle/i,
    term: "Aszitespunktion",
    inLetter: /Aszitespunkt\w*|Parazentese/i,
  },
];

/** Broad recall union; this only selects checks and never proves that a service was performed.
 * Rare catalogue words and synonyms are retained even if planned/negated, so Jev can reject them.
 * There is no Top-K cut-off. Every excerpt remains an exact substring of the supplied letter. */
export function matchCatalogueTerms(
  letter: string,
  catalogue: Iterable<{ id: string; title: string }>,
): CatalogueTermHit[] {
  const entries = [...catalogue];
  const words = (s: string) => [
    ...new Set((s.toLowerCase().match(/[\p{L}]{7,}/gu) ?? []).filter((w) => !GENERIC_TERMS.has(w))),
  ];
  const frequency = new Map<string, number>();
  for (const e of entries) for (const w of words(e.title)) frequency.set(w, (frequency.get(w) ?? 0) + 1);
  const out = new Map<string, CatalogueTermHit>();
  const stems = new Map<string, { id: string; term: string }[]>();
  const keep = (id: string, term: string, idx: number, length: number) => {
    const excerpt = sentenceAt(letter, idx, length);
    const old = out.get(id);
    if (!old || (NEG.test(old.excerpt) && !NEG.test(excerpt))) out.set(id, { id, excerpt, term });
  };
  for (const e of entries) {
    for (const alias of MEDICAL_SYNONYMS) {
      if (!alias.title.test(e.title)) continue;
      for (const m of letter.matchAll(new RegExp(alias.inLetter.source, `${alias.inLetter.flags.replace("g", "")}g`)))
        keep(e.id, alias.term, m.index!, m[0].length);
    }
    for (const w of words(e.title)) {
      if ((frequency.get(w) ?? Infinity) > 12) continue;
      // Common German grammatical suffixes; preserve the stem of short medical words.
      const stem = w.length > 10 ? w.replace(/(?:ungen|ung|ischen|ische|ieren|ionen|ion|en|e|s)$/, "") : w;
      if (stem.length < 7 || GENERIC_TERMS.has(stem)) continue;
      const refs = stems.get(stem) ?? [];
      refs.push({ id: e.id, term: w });
      stems.set(stem, refs);
    }
  }
  // One scan over the brief, rather than compiling thousands of per-entry regular expressions.
  for (const m of letter.matchAll(/[\p{L}]{7,}/gu)) {
    const token = m[0].toLowerCase();
    for (let k = 7; k <= token.length; k++)
      for (const ref of stems.get(token.slice(0, k)) ?? []) keep(ref.id, ref.term, m.index!, m[0].length);
  }
  return entries.flatMap((e) => (out.has(e.id) ? [out.get(e.id)!] : []));
}

// --- local case context ----------------------------------------------------

const DATE = /(\d{1,2}\.\d{1,2}\.(?:\d{4}|\d{2})\b|\d{4}-\d{2}-\d{2}\b)/;
export interface ServiceDateEvidence {
  quote: string | null;
  kind: "service" | "document" | null;
}

/** A document date is a hint, not proof of the service date. All quotes are exact substrings. */
export function findServiceDateEvidence(letter: string): ServiceDateEvidence {
  const lines = letter.split("\n");
  // Scan the matching clause rather than rejecting an entire line containing a birth date.
  const patterns = [
    new RegExp(
      `(?:Behandlungsdatum|Leistungsdatum|Vorstellungsdatum|Aufnahmedatum|Notfallvorstellung|Behandlung|Konsultation|Vorstellung|Aufnahme|Eintreffen|Ankunft)\\s*[:=-]?\\s*(?:am\\s+)?${DATE.source}`,
      "i",
    ),
    new RegExp(
      `(?:Notfallvorstellung|Vorstellung|Aufnahme|Eintreffen|Ankunft|Behandlung)\\b[^\\n\\d.;]{0,40}?\\bam\\s+${DATE.source}`,
      "i",
    ),
    new RegExp(`\\bam\\s+${DATE.source}[^\\n.;]{0,55}\\b(?:behandelt|vorgestellt|untersucht|konsultiert|eingetroffen|aufgenommen)\\b`, "i"),
    new RegExp(`\\b(?:behandelt|vorgestellt|untersucht|konsultiert|eingetroffen)\\s+(?:wurde[n]?\\s+)?am\\s+${DATE.source}`, "i"),
  ];
  for (const pattern of patterns)
    for (const line of lines) {
      const m = pattern.exec(line);
      if (!m) continue;
      const around = line.slice(Math.max(0, m.index - 35), m.index + m[0].length + 20);
      if (
        /(Vorbefund|Voraufenthalt|früher|damals|Z\.\s?n\.|geplant|Termin|empfohlen|vorgesehen|Wiedervorstellung)/i.test(
          around,
        )
      )
        continue;
      return { quote: m[0], kind: "service" };
    }
  // Letterhead fallback only before clinical sections, never a bare date from findings.
  const clinicalStart = lines.findIndex((l) =>
    /^(?:\s*[\p{S}\p{P}]*\s*)(?:Diagnose|Anamnese|Vordiagnose|Befund|Epikrise|Therapie|Labor|Vital)/iu.test(l),
  );
  const head = clinicalStart < 0 ? lines.slice(0, 12) : lines.slice(0, clinicalStart);
  for (const line of head) {
    if (/(geb\.|geboren|Geburts|Vorbefund|Termin|Z\.\s?n\.)/i.test(line)) continue;
    const m = new RegExp(
      `(?:Briefdatum|Datum)\\s*[:=-]?\\s*${DATE.source}|^[\\p{L}][\\p{L} .'-]{1,50},\\s*${DATE.source}\\s*$`,
      "iu",
    ).exec(line.trim());
    if (m) return { quote: m[0], kind: "document" };
  }
  return { quote: null, kind: null };
}

export function findServiceDateQuote(letter: string): string | null {
  return findServiceDateEvidence(letter).quote;
}

/**
 * Contact date/time ("YYYY-MM-DDTHH:mm") from the service-date evidence only (Aufnahme,
 * Vorstellung, Eintreffen, Behandlung – never birth or bare letter date). Times are recognised
 * with or without "Uhr" ("02:14", "10.30 Uhr"). `hasTime` false: date only (12:00 placeholder).
 */
export function findServiceDateTime(letter: string): { iso: string; hasTime: boolean } | null {
  const ev = findServiceDateEvidence(letter);
  if (ev.kind !== "service" || !ev.quote) return null;
  const d = /(\d{1,2})\.(\d{1,2})\.(\d{4}|\d{2})\b|(\d{4})-(\d{2})-(\d{2})/.exec(ev.quote);
  if (!d) return null;
  const y = d[4] ?? (d[3]!.length === 2 ? `20${d[3]}` : d[3]!);
  const mo = Number(d[5] ?? d[2]);
  const da = Number(d[6] ?? d[1]);
  if (mo < 1 || mo > 12 || da < 1 || da > 31) return null;
  const line = letter.split("\n").find((l) => l.includes(ev.quote!)) ?? ev.quote;
  const after = line.slice(Math.max(0, line.indexOf(ev.quote)) + d.index + d[0].length);
  const t =
    /^[^\n\d]{0,25}?\b([01]?\d|2[0-3]):([0-5]\d)\b/.exec(after) ??
    /^[^\n\d]{0,25}?\b([01]?\d|2[0-3])\.([0-5]\d)\s*Uhr/.exec(after);
  const p = (n: number | string) => String(n).padStart(2, "0");
  return {
    iso: `${y}-${p(mo)}-${p(da)}T${t ? `${p(t[1]!)}:${t[2]}` : "12:00"}`,
    hasTime: !!t,
  };
}

const ADM_DONE =
  /(stationär\w*\s+(aufgenommen|übernommen)|Aufnahme\s+auf\s+(die\s+)?(Station|Intensivstation|IMC)|auf\s+(die\s+)?(Station|Intensivstation|IMC)\s+(aufgenommen|verlegt|übernommen)|stationäre Aufnahme erfolgt)/i;
const ADM_NOT =
  /(kein\w*|nicht|geplant|empfohlen|angemeldet|vorgesehen|ggf\.|falls|bei Bedarf|abgelehnt|früher|Z\.\s?n\.|vor \d+)/i;

export function findAdmission(letter: string): {
  admission: "confirmed" | "planned" | "none" | "unclear";
  quote: string | null;
} {
  const sents = sentences(letter).map((x) => x.s);
  const done = sents.find((s) => ADM_DONE.test(s) && !ADM_NOT.test(s));
  if (done) return { admission: "confirmed", quote: done };
  const mention = sents.filter((s) => /(stationär|Aufnahme|aufgenommen)/i.test(s));
  if (
    mention.some((s) => /(geplant|empfohlen|angemeldet|vorgesehen|elektiv)/i.test(s) && /(stationär|Aufnahme)/i.test(s))
  )
    return {
      admission: "planned",
      quote: mention.find((s) => /(geplant|empfohlen|angemeldet|vorgesehen|elektiv)/i.test(s)) ?? null,
    };
  if (mention.some((s) => /Aufnahme\b[^.]{0,40}\bzur\b/i.test(s) && !/kein/i.test(s)))
    return {
      admission: "unclear",
      quote: mention.find((s) => /Aufnahme\b[^.]{0,40}\bzur\b/i.test(s)) ?? null,
    };
  if (
    sents.some((s) =>
      /(keine stationäre|ambulante (Entlassung|Weiterbehandlung)|nach Hause entlassen|Entlassung nach Hause|ambulant weiter)/i.test(
        s,
      ),
    )
  )
    return { admission: "none", quote: null };
  return { admission: mention.length ? "unclear" : "none", quote: null };
}

const HISTORICAL =
  /(Vorbefund|Voraufenthalt|früher|damals|anamnestisch|Z\.\s?n\.|Zustand nach|vor \d+ (Tagen|Wochen|Monaten|Jahren)|(?:EKG|Untersuchung) (?:von|aus) (?:19|20)\d{2})/i;
const PLANNED =
  /(geplant|empfohlen|vorgesehen|angeraten|angemeldet|erwogen|soll\w*\s+.{0,30}(durchgeführt|erfolgen)|morgen|zukünftig)/i;
const ECG_REFUSED =
  /(?:kein\w*\s+(?:(?:\d+|zwölf|neun)[- ]?Kanal[- ]?)?(?:Ruhe[- ]?)?(?:EKG|Rhythmusstreifen|Elektrokardiogra\w*)|(?:EKG|Rhythmusstreifen|Elektrokardiogra\w*)[^;\n]{0,35}nicht (?:durchgeführt|erfolgt|geschrieben|abgeleitet)|nicht (?:durchgeführt|erfolgt)|unterblieben|abgelehnt)/i;

/** Rejects procedure planning/history, but not a normal finding such as "keine ST-Hebung". */
export function ecgLeads(letter: string): "ge9" | "rhythm" | "unknown" {
  let historicalSection = false;
  let ge9 = false;
  let rhythm = false;
  for (const line of letter.split("\n")) {
    const trimmed = line.trim().replace(/^[\p{S}\p{P}\s]+/u, "");
    if (/^(Anamnese|Vordiagnosen|Vorerkrankungen|Vorgeschichte|Vorbefunde|Dauermedikation)\s*:?[\s]*$/i.test(trimmed))
      historicalSection = true;
    else if (
      /^(Diagnostik|Befund|Untersuchungsbefund|EKG|Epikrise|Therapie|Verlauf|Vitalwerte|Aktuell)\b/i.test(trimmed)
    )
      historicalSection = false;
    for (const clause of line.split(
      /;|\.\s+(?=[A-ZÄÖÜ])|,\s*(?=(?:nur\s+)?(?:Rhythmus|Monitor|Verlaufs|12[- ]?Kanal|EKG))|\b(?:aber|stattdessen)\b/i,
    )) {
      if (historicalSection && !/\b(heute|aktuell|jetzt)\b/i.test(clause)) continue;
      if (HISTORICAL.test(clause) || PLANNED.test(clause) || ECG_REFUSED.test(clause)) continue;
      if (
        /(12|zwölf)[- ]?(Kanal|Ableitung)|(mindestens )?(neun|9|zwölf|12) Ableitungen|Extremitäten- und Brustwandableitungen|Brustwandableitungen V1[- –]?V6/i.test(
          clause,
        )
      )
        ge9 = true;
      if (/(Rhythmusstreifen|Monitor-EKG|Rhythmus-EKG|Telemetrie|Verlaufs-EKG)/i.test(clause)) rhythm = true;
    }
  }
  return ge9 ? "ge9" : rhythm ? "rhythm" : "unknown";
}

export function consultMinutes(letter: string): number | null {
  for (const s of sentences(letter).map((x) => x.s)) {
    if (!/(Gespräch|Beratung|Aufklärung|beraten)/i.test(s)) continue;
    const m = /(\d{1,3})\s*(Min\.?|Minuten)\b/i.exec(s);
    if (m) return Number(m[1]);
  }
  return null;
}

/** Full mechanized differential: all five leukocyte populations or an explicit differential. */
export function hasDifferential(letter: string): boolean {
  if (/(Differential\s?blutbild|Diff\.?-?BB|maschinelle\w* Differenzierung|Differenzialblutbild)/i.test(letter))
    return true;
  return [/Neutrophil/i, /Eosinophil/i, /Basophil/i, /Lymphozyt/i, /Monozyt/i].every((r) => r.test(letter));
}

/** Organ systems documented with the complete GOÄ 7 component set. */
export function goae7Sets(letter: string): string[] {
  const out: string[] = [];
  const t = letter;
  if (
    /auskult/i.test(t) &&
    /(perkut|perkuss|Klopfschall)/i.test(t) &&
    /Herz/i.test(t) &&
    /(Lunge|pulmo)/i.test(t) &&
    /(\bRR\b|Blutdruck)/i.test(t)
  )
    out.push("Brustorgane");
  if (
    /(palp|tastet|Druckschmerz|weich)/i.test(t) &&
    /(perku|Klopf)/i.test(t) &&
    /(Darmgeräusch|Peristaltik|auskult)/i.test(t) &&
    /Bruchpforte/i.test(t) &&
    /Nierenlager/i.test(t)
  )
    out.push("Bauchorgane");
  if (/(gesamte\w* Haut|Integument (vollständig|komplett|gesamt)|Ganzkörperinspektion)/i.test(t) && /Schleimh/i.test(t))
    out.push("Hautorgan");
  if (/Wirbelsäule/i.test(t) && /Gelenk/i.test(t) && /Reflex/i.test(t)) out.push("Stütz- und Bewegungsorgane");
  // The female genital tract is an official alternative organ-system branch of GOÄ 7.
  if (
    /(vollständige\w* gynäkologische\w* Untersuchung|vollständige\w* Untersuchung (?:der|des) weiblichen Genital)/i.test(
      t,
    ) ||
    (/(Spekulum|Spiegeluntersuchung)/i.test(t) && /bimanuell/i.test(t) && /Uterus/i.test(t) && /Adnex/i.test(t))
  )
    out.push("Weiblicher Genitaltrakt");
  return out;
}

/** GOÄ 8: skin+mucosa, chest, abdomen, musculoskeletal and orienting neurological components. */
export function goae8Missing(letter: string): string[] {
  const t = letter;
  const miss: string[] = [];
  if (!(/(Haut|Integument)/i.test(t) && /Schleimh/i.test(t))) miss.push("Haut/sichtbare Schleimhäute");
  if (!(/Herz/i.test(t) && /(Lunge|pulmo)/i.test(t))) miss.push("Brustorgane");
  if (!/(Abdomen|Bauch)/i.test(t)) miss.push("Bauchorgane");
  if (!/(Wirbelsäule|Gelenk|Bewegungsapparat|Extremitäten)/i.test(t)) miss.push("Stütz- und Bewegungsorgane");
  if (!/(neurolog|Reflex|Pupillen|Motorik|Sensibilität)/i.test(t)) miss.push("orientierende Neurologie");
  return miss;
}

export function ownVenousDraw(letter: string): string | null {
  const s = sentences(letter)
    .map((x) => x.s)
    .find(
      (x) =>
        /(Blutentnahme|Blut (wurde )?abgenommen|Blutabnahme|Venenpunktion)/i.test(x) &&
        !/(kein|nicht|geplant|empfohlen)/i.test(x),
    );
  return s ?? null;
}

const ORGANS: [RegExp, number][] = [
  [/Leber/i, 1],
  [/Gallenblase/i, 1],
  [/Milz/i, 1],
  [/Pankreas/i, 1],
  [/(beide[n]? Nieren|Nieren beidseits|beidseitig\w* Nieren)/i, 2],
  [/\bNiere\b(?! beidseits)/i, 1],
  [/Harnblase/i, 1],
  [/Aorta/i, 1],
  [/Prostata/i, 1],
  [/Uterus/i, 1],
  [/Schilddrüse/i, 1],
];
/** Number of sonographically examined organs named in the excerpt (null if none). */
export function sonoOrganCount(excerpt: string | null): number | null {
  if (!excerpt) return null;
  let n = 0;
  let twoKidneys = false;
  for (const [re, k] of ORGANS) {
    if (!re.test(excerpt)) continue;
    if (k === 2) twoKidneys = true;
    if (k === 1 && twoKidneys && /Niere/.test(re.source)) continue;
    n += k;
  }
  return n || null;
}

export function letterTime(letter: string): string | null {
  const m = /\b([01]?\d|2[0-3])[:.]([0-5]\d)\s*Uhr/.exec(letter);
  return m ? m[0] : null;
}

// --- AOP hint (§ 115b SGB V, Hausregel Zentralambulanz) ------------------------------

const AOP_TERMS: { label: string; all: RegExp[]; none?: RegExp }[] = [
  { label: "Sehnennaht", all: [/(Sehnen(scheiden)?naht|(Beuge|Streck)sehnen\w*naht|Sehne\w* (genäht|vernäht|readaptiert))/i] },
  { label: "Nervennaht", all: [/(Nervennaht|Nerv\w* (genäht|vernäht|koaptiert))/i] },
  { label: "Muskel-/Fasziennaht", all: [/(Muskelnaht|Fasziennaht|(Muskel|Faszie)\w* (genäht|vernäht))/i] },
  { label: "Eröffnete Gelenkkapsel", all: [/(eröffnete\w* Gelenkkapsel|Gelenkeröffnung|Gelenkkapsel (eröffnet|verletzt))/i] },
  {
    label: "Fremdkörperentfernung durch Schnitt",
    all: [
      /(Fremdkörper|Dorn|Splitter)/i,
      /(\bSchnitt\b|Inzision|inzidiert|exzidiert|chirurgisch entfernt|operativ entfernt)/i,
      /(entfernt|extrahiert|geborgen)/i,
    ],
  },
  { label: "Schleimbeutelentfernung", all: [/(Schleimbeutelentfernung|Bursektomie|(Bursa|Schleimbeutel)\w* (entfernt|exzidiert|reseziert))/i] },
  {
    label: "Metallentfernung",
    all: [/(Metallentfernung|Osteosynthesematerial\w* (entfernt|entfernen)|Entfernung (von|des) Osteosynthesematerial\w*)/],
  },
  { label: "Plastische Deckung", all: [/(Vollhauttransplantat\w*|Z-Plastik|Lappenplastik|plastische\w* Deckung)/i] },
  {
    label: "Exzision/Biopsie an Haut/Weichteilen",
    all: [
      /(Exzision|exzidiert|Biopsie|Probeexzision)/i,
      /(Warze|Nävus|Naevus|Leberfleck|Atherom|Lipom|Hauttumor|Hautläsion|Hautveränderung|Weichteiltumor|subkutan)/i,
    ],
    none: /(Kopf|Gesicht|Stirn|Kapillitium|Ohr|Nase|Lippe|Wange|Kinn|Augenlid)/i,
  },
  { label: "Reposition einer Fraktur", all: [/(Reposition|reponiert|Pflasterzügel\w*)/i, /(Fraktur|Zehe|Radius)/i] },
  { label: "Reposition einer Luxation", all: [/(Reposition|reponiert|eingerenkt)/i, /(Luxation|luxiert|Schulter|Finger)/i] },
];

/** AOP-catalogue procedures documented as performed (negated/planned sentences ignored). */
export function findAopHits(letter: string): string[] {
  const sents = sentences(letter).map((x) => x.s);
  return AOP_TERMS.filter((t) =>
    sents.some((s) => t.all.every((r) => r.test(s)) && !(t.none && t.none.test(s)) && !NEG.test(s)),
  ).map((t) => t.label);
}

/** True when a non-negated, non-planned sentence of the letter literally documents the pattern. */
export function literalDone(letter: string, re: RegExp): boolean {
  return sentences(letter).some(({ s }) => re.test(s) && !NEG.test(s));
}
