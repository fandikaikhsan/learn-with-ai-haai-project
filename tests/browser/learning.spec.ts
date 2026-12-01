import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { dimensions } from "../../lib/curriculum";
import fixture from "../fixtures/recursion.json";

const goal = "I know functions and want to trace a recursive countdown.";
const plan = {
  title: fixture.topic,
  goal,
  introduction:
    "A recursive function calls itself on a smaller input. A guard can return without another call. Trace how the input changes and when it reaches that guard.",
  activities: dimensions.map((dimension, i) => ({
    title: ["Stopping condition", "Trace a call", "Apply a guard"][i],
    dimension,
    question:
      i === 0
        ? fixture.question
        : i === 1
          ? "Trace countdown(2), including the inputs and the return condition."
          : "Describe a stopping condition for recursively traversing folders with no subfolders.",
    criteria:
      i === 0
        ? fixture.criteria
        : "Explain your reasoning and the condition under which another call is or is not made.",
    notes: ["At n <= 0 this countdown returns without recursing."],
    followup: {
      question:
        "What happens to countdown(3) if the return condition is removed? Explain why.",
      criteria:
        "Explain the effect of removing the terminating condition and justify the result.",
    },
  })),
};
const signed = { plan, signature: "a".repeat(64) };

async function mockLive(
  page: Page,
  options: { failFirst?: boolean; malformedReview?: boolean } = {},
) {
  let assessmentCalls = 0;
  await page.route("**/api/status", (route) =>
    route.fulfill({ json: { configured: true } }),
  );
  await page.route("**/api/plan", (route) =>
    route.fulfill({
      json: {
        message: "Activities ready.",
        clarification: null,
        learningPlan: signed,
        model: "browser-mock",
        promptVersion: "visible-criteria-v2",
      },
    }),
  );
  await page.route("**/api/assess", async (route) => {
    assessmentCalls++;
    const input = route.request().postDataJSON();
    if (options.failFirst && assessmentCalls === 1) {
      await new Promise((resolve) => setTimeout(resolve, 150));
      await route.fulfill({
        status: 502,
        json: {
          error: "The service could not complete this step. Your work is kept.",
        },
      });
      return;
    }
    if (options.malformedReview && input.review) {
      await route.fulfill({ json: { feedback: "Missing findings" } });
      return;
    }
    const reviewed = Boolean(input.review);
    await route.fulfill({
      json: {
        feedback: reviewed
          ? "On reconsideration the original answer supplies the stopping condition and progress toward it. The finding changes."
          : "The stopping condition was recognized; more of the reasoning should be inspected.",
        assessments: [
          {
            dimension: input.challengeDimension || "explanation",
            status: reviewed ? "supported" : "developing",
            evidenceType: reviewed ? "reasoning" : "partial",
            quote: input.answer,
            reason: reviewed
              ? "The original wording explicitly explains the terminating branch and decreasing counter; this was missed before."
              : "The initial judgment identifies a possible gap in the stopping explanation.",
            gap: reviewed
              ? "No material gap on this criterion. Other dimensions remain unassessed."
              : "The connection between decreasing inputs and the terminating branch needs review.",
            nextStep: "Try tracing a different starting input.",
          },
        ],
        model: "browser-mock",
        source: "openai",
        promptVersion: "evidence-review-v2",
        question: plan.activities[0].question,
        criteria: plan.activities[0].criteria,
      },
    });
  });
  return () => assessmentCalls;
}

async function setupLive(page: Page) {
  await page.goto("/");
  await page
    .getByLabel("What would you like to learn?", { exact: true })
    .fill(goal);
  await page.getByRole("button", { name: "Discuss this topic" }).click();
  await expect(page.getByLabel("Your response", { exact: true })).toBeVisible();
}

async function downloadSession(page: Page) {
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export session" }).click();
  const download = await downloadPromise;
  return JSON.parse(await readFile((await download.path())!, "utf8"));
}

