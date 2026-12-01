# Implementation and validation record

## Implemented behavior

The core setup → three diagnostics → evidence → correction flow remains in the existing Next.js/React layout. Each activity exposes compact pre-answer criteria, and the evaluator receives those same criteria. The sample criteria were rewritten to describe the required reasoning without giving numerical solutions. Generated plans are instructed to do the same. Optional concept reminders retain their use indication on attempts; opening help is not a failure.

Findings include provisional status, evidence type, reason, verified exact excerpt (when present), remaining gap, and next step. “Unable to assess” represents ambiguity or uninterpretable evidence. “Developing” is reserved for relevant partial reasoning or an apparent misconception. Schema, dimension, status/type, and exact-quote validation run before committing evidence. Reviews validate quotations against original or additional learner text, not the app-added separator. These checks establish structural integrity and quotation provenance, not the semantic correctness of a model judgment or robustness against every prompt injection.

A misreading challenge re-evaluates the original answer against its original question and criteria, with no extra quiz. Additional-evidence challenges can append a clarification or choose a prepared targeted follow-up. Unclear-question challenges restate the question and criteria; learners can return without changing the finding or choose a different follow-up that needs a new response. This is a deterministic clarification of the existing task, not an AI-generated paraphrase. Disagreement and agreement have no direct status-update rule. The model is instructed to explain why a review changed or retained a finding.

Per-dimension history retains prior findings, trigger, evidence, resulting status, reasons, and notes-use context. The latest update has a text label. Failed requests retain drafts and prior evidence. In-flight submission locks prevent duplicate UI requests; response IDs prevent duplicate history entries. Requests are never automatically replayed on reload. Live failures never fall back to authored feedback.

Exports retain sample/live mode, activities and criteria, answers, original and reviewed findings, review links, challenge explanations, follow-ups, agreements, reminder use, failures and recovery events, and available model/prompt versions. Sample exports exclude live topic drafts. Version-1 saved sessions remain readable; missing newer explanatory fields are explicitly labeled as unrecorded. Invalid stored sessions get a recovery copy. Sample and live progress remain separate, and reopening the sample resumes its saved progress.

## Investigation of the reported deployed failure

The old plan route returned the same message for upstream **401, 403, and 404**. That message cannot distinguish a rejected credential, denied access, or unavailable model/endpoint. The repository contains no deployment URL, Vercel project connection, deployment logs, or runtime settings. There is no local `.env.local` and no `OPENAI_API_KEY` in this execution environment. Therefore the earlier **deployed** failure's exact cause is unverified; a missing local key does not establish the deployed cause.

Code changes centralize configuration, trim accidental surrounding whitespace, keep the documented `gpt-4.1-mini` default when `OPENAI_MODEL` is blank, and share safe diagnostic classification across both endpoints. The runtime remains Node.js; both routes use the Responses API with Zod Structured Outputs, `store: false`, a 45-second provider timeout, no automatic SDK retries, and a 60-second route budget. Requests remain same-origin checked and size bounded. Signed plan integrity remains server-verified. No alternative model or fake credential was substituted.

Safe server logs use the `[understanding-ai]` prefix with diagnostic ID, route action, category, and HTTP status only. The learner sees a recovery message and support reference, not server setup instructions. Logs omit error objects, provider error bodies, request text, headers, environment values, and credentials.

| Diagnostic category            | Evidence and next investigation                                                                                                                            |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `missing_key`                  | `OPENAI_API_KEY` is absent/blank in this running process. Set that exact server-only variable in the appropriate runtime environment; restart or redeploy. |
| `authentication`               | Upstream HTTP 401. Investigate whether the runtime credential is valid; do not infer model access from this alone.                                         |
| `permission`                   | Upstream HTTP 403. Investigate the API project's permissions and policies.                                                                                 |
| `model_or_endpoint`            | Upstream HTTP 404. Verify `OPENAI_MODEL` and access to it; a 404 alone does not prove a particular key problem.                                            |
| `rate_or_quota`                | Upstream HTTP 429. Inspect project quota/rate limits using provider diagnostics available to the owner.                                                    |
| `request_or_schema`            | Upstream HTTP 400. Inspect model support for Responses and Structured Outputs and the request schema.                                                      |
| `timeout` / `connection`       | No completed provider response. Investigate network reachability or timeout.                                                                               |
| `invalid_or_incomplete_output` | Provider output, refusal, incomplete generation, parsing, or evidence validation failed. No assessment is committed.                                       |

