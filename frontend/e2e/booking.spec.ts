import { expect, test, type Browser, type Page } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { OWNER_PASSWORD, SMTP_PORT } from "./playwright.config";

/* Book Rohith for a Day — full browser flow against the real backend and a fake SMTP server. */

const OWNER_EMAIL = "rohithreddy.ai.dev@gmail.com";
const PNG_1PX = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

type Mail = { from: string; to: string[]; data: string };
function mails(): Mail[] {
  const f = join(process.env.SMILE_E2E_DIR!, "mail.jsonl");
  return existsSync(f) ? readFileSync(f, "utf-8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : [];
}

async function ownerPage(browser: Browser): Promise<Page> {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.goto("/me/");
  await page.getByLabel("Password").fill(OWNER_PASSWORD);
  await page.getByRole("button", { name: /sign in/i }).click();
  await expect(page.getByRole("navigation").first()).toBeVisible();
  return page;
}

async function setBooking(owner: Page, opts: { enabled?: boolean; restricted?: boolean; name?: string }) {
  await owner.goto("/me/#/settings/booking");
  await expect(owner.getByRole("heading", { name: "Booking settings" })).toBeVisible();
  const boxes = owner.getByRole("checkbox");
  if (opts.enabled !== undefined) await boxes.nth(0).setChecked(opts.enabled);
  if (opts.restricted !== undefined) await boxes.nth(1).setChecked(opts.restricted);
  if (opts.name !== undefined) await owner.getByLabel(/Authorized name/).fill(opts.name);
  await owner.getByRole("button", { name: "Save booking settings" }).click();
  await expect(owner.getByText("Saved.")).toBeVisible();
}

async function openDesk(page: Page, name: string) {
  await page.goto("/book-rohith");
  await expect(page.getByRole("heading", { name: /Book Rohith \/ Boss for a Day/i })).toBeVisible();
  await page.getByLabel("Who's making this official?").fill(name);
  await page.getByRole("button", { name: "Open the booking desk" }).click();
}

async function fillForm(page: Page, subject = "Operation Biryani") {
  await page.getByLabel(/Email address/).fill("anitha@example.com");
  await page.getByLabel(/What's the mission, boss/).fill(subject);
  await page.getByLabel(/Explain your master plan/).fill("Biryani at Paradise, then ice cream. <b>Very serious</b> plan.");
  await page.getByLabel("Category").selectOption("Coffee / Food");
  await page.getByLabel("When are we stealing the day?").fill("2026-12-20");
  await page.getByLabel("Where's the operation happening?").fill("Hyderabad");
  // people take a few seconds; the spam check refuses forms submitted faster than a human could
  await page.waitForTimeout(2600);
}

test.describe.serial("Book Rohith for a Day", () => {
  let owner: Page;

  test.beforeAll(async ({ browser }) => {
    owner = await ownerPage(browser);
  });

  test("owner configures SMTP in /me, tests the connection and sends a test email", async () => {
    await owner.goto("/me/settings/email"); // the path form opens the same section
    await expect(owner.getByRole("heading", { name: "Email (SMTP)" })).toBeVisible();
    await owner.getByLabel("SMTP host").fill("127.0.0.1");
    await owner.getByLabel("Port").fill(String(SMTP_PORT));
    await owner.getByLabel("Encryption").selectOption("none");
    await owner.getByLabel("Sender email").fill("desk@smile.test");
    await owner.getByLabel("Sender display name").fill("Smile Bookings");
    await owner.getByRole("button", { name: "Save configuration" }).click();
    await expect(owner.getByText("Saved.")).toBeVisible();
    await owner.getByRole("button", { name: "Test connection" }).click();
    await expect(owner.getByText("Connected to the mail server.")).toBeVisible();
    const before = mails().length;
    await owner.getByRole("button", { name: "Send test email" }).click();
    await expect(owner.getByText(`Test email sent to ${OWNER_EMAIL}.`)).toBeVisible();
    await expect.poll(() => mails().length).toBe(before + 1);
    expect(mails().at(-1)!.to).toEqual([OWNER_EMAIL]);
    // the password field is never filled back in
    await expect(owner.getByLabel(/Password \/ app password/)).toHaveValue("");
  });

  test("restricted mode: other names see the VIP message and no form", async ({ page }) => {
    await openDesk(page, "Ravi");
    await expect(page.getByText("Oops! This booking desk has a very exclusive guest list. 😂")).toBeVisible();
    await expect(page.getByLabel(/What's the mission, boss/)).toHaveCount(0);
  });

  for (const name of ["Anitha", "anitha", "ANITHA", "   Anitha   "]) {
    test(`“${name}” is let in`, async ({ page }) => {
      await openDesk(page, name);
      await expect(page.getByText("Welcome,")).toBeVisible();
      await expect(page.getByLabel(/What's the mission, boss/)).toBeVisible();
    });
  }

  test("validation, attachments (preview, remove, wrong type) and a real submission by email", async ({ page }) => {
    await openDesk(page, "anitha");
    // required fields
    await page.getByRole("button", { name: "Send My Official Booking Request" }).click();
    await expect(page.getByText("Give your mission a name.")).toBeVisible();
    await expect(page.getByText("Tell us the master plan.")).toBeVisible();
    // attachments
    const input = page.locator("#book-files");
    await input.setInputFiles([{ name: "plan.png", mimeType: "image/png", buffer: PNG_1PX }, { name: "map.png", mimeType: "image/png", buffer: PNG_1PX }]);
    await expect(page.getByRole("list", { name: "Attached images" }).getByRole("listitem")).toHaveCount(2);
    await page.getByRole("button", { name: "Remove map.png" }).click();
    await expect(page.getByRole("list", { name: "Attached images" }).getByRole("listitem")).toHaveCount(1);
    await input.setInputFiles({ name: "notes.gif", mimeType: "image/gif", buffer: Buffer.from("GIF89a") });
    await expect(page.getByText("“notes.gif” isn't a JPG, PNG or WebP image.")).toBeVisible();
    // submit
    await fillForm(page);
    const before = mails().length;
    await page.getByRole("button", { name: "Send My Official Booking Request" }).click();
    await expect(page.getByText("APPLICATION SUBMITTED!")).toBeVisible();
    await expect(page.getByText(/not confirmed yet/)).toBeVisible();
    const ref = (await page.locator(".book-receipt code").textContent())!;
    expect(ref).toMatch(/^BK-/);
    await expect.poll(() => mails().length).toBe(before + 1); // exactly one email, no duplicates
    const m = mails().at(-1)!;
    expect(m.to).toEqual([OWNER_EMAIL]);
    expect(m.data).toContain("Subject: [Smile Booking Request] Operation Biryani");
    const qp = m.data.replace(/=\r?\n/g, "").replace(/=([0-9A-F]{2})/g, (_: string, h: string) => String.fromCharCode(parseInt(h, 16)));
    expect(qp).toContain("&lt;b&gt;Very serious&lt;/b&gt;"); // escaped in the HTML part (quoted-printable decoded)
    expect(m.data).toContain('filename="plan.png"');
  });

  test("SMTP failure keeps the form and a retry delivers it once", async ({ page }) => {
    await owner.goto("/me/#/settings/email");
    await owner.getByLabel("Port").fill("2599"); // nothing listens there
    await owner.getByRole("button", { name: "Save configuration" }).click();
    await expect(owner.getByText("Saved.")).toBeVisible();

    await openDesk(page, "Anitha");
    await fillForm(page, "Retry mission");
    const before = mails().length;
    await page.getByRole("button", { name: "Send My Official Booking Request" }).click();
    await expect(page.getByText(/couldn't deliver your request/i)).toBeVisible();
    await expect(page.getByLabel(/What's the mission, boss/)).toHaveValue("Retry mission"); // nothing lost
    expect(mails().length).toBe(before);

    await owner.getByLabel("Port").fill(String(SMTP_PORT));
    await owner.getByRole("button", { name: "Save configuration" }).click();
    await expect(owner.getByText("Saved.")).toBeVisible();
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByText("APPLICATION SUBMITTED!")).toBeVisible();
    await expect.poll(() => mails().length).toBe(before + 1);
  });

  test("owner reviews, accepts and notes a booking in /me", async () => {
    await owner.goto("/me/#/bookings");
    await expect(owner.getByRole("heading", { name: "Bookings" })).toBeVisible();
    await owner.getByRole("button", { name: /Operation Biryani/ }).click();
    await expect(owner.getByText("Biryani at Paradise")).toBeVisible();
    await expect(owner.getByRole("img", { name: "plan.png" })).toBeVisible();
    await owner.getByRole("button", { name: "Mark accepted" }).click();
    await expect(owner.getByText("Marked as accepted.")).toBeVisible();
    await owner.getByLabel("Private note (only you see this)").fill("Saturday works — bring appetite.");
    await owner.getByRole("button", { name: "Save note" }).click();
    await expect(owner.getByText("Note saved.")).toBeVisible();
  });

  test("restriction off lets anyone in; changing the name in /me changes who gets in", async ({ page, browser }) => {
    await setBooking(owner, { restricted: false });
    await openDesk(page, "Ravi");
    await expect(page.getByLabel(/What's the mission, boss/)).toBeVisible();

    await setBooking(owner, { restricted: true, name: "Meena" });
    const other = await (await browser.newContext()).newPage();
    await openDesk(other, "Anitha");
    await expect(other.getByText(/exclusive guest list/)).toBeVisible();
    await openDesk(other, "meena");
    await expect(other.getByLabel(/What's the mission, boss/)).toBeVisible();
    await setBooking(owner, { name: "Anitha" });
  });

  test("closing the desk blocks new visitors and an open form, without losing what was typed", async ({ page }) => {
    await openDesk(page, "Anitha");
    await fillForm(page, "Late mission");
    await setBooking(owner, { enabled: false });
    const before = mails().length;
    await page.getByRole("button", { name: "Send My Official Booking Request" }).click();
    await expect(page.getByText(/currently unavailable for bookings/)).toBeVisible();
    await expect(page.getByLabel(/What's the mission, boss/)).toHaveValue("Late mission");
    expect(mails().length).toBe(before);

    const fresh = await (await page.context().browser()!.newContext()).newPage();
    await fresh.goto("/book-rohith");
    await expect(fresh.getByText(/currently unavailable for bookings/)).toBeVisible();
    await expect(fresh.getByLabel("Who's making this official?")).toHaveCount(0);
    await setBooking(owner, { enabled: true });
  });

  test("direct API calls can't bypass the rules or change owner settings", async ({ request }) => {
    const before = mails().length;
    const forged = await request.post("/api/bookings", {
      data: { token: "b1.9999999999.UmF2aQ.forged-signature-xx", idempotencyKey: "a".repeat(24), name: "Ravi", email: "r@example.com",
              subject: "Sneaky", description: "Trying to bypass", attachments: [], elapsedMs: 9000 },
    });
    expect(forged.status()).toBe(403);
    expect((await request.post("/api/bookings/access", { data: { name: "Ravi" } })).status()).toBe(403);
    const hijack = await request.put("/api/me/settings/booking", {
      headers: { "X-Smile-Admin": "1" },
      data: { enabled: true, restricted: false, authorizedName: "Ravi" },
    });
    expect(hijack.status()).toBe(401);
    const status = await (await request.get("/api/bookings/status")).text();
    expect(status).not.toContain("Anitha");
    expect(status).not.toContain(OWNER_EMAIL);
    expect(mails().length).toBe(before);
  });
});