test("sample: complete, inspect, reconsider unchanged, add evidence, clarify, export; no AI calls", async ({
  page,
}) => {
  let apiCalls = 0;
  page.on("request", (r) => {
    if (/\/api\/(plan|assess)$/.test(r.url())) apiCalls++;
  });
  await page.goto("/");
  await page
    .getByLabel("What would you like to learn?", { exact: true })
    .fill("Keep my own topic draft");
  await page
    .getByRole("button", { name: "Explore LLM example", exact: true })
    .click();
  await page
    .getByText("Need a short concept reminder?", { exact: true })
    .click();
  await page.getByRole("button", { name: "Show sample feedback" }).click();
  await expect(page.getByText("3 / 3 activities")).toBeVisible();
  const finding = page.locator("#finding-embeddings-problem_solving");
  await finding.getByText("Why this assessment?", { exact: true }).click();
  await expect(finding.locator("blockquote").first()).toContainText(
    "Kitten is closer",
  );
  await finding.getByRole("button", { name: "Challenge this" }).click();
  await finding.getByRole("button", { name: "Reconsider my answer" }).click();
  await expect(
    finding.getByText("Latest finding · reviewed, unchanged", { exact: true }),
  ).toBeVisible();
  await finding.getByRole("button", { name: "Challenge this" }).click();
  await page.getByLabel("Reason for disagreement").selectOption("evidence");
  await page.getByRole("button", { name: "Review added evidence" }).click();
  await expect(
    finding.getByText("Latest finding · assessment revised", { exact: true }),
  ).toBeVisible();
  await expect(
    page.locator("#finding-embeddings-explanation .status"),
  ).toHaveText("Developing");
  await finding.getByText("Assessment history (3)", { exact: true }).click();
  await expect(finding.locator(".history li")).toHaveCount(3);
  await finding.getByRole("button", { name: "Challenge this" }).click();
  await page.getByLabel("Reason for disagreement").selectOption("unclear");
  await page
    .getByRole("button", { name: "Keep assessment and return" })
    .click();
  const exported = await downloadSession(page);
  expect(exported.mode).toBe("demo");
  expect(exported.activities).toHaveLength(3);
  expect(exported.activities[0].criteria).toBeTruthy();
  expect(exported.evidence).toHaveLength(5);
  expect(
    exported.evidence.find(
      (e: { topicId: string }) => e.topicId === "generation",
    ).reviewedNotes,
  ).toBe(true);
  expect(
    exported.events.some((e: { type: string }) => e.type === "clarification"),
  ).toBe(true);
  expect(exported.drafts.setup).toBeUndefined();
  expect(apiCalls).toBe(0);
  await page.getByRole("button", { name: "Back to my topic" }).click();
  await expect(
    page.getByLabel("What would you like to learn?", { exact: true }),
  ).toHaveValue("Keep my own topic draft");
});

test("mocked live: setup, recover, prevent duplicates, inspect, cancel, review change, history and export", async ({
  page,
}) => {
  const calls = await mockLive(page, { failFirst: true });
  await setupLive(page);
  const criteria = page.locator(".current-question details");
  await criteria.locator("summary").click();
  await expect(criteria).toContainText(fixture.criteria);
  const answer = fixture.cases.find((c) => c.id === "alternative")!.answer;
  await page.getByLabel("Your response", { exact: true }).fill(answer);
  await page.locator("form").evaluate((form: HTMLFormElement) => {
    form.requestSubmit();
    form.requestSubmit();
  });
  await expect(page.locator("#request-error")).toBeVisible();
  expect(calls()).toBe(1);
  await expect(page.getByLabel("Your response", { exact: true })).toHaveValue(
    answer,
  );
  await page.getByRole("button", { name: "Retry this step" }).click();
  const finding = page.locator("#finding-check-1-explanation");
  await expect(finding.locator(".status")).toHaveText("Developing");
  expect(calls()).toBe(2);
  await finding.getByText("Why this assessment?", { exact: true }).click();
  await expect(finding.locator("blockquote").first()).toHaveText(answer);
  await finding.getByRole("button", { name: "This seems fair" }).click();
  await expect(finding.locator(".status")).toHaveText("Developing");
  await page
    .getByLabel("Your response", { exact: true })
    .fill("Keep my next activity draft");
  await finding.getByRole("button", { name: "Challenge this" }).click();
  await page
    .getByLabel("Your perspective (optional)")
    .fill("The terminating branch is already in my answer.");
  await page.getByRole("button", { name: "Cancel review" }).click();
  await expect(page.getByLabel("Your response", { exact: true })).toHaveValue(
    "Keep my next activity draft",
  );
  await finding.getByRole("button", { name: "Challenge this" }).click();
  await expect(page.getByLabel("Your perspective (optional)")).toHaveValue(
    "The terminating branch is already in my answer.",
  );
  await page.getByRole("button", { name: "Reconsider my answer" }).click();
  await expect(finding.locator(".status")).toHaveText(
    "Evidence of understanding",
  );
  await finding.getByText("Assessment history (2)", { exact: true }).click();
  await expect(finding.locator(".history li")).toHaveCount(2);
  await expect(
    page.locator("#finding-check-2-problem_solving .status"),
  ).toHaveText("Not assessed");
  await page.screenshot({
    path: "test-results/desktop-reviewed.png",
    fullPage: true,
  });
  const exported = await downloadSession(page);
  expect(exported.mode).toBe("live");
  expect(exported.evidence).toHaveLength(2);
  expect(exported.evidence[0].answer).toBe(exported.evidence[1].answer);
  expect(exported.evidence[1].reviewOf).toBe(exported.evidence[0].id);
  expect(exported.evidence[1].promptVersion).toBe("evidence-review-v2");
  for (const type of [
    "failure",
    "retry",
    "recovered",
    "cancel",
    "agreement",
    "challenge",
  ])
    expect(exported.events.some((e: { type: string }) => e.type === type)).toBe(
      true,
    );
  await page.reload();
  await expect(page.locator("#finding-check-1-explanation .status")).toHaveText(
    "Evidence of understanding",
  );
  await expect(page.getByLabel("Your response", { exact: true })).toHaveValue(
    "Keep my next activity draft",
  );
});

