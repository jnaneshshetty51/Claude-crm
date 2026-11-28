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
  p.on("pageerror", (e) => errors.push(`${new URL(p.url()).pathname} — ${e.message.slice(0, 140)}`));
  p.on("console", (m) => m.type() === "error" && !/Failed to load resource|chrome-error/.test(m.text()) && errors.push(`${new URL(p.url()).pathname} — ${m.text().slice(0, 140)}`));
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

  console.log("Roles & dashboards");
  const ROLES = [
    ["admin@crm.test", "Active people", ["Settings", "Audit log", "Team"], ["/sales/settings"], []],
    ["manager@crm.test", "Team targets", ["Reports", "Payments", "Team", "Call queue"], ["/sales/reports", "/sales/import"], ["/sales/settings"]],
    ["leadmgr@crm.test", "Unassigned pool", ["Import", "Leads"], ["/sales/import", "/sales/leads"], ["/sales/payments", "/sales/reports", "/sales/call", "/sales/pipeline"]],
    ["sam@crm.test", "My targets", ["Call queue", "Meetings", "WhatsApp"], ["/sales/call"], ["/sales/import", "/sales/payments", "/sales/reports", "/sales/team"]],
    ["onboarding@crm.test", "Today’s schedule", ["Meetings", "Pipeline"], ["/sales/meetings"], ["/sales/call", "/sales/import", "/sales/payments"]],
    ["finance@crm.test", "Verification queue", ["Payments"], ["/sales/payments"], ["/sales/leads", "/sales/pipeline", "/sales/import", "/sales/meetings"]],
  ];
  for (const [email, marker, navHas, allowed, blocked] of ROLES) {
    const rp = await page(); await login(rp, email);
    await rp.waitForSelector("h1");
    ok((await rp.locator(`text=${marker}`).count()) > 0, `${email.split("@")[0]} lands on their own dashboard`);
    const nav = (await rp.locator("aside nav a").allInnerTexts()).join("|");
    ok(navHas.every((n) => nav.includes(n)), `${email.split("@")[0]} sees the right menu`);
    for (const r of allowed) { await rp.goto(B + r); ok(new URL(rp.url()).pathname === r, `${email.split("@")[0]} can open ${r}`); }
    for (const r of blocked) { await rp.goto(B + r); await rp.waitForTimeout(300); ok(new URL(rp.url()).pathname === "/sales", `${email.split("@")[0]} is kept out of ${r}`); }
  }

  const lm = await page(); await login(lm, "leadmgr@crm.test");
  if (await lm.locator('button:has-text("Distribute"):not([disabled])').count()) {
    await lm.click('button:has-text("Distribute")'); await lm.locator("dialog[open]").getByText("will be assigned").waitFor();
    await lm.click('dialog button:has-text("Assign leads")'); await lm.getByText("Everyone has been notified").waitFor();
    ok(true, "the lead manager can distribute the unassigned pool");
  } else ok((await lm.locator("text=everything is assigned").count()) > 0, "the lead manager sees an empty pool as all assigned");
  const finp = await page(); await login(finp, "finance@crm.test");
  if ((await finp.locator('button:has-text("Verify all")').count()) > 0) { await finp.click('button:has-text("Verify all")'); await finp.waitForTimeout(2000); }
  ok((await finp.locator("text=Everything received has been verified").count()) > 0 || (await finp.locator("text=All verified").count()) > 0, "finance can verify payments");
  const mgr2 = await page(); await login(mgr2, "manager@crm.test");
  await mgr2.selectOption('select[aria-label="View dashboard as"]', { label: "Sam Rivera · Sales Rep" }); await mgr2.waitForSelector(".viewing");
  ok((await mgr2.locator('a:has-text("Start calling")').count()) === 0, "“view as” shows another person's dashboard, read-only");
  ok((await mgr2.locator('select[aria-label="View dashboard as"] option', { hasText: "Alex" }).count()) === 0, "managers can't view the admin's dashboard");

  console.log("Access control (admin manages roles and people)");
  const adm = await page(); await login(adm, "admin@crm.test");
  const roleName = `Support Rep ${tag}`, personEmail = `kiran${tag}@crm.test`;
  await adm.goto(B + "/sales/access?tab=roles&role=new"); await adm.waitForSelector("input[name=name]");
  await adm.selectOption("select >> nth=0", { label: "Sales Rep" }); await adm.fill("input[name=name]", roleName);
  for (const k of ["callQueue", "recordPayments", "receiveLeads"]) await adm.uncheck(`input[name=cap][value=${k}]`);
  await adm.click('button:has-text("Create role")'); await adm.waitForURL(/role=R_/, { waitUntil: "commit" }); await adm.waitForTimeout(800);
  ok((await adm.locator(`a.role-item:has-text("${roleName}")`).count()) === 1, "an admin can create a custom role from a template");
  await adm.goto(B + "/sales/access?tab=users"); await adm.click('button:has-text("Add person")');
  await adm.fill("dialog input[name=name]", "Kiran Das"); await adm.fill("dialog input[name=email]", personEmail); await adm.selectOption("dialog select[name=role]", { label: roleName }); await adm.fill("dialog input[name=password]", "Rivers-Lamp-7421"); await adm.click("dialog button.btn-primary"); await adm.waitForTimeout(1500);
  ok((await adm.locator(`tr:has-text("${personEmail}")`).count()) === 1, "an admin can add a person with that role");
  const kp = await page(); await login(kp, personEmail, "Rivers-Lamp-7421");
  ok(kp.url().endsWith("/change-password"), "a new person must choose their own password");
  await kp.fill("input[name=current]", "Rivers-Lamp-7421"); await kp.fill("input[name=next]", "Lantern-river-pass-77"); await kp.fill("input[name=confirm]", "Lantern-river-pass-77"); await kp.click("button.btn-primary"); await kp.waitForTimeout(2000);
  const navOf = async (pg) => (await pg.locator("aside nav a").allInnerTexts()).join("|");
  ok(!(await navOf(kp)).includes("Call queue") && (await navOf(kp)).includes("Leads"), "the person's menu matches exactly what their role allows");
  await kp.goto(B + "/sales/call"); ok(new URL(kp.url()).pathname === "/sales", "a permission the role lacks is enforced on the server");
  await adm.goto(B + "/sales/access?tab=roles"); await adm.click(`a.role-item:has-text("${roleName}")`); await adm.waitForSelector("input[name=cap]");
  await adm.check("input[name=cap][value=callQueue]"); await adm.click('button:has-text("Save changes")'); await adm.waitForTimeout(1500);
  await kp.goto(B + "/sales"); ok((await navOf(kp)).includes("Call queue"), "granting a permission takes effect immediately, without signing in again");
  await adm.goto(B + "/sales/access?tab=roles&role=ADMIN"); ok((await adm.locator('button:has-text("Save changes")').count()) === 0 && (await adm.locator("input[name=name]").isDisabled()), "the Admin role is locked");
  await adm.goto(B + "/sales/access?tab=roles"); await adm.click(`a.role-item:has-text("${roleName}")`); adm.once("dialog", (d) => d.accept()); await adm.click('button:has-text("Delete")'); await adm.waitForTimeout(1000);
  ok((await adm.locator(".form-error").allTextContents()).join().includes("Move them"), "a role that people hold can't be deleted");
  await adm.goto(B + "/sales/access?tab=users"); const meRow = adm.locator("tr", { hasText: "admin@crm.test" }); await meRow.locator('button:has-text("Edit")').click();
  ok((await adm.locator("dialog input[disabled]").count()) > 0 && (await meRow.locator('button:has-text("Deactivate")').count()) === 0, "admins can't change their own role or deactivate themselves");
  await adm.keyboard.press("Escape");
  adm.once("dialog", (d) => d.accept()); await adm.locator("tr", { hasText: personEmail }).locator('button:has-text("Sign out")').click(); await adm.waitForTimeout(1500);
  await kp.goto(B + "/sales"); ok(new URL(kp.url()).pathname === "/login", "“sign out everywhere” ends the person's sessions");
  const rep3 = await page(); await login(rep3, "sam@crm.test"); await rep3.goto(B + "/sales/access"); ok(new URL(rep3.url()).pathname === "/sales", "only administrators can open Users & access");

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
