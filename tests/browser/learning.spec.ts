import { test, expect, type Page, type Locator } from "@playwright/test";
import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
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

async function openAssessment(finding: Locator) {
  const details = finding.locator(".assessment-details");
  if ((await details.getAttribute("open")) === null)
    await details.locator(":scope > summary").click();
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
  await page.getByRole("button", { name: "Example", exact: true }).click();
  await page
    .getByText("Need a short concept reminder?", { exact: true })
    .click();
  await page.getByRole("button", { name: "Show sample feedback" }).click();
  await expect(page.getByText("3 / 3 activities")).toBeVisible();
  const finding = page.locator("#finding-embeddings-problem_solving");
  await openAssessment(finding);
  await expect(finding.locator("blockquote").first()).toContainText(
    "Kitten is closer",
  );
  await openAssessment(finding);
  await finding.getByRole("button", { name: "Challenge this" }).click();
  await finding.getByRole("button", { name: "Reconsider my answer" }).click();
  await expect(
    finding.getByText("Reviewed · assessment unchanged", { exact: true }),
  ).toBeVisible();
  await openAssessment(finding);
  await finding.getByRole("button", { name: "Challenge this" }).click();
  await page.getByLabel("Reason for disagreement").selectOption("evidence");
  await page.getByRole("button", { name: "Review added evidence" }).click();
  await expect(
    finding.getByText("Updated after review", { exact: true }),
  ).toBeVisible();
  await expect(
    page.locator("#finding-embeddings-explanation .status"),
  ).toHaveText("Developing");
  await finding.getByText("Assessment history (3)", { exact: true }).click();
  await expect(finding.locator(".history li")).toHaveCount(3);
  await openAssessment(finding);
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
  await openAssessment(finding);
  await expect(finding.locator("blockquote").first()).toHaveText(answer);
  await finding.getByRole("button", { name: "This seems fair" }).click();
  await expect(finding.locator(".status")).toHaveText("Developing");
  await page
    .getByLabel("Your response", { exact: true })
    .fill("Keep my next activity draft");
  await openAssessment(finding);
  await finding.getByRole("button", { name: "Challenge this" }).click();
  await page
    .getByLabel("Your perspective (optional)")
    .fill("The terminating branch is already in my answer.");
  await page.getByRole("button", { name: "Cancel review" }).click();
  await expect(page.getByLabel("Your response", { exact: true })).toHaveValue(
    "Keep my next activity draft",
  );
  await openAssessment(finding);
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
  ).toHaveText("Not answered yet");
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
  await openAssessment(finding);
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
  await expect(finding.locator(".history")).toHaveCount(0);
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
  await openAssessment(finding);
  await finding.getByRole("button", { name: "Challenge this" }).click();
  await page.getByLabel("Reason for disagreement").selectOption("unclear");
  await page.getByRole("button", { name: "Try a targeted follow-up" }).click();
  await page
    .getByLabel("Your response", { exact: true })
    .fill("Keep my follow-up draft");
  await page.getByRole("button", { name: "Cancel follow-up" }).click();
  await openAssessment(finding);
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
    .getByRole("button", { name: "Example" })
    .click();
  await expect(page.getByText("Sample response (read-only)")).toBeVisible();
  await page.getByRole("button", { name: "Back to my topic" }).click();
  await expect(
    page.getByLabel("What would you like to learn?", { exact: true }),
  ).toHaveValue(goal);
});

async function checkAccessibility(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(
    results.violations.map((violation) => ({
      id: violation.id,
      impact: violation.impact,
      targets: violation.nodes.map((node) => node.target),
    })),
  ).toEqual([]);
}

test("keyboard navigation, setup guidance, and error recovery are accessible", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "What would you like to understand?" }),
  ).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("link", { name: "Skip to current activity" }),
  ).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#current-activity")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(
    page.getByLabel("What would you like to learn?", { exact: true }),
  ).toBeFocused();
  await checkAccessibility(page);
  await expect(
    page.getByRole("button", { name: "Discuss this topic" }),
  ).toBeDisabled();
  await page
    .getByLabel("What would you like to learn?", { exact: true })
    .focus();
  await page.screenshot({
    path: "test-results/ui-setup-desktop.png",
    fullPage: true,
  });
  await page.keyboard.type(goal);
  await page.keyboard.press("Tab");
  await expect(
    page.getByRole("button", { name: "Discuss this topic" }),
  ).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#request-error")).toBeFocused();
  await checkAccessibility(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
  expect(await page.locator(".session-overview > .session-steps").evaluate((element) => getComputedStyle(element, "::before").transitionDuration)).toBe("0s");
  await expect(
    page.getByLabel("What would you like to learn?", { exact: true }),
  ).toHaveValue(goal);
});

