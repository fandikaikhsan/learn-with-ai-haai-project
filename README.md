# Understanding Model

A learning prototype for college students who use conversational AI. Learners answer a question, inspect the AI's assessment and the evidence behind it, challenge a finding, and try a targeted follow-up to update the Understanding Model.

- [Demo video](https://youtu.be/uEDekNryzTE)
- [Live prototype](https://learn-with-ai-haai-project.vercel.app/)

## Project motivation

In the project survey of 13 students, 8 reported using AI daily and 10 said they had felt they understood something while using AI, then realized they could not apply it independently. The prototype asks learners to show their reasoning and gives them a way to inspect and correct the AI's interpretation. See the [project brief](description-2.md) and the [learner walkthrough](docs/PILOT.md).

## How it works

The main entry point asks **what the learner wants to learn**. OpenAI can ask one clarification about scope, prior knowledge, or the learner's goal, then prepares a short introduction and exactly three diagnostic activities: explanation, problem solving, and application. Setup conversation is not counted as understanding evidence.

**LLM fundamentals** is a curated example accessible with **Explore LLM example**. It demonstrates the core interaction without an API key through three activities.

1. **Explain:** describe tokens and tokenization.
2. **Work through a problem:** calculate distances in a toy embedding space and interpret them.
3. **Apply:** propose a reliable workflow when an LLM invents a citation.

The interface is a single conversation with a small understanding panel. Findings distinguish evidence of understanding, developing understanding, insufficient evidence, and not assessed. The learner can open **What this checks** before answering, inspect exact evidence and remaining gaps, record agreement, and challenge a specific finding. A review can reconsider the original answer, accept additional evidence, or clarify the task without requiring another quiz. Optional follow-ups update only their dimension. Earlier findings stay available in per-dimension history. Ambiguous responses can be **Unable to assess** rather than being treated as low ability.

Topic selection, clarification, and understanding checks happen in a single conversation. Each custom topic has three AI-generated diagnostics and one prepared follow-up per dimension.

## Run locally

Use Node.js 22.12 or newer (including the browser accessibility checks).

```sh
npm ci
cp .env.example .env.local
```

If `.env.local` already exists, edit it rather than copying over it. Set:

```dotenv
OPENAI_API_KEY=your-api-key
OPENAI_MODEL=gpt-4.1-mini
```

```sh
npm run dev
```

Open the localhost URL printed by Next.js. Restart after changing the key. The key stays on the server; never prefix it with `NEXT_PUBLIC_` or commit `.env.local`.

Without a key, use **Explore LLM example**. It loads two sample responses and leaves the third activity to demonstrate. Example answers are read-only and assessments are authored fixtures; no API calls are made. Open an assessment to inspect its evidence, record agreement, or challenge it. Try **You misread my answer** for an authored unchanged review or **I want to add evidence** for an authored clarification. A targeted sample follow-up is optional. The example resumes its saved progress when reopened. **Back to my topic** restores your own topic, setup conversation, and drafts; the example does not replace them. Starting a new topic clears the active learning session after confirmation when work is present.

## Deploy to Vercel

Import the repository as a Next.js project. Add `OPENAI_API_KEY` and optionally `OPENAI_MODEL` in the project's environment variables, then deploy using `npm run build`. No database is required. The model must support the Responses API and Structured Outputs, and be accessible to your API project.

Configure deployment-level rate limits for the anonymous `/api/plan` and `/api/assess` endpoints when deploying for public use.

The server signs generated activities and rubrics, and the assessment endpoint verifies the signature. Signing uses `OPENAI_API_KEY` by default. Optionally set a stable server-only `PLAN_SIGNING_SECRET`. Rotating the signing key invalidates existing custom plans and requires starting a new topic.

## Implementation

| File                          | Purpose                                                                               |
| ----------------------------- | ------------------------------------------------------------------------------------- |
| `components/learning-app.tsx` | Single conversation, evidence panel, challenge flow, browser persistence              |
| `lib/curriculum.ts`           | Curated LLM example questions, notes, rubrics, and follow-ups                         |
| `lib/learning-plan.ts`        | Custom-topic plan schema and activity conversion                                      |
| `lib/plan-signature.ts`       | Server signing and verification of generated plans                                    |
| `app/api/plan/route.ts`       | Topic clarification and a bounded three-activity plan                                 |
| `lib/ai-server.ts`            | Shared server configuration, prompt versions, and credential-safe failure diagnostics |
| `lib/prompts.ts`              | Topic-setup and evaluator prompts                                                     |
| `lib/model.ts`                | Assessment schema, exact-excerpt validation, update rule                              |
| `app/api/assess/route.ts`     | Server validation and OpenAI evaluation                                               |
| `lib/demo.ts`                 | Authored example responses and assessments                                            |

Only tested dimensions receive findings. A review or follow-up appends a finding for its specific dimension; the newest finding is current and earlier findings remain inspectable. Agreement does not alter an AI assessment. This simple rule is inspectable, not a statistical or validated ability model.

## Data and validation

Custom-topic progress is saved under `understand-topic-session-v1`, the example under `understand-topic-example-v1`, and drafts under `understand-topic-drafts-v1`. The app has no accounts, shared database, or analytics. Clearing browser data removes progress; exports contain mode, activities/criteria, setup conversation, responses, findings, review links and history, challenge reasons, reminder use, failure/recovery events, and available model/prompt versions. Sample exports omit live drafts. Earlier version-1 sessions remain readable; new fields absent from older findings are labeled as unrecorded.

In live mode, topic-setup messages go to OpenAI to narrow the topic and generate activities. Assessment requests send the current answer, challenge reason, and notes-use indication with the signed question, learner-visible criteria, and notes. Reconsideration sends the original answer and selected prior finding; additional-evidence review also sends the clarification. Other response history is not sent. Requests use `store: false`; consult [OpenAI's data controls](https://developers.openai.com/api/docs/guides/your-data) for provider-side handling. In example mode, no OpenAI requests are sent.

```sh
npm test
npm run typecheck
npm run build
npx playwright install chromium
npm run test:browser
```

Use `PLAYWRIGHT_CHANNEL=chrome npm run test:browser` to use an installed Chrome. Browser tests start a production server with an empty key and use mocked live responses. `npm run diagnose:ai` checks API connectivity with one small request when a key is configured, or reports a missing key. See the [validation record](docs/VALIDATION.md) for observed checks, deployment diagnostics, and the assessment fixture.

Checks cover evidence validation, challenge isolation, downward revisions, request validation, missing-key behavior, three-activity scope, signed-plan integrity, and a mocked flow covering topic clarification, generation, assessment, and reload. The integration test exercises the OpenAI SDK with a simulated transport. These checks assess application behavior. The [learner walkthrough](docs/PILOT.md) focuses on how learners interpret evidence and exercise control over assessment reviews.

Original project work includes the interface, curriculum, rubrics, prompts, evidence model, and correction flow. OpenAI supplies live evaluations and feedback. Next.js/React provide the framework, and Zod validates structured data. Implementation reference: [OpenAI Structured Outputs](https://developers.openai.com/api/docs/guides/structured-outputs). Numeric embeddings are invented teaching examples.
