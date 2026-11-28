/**
 * End-to-end smoke suite. Needs: a running app (E2E_BASE_URL, default http://localhost:3100) on a freshly
 * migrated + seeded database (npm run db:reset). Exits non-zero on the first failed check.
 *   npm run build && npm start -- -p 3100 &   then   npm run e2e
 */
import { chromium } from "playwright";
import { writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const B = process.env.E2E_BASE_URL || "http://localhost:3100";
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
const errors = [];
let passed = 0;
const ok = (cond, msg) => { if (!cond) throw new Error(`FAILED: ${msg}`); passed++; console.log("  ✓", msg); };

async function page(vw = { width: 1360, height: 900 }) {
  const ctx = await browser.newContext({ viewport: vw });
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => m.type() === "error" && !/Failed to load resource|chrome-error/.test(m.text()) && errors.push(m.text()));
  return p;
}
async function login(p, email, pw = "password123") {
  await p.goto(B + "/login");
  await p.fill("input[name=email]", email); await p.fill("input[name=password]", pw);
  await p.click("button.btn-primary"); await p.waitForTimeout(1500);
}

try {
  console.log("Auth");
  const bad = await page(); await bad.goto(B + "/login");
  await bad.fill("input[name=email]", "manager@crm.test"); await bad.fill("input[name=password]", "nope"); await bad.click("button.btn-primary");
  await bad.waitForSelector(".form-error");
  ok(await bad.inputValue("input[name=email]") === "manager@crm.test", "wrong password shows an error and keeps the email");
  const anon = await page(); await anon.goto(B + "/sales/leads");
  ok(anon.url().endsWith("/login"), "signed-out users are sent to login");
  ok((await anon.request.get(B + "/api/health")).ok(), "health endpoint is public and healthy");

  console.log("Import (manager)");
  const mgr = await page(); await login(mgr, "manager@crm.test");
  const dir = mkdtempSync(path.join(tmpdir(), "e2e-"));
  const csv = path.join(dir, "e2e-leads.csv");
  const tag = Date.now().toString().slice(-6);
  writeFileSync(csv, `Full Name,Mobile,Email,City,Budget\nE2E One ${tag},98100${tag},one${tag}@e2e.test,Pune,"₹50,000"\nE2E Two ${tag},98200${tag},,Delhi,\nBroken,12,nope,,\n`);
  await mgr.goto(B + "/sales/import"); await mgr.setInputFiles("input[type=file]", csv);
  await mgr.waitForSelector("text=Match columns");
  ok((await mgr.locator("tbody tr select").first().inputValue()) === "name", "columns are auto-matched");
  await mgr.click("text=Continue"); await mgr.click("text=Review import"); await mgr.waitForSelector("text=Will be added");
  const review = await mgr.locator(".grid-kpi").innerText();
  ok(/Will be added\s*2/.test(review) && /Invalid rows\s*1/.test(review), "review shows 2 valid rows and 1 invalid");
  await mgr.click('button:has-text("Import 2 lead")'); await mgr.waitForSelector("text=Imported 2");
  ok(true, "import completes");
  await mgr.goto(B + `/sales/leads?q=E2E One ${tag}`);
  ok((await mgr.locator("tbody tr").count()) === 1, "imported lead is searchable");

  console.log("Sales process (qualified → meeting → onboarding → paid)");
  await mgr.goto(B + `/sales/leads?q=E2E One ${tag}`); await mgr.click("tbody tr a.row-link"); await mgr.waitForSelector(".next-step");
  const leadUrl = mgr.url();
  const stageNow = async () => (await mgr.locator(".kv .badge").first().innerText()).trim();
  await mgr.click(".step:has-text('Qualified')"); await mgr.waitForTimeout(1200); await mgr.reload();
  ok((await stageNow()) === "Qualified", "lead can be moved to Qualified");
  await mgr.click("role=tab[name='Meeting / onboarding']");
  await mgr.locator("form button.btn-primary").filter({ hasText: "Schedule" }).click(); await mgr.waitForTimeout(1500); await mgr.reload();
  ok((await stageNow()) === "Meeting", "booking a meeting moves the lead to Meeting");
  await mgr.goto(B + "/sales/meetings"); ok((await mgr.locator(`text=E2E One ${tag}`).count()) > 0, "the meeting shows on the Meetings agenda");
  await mgr.goto(leadUrl); await mgr.click("role=tab[name='Meeting / onboarding']"); await mgr.click("button:has-text('Log how it went')");
  await mgr.selectOption("select[name=outcome]", "HELD_PROCEED"); await mgr.waitForSelector("input[name=nextAt]");
  await mgr.locator("form button.btn-primary").filter({ hasText: "Save" }).click(); await mgr.waitForTimeout(1500); await mgr.reload();
  ok((await stageNow()) === "Onboarding", "a meeting that goes well moves the lead to Onboarding");
  await mgr.click("role=tab[name='Meeting / onboarding']"); await mgr.click("button:has-text('Log how it went')");
  await mgr.selectOption("select[name=outcome]", "DONE"); await mgr.locator("form button.btn-primary").filter({ hasText: "Save" }).click(); await mgr.waitForTimeout(1500); await mgr.reload();
  ok((await stageNow()) === "Payment", "finishing onboarding moves the lead to Payment");
  await mgr.click(".step:has-text('Paid')"); await mgr.waitForSelector("dialog[open] input[name=pay_amount]");
  await mgr.fill("dialog input[name=pay_amount]", "0"); await mgr.click("dialog button.btn-primary"); await mgr.waitForTimeout(500);
  ok((await mgr.locator("dialog[open]").count()) === 1, "Paid can't be set without a real payment amount");
  await mgr.fill("dialog input[name=pay_amount]", "50000"); await mgr.fill("dialog input[name=pay_reference]", `UTR${tag}`); await mgr.click("dialog button.btn-primary"); await mgr.waitForTimeout(1800); await mgr.reload();
  ok((await stageNow()) === "Paid", "recording a payment marks the lead Paid");
  await mgr.goto(B + "/sales/payments"); ok((await mgr.locator(`text=E2E One ${tag}`).count()) > 0, "the payment appears on the Payments page");
  await mgr.goto(B + "/sales/reports"); await mgr.waitForSelector("text=Conversion funnel"); ok((await mgr.locator(".funnel-row").count()) === 7, "the conversion funnel shows all seven steps");

  console.log("Calling (rep)");
  const rep = await page(); await login(rep, "sam@crm.test");
  await rep.goto(B + "/sales/call"); await rep.waitForSelector(".desk, .empty");
  ok(await rep.locator(".desk-item").count() > 0, "rep has a call queue");
  const first = await rep.locator(".desk-focus h2").textContent();
  await rep.keyboard.press("5"); await rep.waitForSelector(".desk-form"); await rep.keyboard.press("Control+Enter"); await rep.waitForTimeout(1500);
  ok((await rep.locator(".desk-focus h2").textContent()) !== first, "logging a call with the keyboard advances to the next lead");
  await rep.goto(B + "/sales/leads");
  ok((await rep.locator("thead input[type=checkbox]").count()) === 0, "reps get no bulk actions");
  await rep.goto(B + "/sales/import"); ok(rep.url().endsWith("/sales"), "reps can't open the import page");
  ok((await rep.request.get(B + "/sales/export?format=csv")).status() === 403, "reps can't export");

  console.log("Bulk + messaging (manager)");
  await mgr.goto(B + "/sales/leads?view=unassigned");
  const rows = await mgr.locator("tbody tr").count();
  if (rows > 0) {
    await mgr.check("thead input[type=checkbox]");
    await mgr.selectOption('select[aria-label="Assign to"]', { label: "Jordan Lee" }); await mgr.waitForSelector(".form-ok");
    ok(true, "bulk assign works");
  }
  await mgr.goto(B + `/sales/leads?q=E2E One ${tag}`); await mgr.click("tbody tr a.row-link"); await mgr.waitForTimeout(800);
  await mgr.click('button:has-text("Email")'); await mgr.selectOption("dialog select", { label: "Introduction" });
  ok((await mgr.inputValue("dialog textarea")).includes("E2E"), "templates merge the lead's name");
  await mgr.keyboard.press("Escape");

  console.log("Admin");
  const admin = await page(); await login(admin, "admin@crm.test");
  await admin.goto(B + "/sales/audit"); ok(await admin.locator("tbody tr").count() > 0, "audit log records activity");
  await admin.goto(B + "/sales/reports"); await admin.waitForSelector("text=Rep performance"); ok(true, "reports render");
  await admin.goto(B + "/sales/settings"); ok((await admin.textContent("h1")) === "Settings", "admin can open settings");
  await mgr.goto(B + "/sales/settings"); ok(mgr.url().endsWith("/sales"), "managers can't open admin settings");

  console.log("Mobile");
  const mob = await page({ width: 390, height: 844 }); await login(mob, "sam@crm.test");
  ok(!(await mob.evaluate(() => document.documentElement.scrollWidth > innerWidth)), "no horizontal scroll on a phone");

  ok(errors.length === 0, `no browser console errors${errors.length ? " — " + errors.slice(0, 3).join(" | ") : ""}`);
  console.log(`\nAll ${passed} checks passed.`);
} catch (e) {
  console.error("\n" + e.message);
  if (errors.length) console.error("Console errors:", errors.slice(0, 5));
  process.exitCode = 1;
} finally {
  await browser.close();
}
