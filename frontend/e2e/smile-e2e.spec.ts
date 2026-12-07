import { expect, test, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";

const SHOTS = path.resolve(process.cwd(), "e2e/screenshots");
fs.mkdirSync(SHOTS, { recursive: true });

function trackErrors(page: Page) {
  const errors: string[] = [];
  const onPageError = (err: Error) => errors.push(`pageerror: ${err.message}`);
  const onConsole = (msg: { type: () => string; text: () => string }) => {
    if (msg.type() === "error") {
      const txt = msg.text();
      // Deliberate API failure simulation tests expect HTTP 500 console noise; everything else is unexpected.
      if (!txt.includes("status of 500") && !txt.includes("Failed to load resource")) {
        errors.push(`console.error: ${txt}`);
      }
    }
  };
  page.on("pageerror", onPageError);
  page.on("console", onConsole);
  return {
    assertNone: () => expect(errors, `Unexpected runtime errors: ${errors.join(" | ")}`).toEqual([]),
  };
}

async function dismissNamePromptIfNeeded(page: Page) {
  await page.request.put("/api/profile", { data: { name: "Visitor" } });
}

async function assertNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(2);
}

test.describe("Smile Full E2E Suite (18 Core Flows)", () => {
  test("01. Landing page loads cleanly with 3D/hero, greeting & zero overflow", async ({ page }, testInfo) => {
    const errs = trackErrors(page);
    await page.goto("/");
    // Compulsory first-visit name prompt (no Skip button)
    const nameDialog = page.getByRole("dialog");
    await expect(nameDialog).toBeVisible({ timeout: 12_000 });
    await expect(nameDialog.getByRole("button", { name: "Skip" })).toHaveCount(0);
    await nameDialog.locator("#name-input").fill("Riya");
    await nameDialog.getByRole("button", { name: "Continue" }).click();
    await expect(nameDialog).toBeHidden();

    await expect(page).toHaveTitle(/Smile/);
    await expect(page.locator("#main")).toBeVisible();
    await expect(page.getByText("Chat with Boss")).toBeVisible();
    await expect(page.locator(".stage").first()).toBeVisible();
    await page.waitForTimeout(400);
    await assertNoHorizontalOverflow(page);
    await page.screenshot({ path: path.join(SHOTS, `${testInfo.project.name}-01-landing.png`), fullPage: false, animations: "disabled" });
    errs.assertNone();
  });

  test("02. Navigation between every major page preserves shell smoothly", async ({ page }, testInfo) => {
    const errs = trackErrors(page);
    await dismissNamePromptIfNeeded(page);
    await page.goto("/");

    const routes: [string, RegExp][] = [
      ["/play", /Ten little games/i],
      ["/mave/chat", /Session-only|Saved with consent|Send message/i],
      ["/surprises", /Go on, poke around/i],
      ["/thoughts", /Little Thoughts/i],
      ["/music", /Songs across Telugu|Music Corner/i],
      ["/world", /Pick a cozy corner/i],
      ["/settings", /Your choices, in one place/i],
      ["/about", /Who is Boss/i],
    ];

    for (const [to, headingRe] of routes) {
      await page.evaluate((href) => {
        const a = document.querySelector(`nav a[href="${href}"], .bottom-nav a[href="${href}"], a[href="${href}"]`) as HTMLAnchorElement | null;
        if (a) a.click();
        else {
          window.history.pushState(null, "", href);
          window.dispatchEvent(new PopStateEvent("popstate"));
        }
      }, to);
      await expect(page.locator("#main")).toContainText(headingRe, { timeout: 12_000 });
      await assertNoHorizontalOverflow(page);
    }
    await page.screenshot({ path: path.join(SHOTS, `${testInfo.project.name}-02-world-page.png`), fullPage: false });
    errs.assertNone();
  });

  test("03. Environment switching updates scene, backdrop & session persistence", async ({ page }, testInfo) => {
    const errs = trackErrors(page);
    await dismissNamePromptIfNeeded(page);
    await page.goto("/world");
    await expect(page.getByRole("button", { name: "Corner Cafe" })).toBeVisible();
    await page.getByRole("button", { name: "Corner Cafe" }).click();
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem("smile.env"))).toBe("cafe");
    await expect(page.locator(".world-showcase")).toHaveClass(/world-theme-cafe/);

    await page.getByRole("button", { name: "Rainy Garden" }).click();
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem("smile.env"))).toBe("rainy");
    await expect(page.locator(".world-showcase")).toHaveClass(/world-theme-rainy/);
    await page.screenshot({ path: path.join(SHOTS, `${testInfo.project.name}-03-env-rainy.png`), fullPage: false });
    errs.assertNone();
  });

  test("04. Mood switching updates active mood & character state", async ({ page }, testInfo) => {
    const errs = trackErrors(page);
    await dismissNamePromptIfNeeded(page);
    await page.goto("/");

    const customizeBtn = page.getByRole("button", { name: "Customize" });
    if (await customizeBtn.isVisible().catch(() => false)) {
      await customizeBtn.click();
      await expect(page.getByRole("dialog", { name: "Customize Boss" })).toBeVisible();
    }

    const caringBtn = page.getByRole("button", { name: "Caring", exact: true }).first();
    await caringBtn.click();
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem("smile.mood"))).toBe("calm");

    const mischiefBtn = page.getByRole("button", { name: "Mischief", exact: true }).first();
    await mischiefBtn.click();
    await expect.poll(() => page.evaluate(() => sessionStorage.getItem("smile.mood"))).toBe("playful");
    await page.screenshot({ path: path.join(SHOTS, `${testInfo.project.name}-04-mood.png`), fullPage: false });
    errs.assertNone();
  });

  test("05 & 06. Outfit selection and Accessory selection work on Studio & Wardrobe", async ({ page }, testInfo) => {
    const errs = trackErrors(page);
    await dismissNamePromptIfNeeded(page);
    await page.goto("/mave/wardrobe");
    await expect(page.getByText("Wardrobe Categories (14)")).toBeVisible();

    const crispSwatch = page.locator(".swatch", { hasText: "Smart Casual" }).first();
    await expect(crispSwatch).toBeEnabled({ timeout: 20_000 });
    await crispSwatch.click();
    await expect(crispSwatch).toHaveAttribute("aria-pressed", "true");

    // Browse 112 Style Combos collection & apply an outfit style
    await expect(page.getByText("All 14 Wardrobe Categories · 112 Style Combos")).toBeVisible();
    await expect(page.locator(".lib-card").first()).toBeVisible();

    // Toggle an accessory pill cleanly
    const accBtn = page.locator(".toggles .toggle-pill:not([disabled])").first();
    await expect(accBtn).toBeEnabled({ timeout: 10_000 });
    await accBtn.click();
    await page.screenshot({ path: path.join(SHOTS, `${testInfo.project.name}-05-wardrobe.png`), fullPage: false });
    errs.assertNone();
  });

  test("07. Dance action & playback speed work with expanded Dance Routines (112)", async ({ page }, testInfo) => {
    const errs = trackErrors(page);
    await dismissNamePromptIfNeeded(page);
    await page.goto("/mave/animations");

    await expect(page.getByRole("group", { name: "Playback speed" })).toBeVisible();
    await page.getByRole("button", { name: "1.25x" }).click();
    await expect(page.getByRole("button", { name: "1.25x" })).toHaveClass(/on/);

    // Trigger Dance Routines (112) collection card action
    await expect(page.getByText("Curated Dance Routines (112)")).toBeVisible();
    await expect(page.locator(".lib-card").first()).toBeVisible();
    await page.getByRole("button", { name: "Dance Now" }).first().click();

    // Also test a direct dance clip button
    const danceChip = page.locator(".clip-group .chip", { hasText: /groove|dance/i }).first();
    if (await danceChip.count()) {
      await danceChip.click();
    }
    await page.screenshot({ path: path.join(SHOTS, `${testInfo.project.name}-07-dance.png`), fullPage: false });
    errs.assertNone();
  });

  test("08. Singing action works in Music Corner & Singing Performances (110)", async ({ page }, testInfo) => {
    const errs = trackErrors(page);
    await dismissNamePromptIfNeeded(page);
    await page.goto("/music");

    await expect(page.getByText("Telugu-Inspired Melodies (Local)")).toBeVisible();
    await page.locator(".music-track-btn").first().click();
    await expect(page.locator(".music-np-head")).toContainText(/Playing|Paused/);

    await expect(page.getByText("Singing Performances & Jingles (110)")).toBeVisible();
    await page.getByRole("button", { name: "Sing Now" }).first().click();
    await page.screenshot({ path: path.join(SHOTS, `${testInfo.project.name}-08-music-sing.png`), fullPage: false });
    errs.assertNone();
  });

  test("09. Game navigation opens interactive game drawer and browses vault", async ({ page }, testInfo) => {
    const errs = trackErrors(page);
    await dismissNamePromptIfNeeded(page);
    await page.goto("/play");

    await page.locator(".tile-link", { hasText: "Mystery Envelope" }).click();
    await expect(page.getByRole("dialog", { name: "Mystery Envelope" })).toBeVisible();
    await page.screenshot({ path: path.join(SHOTS, `${testInfo.project.name}-09-game-drawer.png`), fullPage: false });
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: "Mystery Envelope" })).toBeHidden();

    await expect(page.getByText("Browse Full Game Collections")).toBeVisible();
    await page.getByRole("tab", { name: /Quizzes/i }).click();
    await expect(page.locator(".lib-card").first()).toBeVisible();
    errs.assertNone();
  });

  test("10 & 11. Chat message submission, AI response rendering & Read-Aloud control", async ({ page }, testInfo) => {
    const errs = trackErrors(page);
    await dismissNamePromptIfNeeded(page);
    await page.goto("/mave/chat");

    await expect(page.locator(".chat-privacy-bar")).toContainText(/Session-only|Saved with consent/);
    const input = page.locator("#chat-input");
    await input.fill("Tell me a tiny cheerful line today!");
    await page.getByRole("button", { name: "Send message" }).click();

    await expect(page.locator(".msg.user").last()).toContainText("Tell me a tiny cheerful line today!");
    const assistant = page.locator(".msg.assistant").last();
    await expect(assistant).not.toBeEmpty();
    await expect(assistant.locator('button[aria-label="Read reply aloud"], button[aria-label="Stop reading aloud"]')).toBeVisible({ timeout: 12_000 });
    await page.screenshot({ path: path.join(SHOTS, `${testInfo.project.name}-10-chat-reply.png`), fullPage: false });
    errs.assertNone();
  });

  test("12. Chat error and retry behavior recovers cleanly on retry", async ({ page }, testInfo) => {
    const errs = trackErrors(page);
    await dismissNamePromptIfNeeded(page);
    await page.goto("/mave/chat");

    let failNext = true;
    await page.route("**/api/chat", async (route) => {
      if (failNext) {
        failNext = false;
        await route.fulfill({
          status: 500,
          contentType: "application/json",
          body: JSON.stringify({ detail: "Simulated temporary chat outage" }),
        });
      } else {
        await route.continue();
      }
    });

    await page.locator("#chat-input").fill("Testing error recovery!");
    await page.getByRole("button", { name: "Send message" }).click();

    const errorBubble = page.locator(".msg-error-card");
    await expect(errorBubble).toBeVisible();
    await expect(errorBubble).toContainText(/Simulated temporary chat outage/i);
    await page.screenshot({ path: path.join(SHOTS, `${testInfo.project.name}-12-chat-error.png`), fullPage: false });

    await errorBubble.getByRole("button", { name: "Retry" }).click();
    await expect(page.locator(".msg.assistant:not(.error)").last().locator('button[aria-label="Read reply aloud"]')).toBeVisible({ timeout: 12_000 });
    errs.assertNone();
  });

  test("13 & 14. Mobile navigation & mobile chat composer usability", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name !== "mobile", "Mobile-specific layout & bottom-nav assertions");
    const errs = trackErrors(page);
    await dismissNamePromptIfNeeded(page);
    await page.goto("/");

    const bnav = page.locator(".bottom-nav");
    await expect(bnav).toBeVisible();
    await bnav.getByRole("button", { name: "More" }).click();
    await expect(page.getByRole("dialog", { name: "Explore Smile" })).toBeVisible();
    await page.getByRole("link", { name: "Music Corner" }).click();
    await expect(page.locator("#main")).toContainText(/Songs across Telugu|Music Corner/i);
    await assertNoHorizontalOverflow(page);

    // Switch to Boss tab -> Chat and verify composer + no overlap
    await bnav.getByRole("link", { name: "Boss" }).click();
    const input = page.locator("#chat-input");
    await expect(input).toBeVisible();
    await input.fill("Hello from mobile!");
    await page.getByRole("button", { name: "Send message" }).click();
    await expect(page.locator(".msg.user").last()).toContainText("Hello from mobile!");
    await assertNoHorizontalOverflow(page);
    await page.screenshot({ path: path.join(SHOTS, "mobile-14-chat.png"), fullPage: false });
    errs.assertNone();
  });

  test("15. Consent flow & optional visitor profile name work end-to-end", async ({ page }, testInfo) => {
    const errs = trackErrors(page);
    await dismissNamePromptIfNeeded(page);
    await page.goto("/settings");

    await page.locator("#name-edit").fill("Ananya");
    await page.locator("#name button[type='submit']").click();
    await expect(page.locator("#name")).toContainText("Boss will call you Ananya.");

    // Enable history & memory consent toggles cleanly (async controlled inputs update on API response)
    const saveToggle = page.locator("#chat input[type='checkbox']").first();
    await saveToggle.click();
    await expect(saveToggle).toBeChecked();
    await expect(page.locator("#chat")).toContainText("New chats will be saved for you.");

    const memToggle = page.locator("#memory input[type='checkbox']").first();
    await memToggle.click();
    await expect(memToggle).toBeChecked();
    await page.screenshot({ path: path.join(SHOTS, `${testInfo.project.name}-15-consent.png`), fullPage: false });

    // Cleanly reset test profile name
    await page.locator("#name").getByRole("button", { name: "Remove" }).click();
    errs.assertNone();
  });

  test("16 & 17. Owner login & /me Owner Dashboard WhatsApp/IG Inbox verification", async ({ page }, testInfo) => {
    const errs = trackErrors(page);
    await page.goto("/me/");

    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
    // Test wrong password first
    await page.locator('input[type="password"]').fill("wrong-password-123");
    await page.getByRole("button", { name: /Sign in/i }).click();
    await expect(page.locator('[role="alert"]')).toBeVisible();

    // Sign in with real owner password configured for E2E server
    await page.locator('input[type="password"]').fill("smile-e2e-owner-pw");
    const signInBtn = page.getByRole("button", { name: /Sign in/i });
    await expect(signInBtn).toBeEnabled();
    await signInBtn.click();
    await expect(page.locator("#page-title")).toContainText(/Overview/i, { timeout: 15_000 });
    await page.screenshot({ path: path.join(SHOTS, `${testInfo.project.name}-17-me-overview.png`), fullPage: false });

    // Open WhatsApp/IG-style Messages inbox
    await page.locator('a[href="#/conversations"]').click();
    await expect(page.locator(".inbox-shell")).toBeVisible();
    await page.screenshot({ path: path.join(SHOTS, `${testInfo.project.name}-17-me-inbox.png`), fullPage: false });

    // Check RAG Knowledge & System pages cleanly
    await page.locator('a[href="#/knowledge"]').click();
    await expect(page.locator("#page-title")).toContainText(/Knowledge Base/i);
    await assertNoHorizontalOverflow(page);
    errs.assertNone();
  });

  test("18. API failure handling degrades gracefully with retry controls", async ({ page }, testInfo) => {
    const errs = trackErrors(page);
    await dismissNamePromptIfNeeded(page);

    let failLibrary = true;
    await page.route("**/api/library/dance_routines*", async (route) => {
      if (failLibrary) {
        failLibrary = false;
        await route.fulfill({
          status: 500,
          contentType: "application/json",
          body: JSON.stringify({ detail: "Temporary archive error" }),
        });
      } else {
        await route.continue();
      }
    });

    await page.goto("/mave/animations");
    const retryBtn = page.locator(".lib-empty").getByRole("button", { name: "Try again" });
    await expect(retryBtn).toBeVisible();
    await page.screenshot({ path: path.join(SHOTS, `${testInfo.project.name}-18-api-failure.png`), fullPage: false });

    await retryBtn.click();
    await expect(page.locator(".lib-card").first()).toBeVisible();
    errs.assertNone();
  });
});
