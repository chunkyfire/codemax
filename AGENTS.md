<!-- LOVABLE:BEGIN -->

> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

<!-- LOVABLE:END -->

## Architecture rules

- Fee codes come from the closed official `src/data/catalog.compact.json` plus source-backed priority data in `src/data/priority-catalog.json`, loaded server-side only. Included-only 03320 remains an audit target, never an extra fee; 32015 is a source-defined administrative marker, not a fee. EBM includes regional SNR; GOÄ never does.
- `src/lib/analyze.server.ts` uses deterministic candidates (all original priorities, corrected alternatives, encounter bases, clinical anchors and catalogue service terms) followed directly by budgeted parallel Jev questions. `workbench.ts` combines the clinical answers with their all/any/evidence trees. Normal successful analysis has no generative routing, matching or context requests. An outage fallback is identified explicitly and never produces a fake Jev percentage.
- Each analysis returns request-scoped metrics (stage wall times, call counts, model ids) but never letter text or provider bodies. Why: transparency without privacy leaks.
- PDF import uses the pdfjs legacy build plus local Tesseract OCR for low-text pages, one worker per import, terminated in finally. Why: standard pdfjs 6 build needs JS features missing in current browsers; scans must stay local.
- Letter text is persisted only in the shared `cases` table via `src/lib/cases.ts`, never logged; file extraction runs in the browser. Access is a shared-password gate, not accounts: `src/lib/gate.functions.ts` (requireGate middleware, unlockSite/isUnlocked/lockSite, SITE_PASSWORD + SESSION_SECRET env vars, timing-safe compare) protects the `_authenticated` routes and every data/AI server function; `cases`/`case_billing` have no anon/authenticated grants or policies and are read/written only via supabaseAdmin inside gated handlers. Why: the whole team shares one login, and medical letters must never be publicly reachable.
- Raw Jev probabilities describe documentary answers, never legal billing safety. Mandatory clinical conditions and provider, inclusion, combination, date and case-history rules override a positive performance answer. Missing exact evidence prevents automatic selection.
- Routine SynLab analyses and Radiologie 360° imaging are separate and excluded from the own-service copy list. Own ultrasound, venous blood collection and laboratory administrative markers are distinct; BGA/POCT plus Influenza/SARS-CoV-2/RSV antigen rapid tests (only with literal Schnelltest/Antigen wording, never PCR) are own service unless explicitly external.
- Service date/time is a user-controlled input (default: now) passed to evaluation and the catalogue-quarter guard, taking precedence over letter dates; time-dependent fees are decided deterministically from it. Why: time rules and historical guards must agree with the user-selected contact.
- Compact results use pure display groups and ResultAlternatives; only explicit families with pairwise conflicts group, while surcharges remain separate. Why: conflict chains are not transitive and UI grouping must never alter eligibility, copied quantities or stored results.
- The work page lives under `src/routes/_authenticated/` (client-only gate to `/auth`); `suggestCodes` requires auth. Why: stored letters and AI analysis must not be public.
- `RULES_VERSION` in `src/lib/workbench.ts` is written into every analysis result; bump it on every rule change. Why: pilot results must be traceable to a rule set.
- Re-analysis of an unchanged letter updates the current case; only a changed letter, import or "Neuer Fall" creates a new one; sample-letter runs are never stored. Letter byte limit is shared via `src/lib/limits.ts`. Fonts are self-hosted via @fontsource.
- Letter text is cleaned in the browser by `src/lib/deidentify.ts` (paste, import and before every server call); that cleaned text is the one letter analysed, stored, hashed and quoted. Why: direct identifiers must not leave the device.
- Stage 2 is newmean pii-large (`@newmean-ai/pii`, builtin WASM engine, CPU) in `pii.worker.ts`, controlled by `pii-runner.ts` and post-processed by `deidentify-model.ts`; files are served same-origin (tokenizer in `public/pii-model/`, weights as the Lovable asset `src/assets/pii-model_q4e.onnx.asset.json`) with the package's SHA-256 check (no Hugging Face/CDN), loaded on the first pasted/imported/analysed letter and kept until the tab closes; on failure the rule filter runs alone with a visible line. The model never removes dates, years or times and its DATE_OF_BIRTH is ignored (birth dates: rule filter only). `result.deid.modelId` names the model (null when rules only). Why: run 2 of the comparison (`scripts/pii-eval/results.md`, date protection added after run 1) passed the agreed criteria; OpenMed was removed.
- Model comparisons: `scripts/pii-eval/` only (outside bundle); criteria fixed before tuning, tune on one half, score on the other.
- Subdirectories have their own `AGENTS.md`; read it before changing files there.
- AI calls use `openRouterRoute()` (openrouter.server.ts): with `OPENROUTER_API_KEY` directly to openrouter.ai/api/v1 (`OPENROUTER_BASE_URL` overrides); else transitionally via the connector gateway, whose key never goes to OpenRouter. Remove the gateway path once the direct key is verified. Keep Jev's latest alias and Gemini's explicit model. Costs: USD → dated ECB euro; old credit rows are token estimates. Why: runnable without Lovable, live app stays up.
- Second opinion: on-demand streamed review stored with model and letter hash; never changes selection/eligibility; catalogue/profile/quote validation server-side. Why: keep billing safeguards and history.
- Footer AI costs: grouped by workflow (analysis incl. fallback, second opinion incl. old models) plus one total, keeping stored models and FX dates.
- Tests/scripts use only invented names and contacts (Musterklinik, *.example). Why: source is prepared for publication.
- Self-hosters fetch PII weights with `scripts/fetch-pii-model.mjs` into gitignored `public/pii-model/onnx/`; the worker falls back there if the Lovable asset fails. License GPL-3.0-or-later.