test("mocked live: malformed review keeps the previous finding, original answer and review draft", async ({
  page,
}) => {
  await mockLive(page, { malformedReview: true });
  await setupLive(page);
  await page
    .getByLabel("Your response", { exact: true })
    .fill(fixture.cases[0].answer);
  await page.getByRole("button", { name: "Send response" }).click();
  const finding = page.locator("#finding-check-1-explanation");
  await finding.getByRole("button", { name: "Challenge this" }).click();
  await page
    .getByLabel("Your perspective (optional)")
    .fill("Keep this review draft");
  await page.getByRole("button", { name: "Reconsider my answer" }).click();
  await expect(page.locator("#request-error")).toContainText(
    "incomplete result",
  );
  await expect(finding.locator(".status")).toHaveText("Developing");
  await expect(page.getByLabel("Your perspective (optional)")).toHaveValue(
    "Keep this review draft",
  );
  await expect(
    finding.getByText("Assessment history (1)", { exact: true }),
  ).toBeVisible();
});

test("small screen: follow-up cancellation retains drafts and dimension isolation", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await mockLive(page);
  await setupLive(page);
  await page
    .getByLabel("Your response", { exact: true })
    .fill(fixture.cases[0].answer);
  await page.getByRole("button", { name: "Send response" }).click();
  const finding = page.locator("#finding-check-1-explanation");
  await finding.getByRole("button", { name: "Challenge this" }).click();
  await page.getByLabel("Reason for disagreement").selectOption("unclear");
  await page.getByRole("button", { name: "Try a targeted follow-up" }).click();
  await page
    .getByLabel("Your response", { exact: true })
    .fill("Keep my follow-up draft");
  await page.getByRole("button", { name: "Cancel follow-up" }).click();
  await finding.getByRole("button", { name: "Challenge this" }).click();
  await page.getByRole("button", { name: "Try a targeted follow-up" }).click();
  await expect(page.getByLabel("Your response", { exact: true })).toHaveValue(
    "Keep my follow-up draft",
  );
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: "test-results/mobile-followup.png",
    fullPage: true,
  });
});

test("unconfigured real server: setup failure and retry keep text; explicit sample recovery", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByLabel("What would you like to learn?", { exact: true })
    .fill(goal);
  await page.getByRole("button", { name: "Discuss this topic" }).click();
  await expect(page.locator("#request-error")).toContainText(
    "Your work is kept",
  );
  await expect(
    page.getByLabel("What would you like to learn?", { exact: true }),
  ).toHaveValue(goal);
  await page.getByRole("button", { name: "Retry this step" }).click();
  await expect(page.locator("#request-error")).toBeVisible();
  await expect(
    page.getByLabel("What would you like to learn?", { exact: true }),
  ).toHaveValue(goal);
  await page
    .locator("#request-error")
    .getByRole("button", { name: "Explore LLM example" })
    .click();
  await expect(page.getByText("Sample response (read-only)")).toBeVisible();
  await page.getByRole("button", { name: "Back to my topic" }).click();
  await expect(
    page.getByLabel("What would you like to learn?", { exact: true }),
  ).toHaveValue(goal);
});