Run `npm run diagnose:ai` **in the failing deployment environment** (or its equivalent with the same runtime configuration). It checks one minimal Responses/Structured Outputs request when a key is available and prints safe diagnostics. This is a small billable API request, not an assessment-quality test. Here it exited with the exact missing setting: **`OPENAI_API_KEY`**. No live request was made. `OPENAI_MODEL` is optional; the chosen model must be available to that API project and support both required APIs. `PLAN_SIGNING_SECRET` is optional and should be stable if set; otherwise the API key signs plans, so rotating it invalidates old plans.

For Vercel, configure variables for the intended Production/Preview environment, redeploy after changes, and correlate the support reference with function logs. `/api/status` reports key presence only; it does not prove connectivity or permission. No production deployment was changed in this task.

## Observed automated checks

- Baseline: all 17 existing unit/API tests passed before changes.
- Updated unit/API suite: 28 tests cover exact quotations, malformed and uncertain output, dimension isolation, upward/downward/unchanged revisions, idempotent agreement and append, sample/live isolation, saved-session compatibility, signed-plan integrity, mocked SDK transport, and safe failure classification.
- Production build and TypeScript check pass under standalone Node 22.
- All 5 browser tests passed against the final production build using headless Chrome. They use an empty server API key; live browser successes are explicitly mocked, not actual model results. The suite covers the complete sample flow, full mocked topic-to-export correction flow, failure/retry with preserved text, duplicate submission prevention, agreement without status changes, cancel/reopen, malformed-review preservation, reload, and a 390px layout/follow-up draft check.
- Desktop and mobile screenshots were visually inspected. Mobile inspection: controls and text fit at 390px, keyboard focus is visible, conversation and understanding panel stack, and no horizontal overflow is detected.

Use `npm test`, `npm run typecheck`, `npm run build`, then `npm run test:browser`. Install Chromium first with `npx playwright install chromium`, or run `PLAYWRIGHT_CHANNEL=chrome npm run test:browser` with an installed Chrome. Browser tests start their own production server on port 3013 and deliberately clear its API key.

## Evaluation fixture and future evaluation

[tests/fixtures/recursion.json](../tests/fixtures/recursion.json) contains independently authored expected judgments for a single recursive-countdown explanation criterion: correct, partial, incorrect, ambiguous, alternatively worded, irrelevant, and instruction-injection answers. `actualModelResults` is explicitly null. This fixture was not run against a real model. It is synthetic test material, not participant data.

When configuration is available, compare actual model responses against those expectations and independently review disagreements, exact quote selection, alternative terminology, and whether reviews change for good reasons. Record model ID, prompt version, time, and raw validated outputs separately from the authored expectations. Run a consented learner pilot using [PILOT.md](PILOT.md), including overestimation and unchanged-review cases. No participant study, learning gain, accuracy result, or instructor endorsement is claimed.

## Remaining limits

Real live generation/assessment/review and the original deployed failure remain unverified without runtime access and a working key. Generated materials can contain factual mistakes or reveal too much in criteria despite prompt instructions; review them before a pilot. The three activities provide limited evidence, and use of notes does not establish independent recall. Review provenance is local interaction history, not a tamper-proof research audit. Anonymous API endpoints still need deployment-level traffic limits before broad public use. No accounts, database, instructor dashboard, LMS integration, or autonomous agents were added.