test("a setup clarification is visible beside its response field without opening history", async ({
  page,
}) => {
  await page.route("**/api/plan", (route) =>
    route.fulfill({
      json: {
        message: "One question",
        clarification: "Which programming language do you use?",
        learningPlan: null,
        model: "browser-mock",
        promptVersion: "visible-criteria-v2",
      },
    }),
  );
  await page.goto("/");
  await page
    .getByLabel("What would you like to learn?", { exact: true })
    .fill("I want to learn recursion.");
  await page.getByRole("button", { name: "Discuss this topic" }).click();
  await expect(page.locator(".setup-clarification")).toContainText(
    "Which programming language do you use?",
  );
  await expect(
    page.getByLabel("A little more context", { exact: true }),
  ).toBeVisible();
  await expect(page.locator(".transcript")).not.toHaveAttribute("open");
});

test("sample evidence and review form are accessible and fit at 320 CSS pixels", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Example", exact: true }).click();
  await checkAccessibility(page);
  const finding = page.locator("#finding-embeddings-problem_solving");
  await openAssessment(finding);
  await openAssessment(finding);
  await finding.getByRole("button", { name: "Challenge this" }).click();
  await page.getByLabel("Reason for disagreement").selectOption("evidence");
  await checkAccessibility(page);
  await page.screenshot({
    path: "test-results/ui-review-desktop.png",
    fullPage: true,
  });
  await page.setViewportSize({ width: 320, height: 800 });
  await checkAccessibility(page);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  const undersized = await page
    .locator("button:visible, summary:visible")
    .evaluateAll((elements) =>
      elements
        .map((element) => ({
          label: element.textContent,
          rect: element.getBoundingClientRect(),
        }))
        .filter(({ rect }) => rect.width < 24 || rect.height < 44)
        .map(({ label }) => label),
    );
  expect(undersized).toEqual([]);
  await page.screenshot({
    path: "test-results/ui-review-mobile-320.png",
    fullPage: true,
  });
  await page.getByRole("button", { name: "Cancel review" }).click();
  await expect(
    finding.getByRole("button", { name: "Challenge this" }),
  ).toBeFocused();
  await page.getByRole("button", { name: "Inspect evidence" }).click();
  await expect(page.locator("#finding-embeddings-explanation")).toBeFocused();
  await page.getByRole("link", { name: "Skip to current activity" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#current-activity")).toBeFocused();
});

test("simplified header, icon export, and topic cards keep the active task clear", async ({
  page,
}) => {
  await mockLive(page);
  await setupLive(page);
  await expect(page.locator(".brand h1")).toHaveText("Understanding Model");
  await expect(
    page.getByText("Human–AI learning prototype", { exact: true }),
  ).toHaveCount(0);
  await expect(page.locator(".mode-label")).toHaveText("Your Topic");
  await expect(
    page.locator(".session-scope, .workspace-nav, .panel-return, footer"),
  ).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Example", exact: true }),
  ).toHaveCSS("background-color", "rgb(255, 255, 255)");
  const save = page.getByRole("button", {
    name: "Export session",
    exact: true,
  });
  await expect(save).toHaveText("");
  await expect(save.locator("svg")).toHaveCount(1);
  await expect(
    page.getByRole("button", { name: "Start new topic" }),
  ).not.toHaveCSS("text-decoration-line", "underline");
  const cards = page.locator(".concept");
  await expect(cards).toHaveCount(3);
  await expect(
    page.locator(".current-concept > .concept-heading h3"),
  ).toContainText("Stopping condition");
  const colors = await cards.evaluateAll((nodes) =>
    nodes.map((node) => getComputedStyle(node).backgroundColor),
  );
  expect(colors[0]).not.toBe(colors[1]);
  await expect(
    cards.first().getByText("Not answered yet", { exact: true }),
  ).toBeVisible();
  await expect(
    cards.first().getByText("Explain it", { exact: true }),
  ).toHaveCount(0);
  await page.evaluate(() => scrollTo(0, 250));
  await expect(page.locator(".compact-title")).toHaveText(
    `Topic: ${fixture.topic}`,
  );
  await expect(
    page.locator(".session-overview [aria-current=step]"),
  ).toContainText("Try three activities");
  await expect(
    page.locator(".session-overview .is-done .step-number"),
  ).toHaveText("✓");
  await page.evaluate(() => scrollTo(0, 0));
  await expect(page.getByRole("region", {name: "Session progress", exact: true})).toHaveCount(0);
  await page.screenshot({path: "test-results/ui-diffusion-progress-desktop.png"});
  await page
    .getByLabel("Your response", { exact: true })
    .fill(fixture.cases[0].answer);
  await page.getByRole("button", { name: "Send response" }).click();
  const firstFinding = page.locator("#finding-check-1-explanation");
  await expect(
    firstFinding.getByText("AI estimate", { exact: true }),
  ).toBeVisible();
  await expect(
    firstFinding.getByText("View assessment", { exact: true }),
  ).toBeVisible();
  await expect(firstFinding.locator(".assessment-details")).not.toHaveAttribute(
    "open",
  );
  await expect(
    firstFinding.getByRole("button", { name: "Challenge this" }),
  ).not.toBeVisible();
  await expect(firstFinding.locator(".revision, .history")).toHaveCount(0);
  await expect(
    page.locator(".current-concept > .concept-heading h3"),
  ).toContainText("Trace a call");
  await page.evaluate(() =>
    scrollTo(
      0,
      document.querySelector<HTMLElement>(".workspace")!.offsetTop - 80,
    ),
  );
  await page.screenshot({ path: "test-results/ui-simplified-sidebar.png" });
  const exported = await downloadSession(page);
  expect(exported.mode).toBe("live");
  expect(exported.evidence).toHaveLength(1);
});

test("compact progress and sticky sidebar remain usable while scrolling and reviewing", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 650 });
  await page.goto("/");
  await page.getByRole("button", { name: "Example", exact: true }).click();
  await expect(page.locator("#current-activity")).toBeFocused();
  await page.evaluate(() => scrollTo(0, 0));
  const compact = page.getByRole("region", {
    name: "Session progress",
    exact: true,
  });
  await expect(compact).toHaveCount(0);
  await page.evaluate(() =>
    scrollTo(
      0,
      document.querySelector<HTMLElement>(".workspace")!.offsetTop - 80,
    ),
  );
  await expect(compact).toBeVisible();
  await expect(compact.locator(".compact-title")).toHaveText(
    "Topic: LLM fundamentals",
  );
  await expect(compact.locator("[aria-current=step]")).toHaveAttribute(
    "aria-label",
    /Step 2/,
  );
  await expect(compact.locator(".is-done .step-number")).toHaveText("✓");
  const sidebar = page.locator("#understanding-panel");
  await expect(sidebar).toHaveCSS("position", "sticky");
  const before = await sidebar.boundingBox();
  await page.evaluate(() => scrollBy(0, 80));
  await expect
    .poll(async () => Math.round((await sidebar.boundingBox())!.y))
    .toBe(Math.round(before!.y));
  await expect
    .poll(
      async () =>
        (await sidebar.boundingBox())!.y >=
        (await compact.boundingBox())!.height,
    )
    .toBe(true);
  await sidebar.focus();
  await page.keyboard.press("End");
  await expect
    .poll(() => sidebar.evaluate((element) => element.scrollTop))
    .toBeGreaterThan(0);
  const finding = page.locator("#finding-embeddings-problem_solving");
  await openAssessment(finding);
  await finding.getByRole("button", { name: "Challenge this" }).click();
  await expect(compact.locator("[aria-current=step]")).toHaveAttribute(
    "aria-label",
    /Step 3/,
  );
  await expect(
    page.locator(".current-concept > .concept-heading h3"),
  ).toContainText("Embeddings");
  const focused = await page
    .getByLabel("Reason for disagreement")
    .boundingBox();
  expect(focused!.y).toBeGreaterThanOrEqual(
    (await compact.boundingBox())!.height,
  );
  await checkAccessibility(page);
  await page.screenshot({ path: "test-results/ui-sticky-desktop.png" });
  await page.getByRole("button", { name: "Cancel review" }).click();
  await expect(
    finding.getByRole("button", { name: "Challenge this" }),
  ).toBeFocused();
  await expect(compact.locator("[aria-current=step]")).toHaveAttribute(
    "aria-label",
    /Step 2/,
  );
  await page.getByRole("link", { name: "Skip to current activity" }).focus();
  await page.keyboard.press("Enter");
  const activity = await page.locator("#current-activity").boundingBox();
  expect(activity!.y).toBeGreaterThanOrEqual(
    (await compact.boundingBox())!.height,
  );
  await page.setViewportSize({ width: 320, height: 800 });
  await expect(sidebar).toHaveCSS("position", "static");
  await expect(compact).toBeVisible();
  await checkAccessibility(page);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await expect(compact.locator("[aria-current=step]")).toHaveAttribute(
    "aria-label",
    /Step 2/,
  );
  await page.screenshot({ path: "test-results/ui-compact-mobile.png" });
  await page.evaluate(() => scrollTo(0, 0));
  await expect(compact).toHaveCount(0);
  await page.screenshot({path: "test-results/ui-diffusion-progress-mobile.png", fullPage: true});
});
