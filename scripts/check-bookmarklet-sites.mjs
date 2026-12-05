// Opens real recipe pages in a browser, runs the Save to Supperclub bookmarklet,
// and checks the import preview. Start the app first: npm run dev
//   node scripts/check-bookmarklet-sites.mjs
import { chromium } from "@playwright/test";

const appOrigin = "http://127.0.0.1:5173";
const sites = [
  ["AllRecipes", "https://www.allrecipes.com/recipe/23600/worlds-best-lasagna/"],
  ["Budget Bytes", "https://www.budgetbytes.com/easy-spaghetti/"],
  ["Serious Eats", "https://www.seriouseats.com/the-best-chili-recipe"],
  ["Food Network", "https://www.foodnetwork.com/recipes/food-network-kitchen/classic-meatloaf-5484735"],
  ["Simply Recipes", "https://www.simplyrecipes.com/recipes/banana_bread/"],
  ["Sally's Baking Addiction", "https://sallysbakingaddiction.com/chocolate-chip-cookies/"],
];

const botMarkers = [
  "just a moment",
  "verify you are human",
  "verify you are a human",
  "captcha",
  "access denied",
  "pardon our interruption",
  "unusual traffic",
  "attention required",
  "are you a robot",
  "security check",
  "cloudflare",
];

function botReason(title, text, status) {
  if ([401, 403, 429, 503].includes(status)) return `HTTP ${status}`;
  const blob = `${title}\n${text}`.slice(0, 4000).toLowerCase();
  return botMarkers.find((mark) => blob.includes(mark)) ?? "";
}

async function signUp(page) {
  await page.getByRole("button", { name: "Need an account? Create one" }).click();
  await page.getByLabel("Email").fill(`cook-${Date.now()}-${Math.random().toString(16).slice(2)}@example.com`);
  await page.getByLabel("Password").fill("supperclub");
  await page.getByRole("button", { name: "Create account" }).click();
}

async function previewDetail(popup, host) {
  const dialog = popup.getByRole("heading", { name: "Check this recipe" });
  const create = popup.getByRole("button", { name: "Need an account? Create one" });
  await Promise.race([dialog.waitFor({ timeout: 25_000 }), create.waitFor({ timeout: 25_000 })]);
  if (await create.isVisible().catch(() => false)) await signUp(popup);
  await dialog.waitFor({ timeout: 20_000 });
  const name = await popup.getByLabel("Name").inputValue();
  const steps = (await popup.getByLabel("Steps, one per line").inputValue()).split("\n").filter((line) => line.trim());
  const fields = popup.getByRole("textbox", { name: /^Ingredient \d+$/ });
  const count = await fields.count();
  let ingredients = 0;
  for (let index = 0; index < count; index += 1) {
    if ((await fields.nth(index).inputValue()).trim()) ingredients += 1;
  }
  const source = await popup.getByRole("link", { name: "Source" }).getAttribute("href");
  const photo = await popup.locator("dialog img").getAttribute("src");
  const placeholder = photo?.includes("imported-placeholder") ? "placeholder" : photo || "no photo";
  const sourceOk = source?.includes(host) ? host : source || "no source";
  const summary = `${name || "no title"} · ${ingredients} ingredients · ${steps.length} steps · ${sourceOk} · ${placeholder}`;
  return { ok: Boolean(name) && ingredients > 0 && steps.length > 0, summary };
}

// HeadlessChrome in the user agent gets an empty page from some of these sites.
// This is still headless Playwright. It does not get past a Cloudflare check.
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  userAgent:
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  viewport: { width: 1366, height: 900 },
  locale: "en-US",
});
const setup = await context.newPage();
await setup.goto(`${appOrigin}/#bookmark`);
await signUp(setup);
await setup.getByRole("heading", { name: "Get the button" }).waitFor();
const href = await setup.getByRole("link", { name: "Save to Supperclub" }).getAttribute("href");
await setup.close();
if (!href?.startsWith("javascript:")) throw new Error("The setup page did not offer a bookmarklet.");
const run = new Function(href.slice("javascript:".length));

const results = [];
for (const [name, url] of sites) {
  const page = await context.newPage();
  const host = new URL(url).hostname.replace(/^www\./, "");
  try {
    const response = await page.goto(url, { timeout: 45_000, waitUntil: "domcontentloaded" });
    await page.waitForLoadState("load", { timeout: 20_000 }).catch(() => undefined);
    await page.waitForTimeout(2_000);
    const title = await page.title();
    const text = await page.locator("body").innerText({ timeout: 5_000 }).catch(() => "");
    const blocked = botReason(title, text, response?.status() ?? 0);
    let alerted = "";
    page.on("dialog", async (dialog) => {
      alerted = dialog.message();
      await dialog.accept();
    });
    const popupPromise = page.waitForEvent("popup", { timeout: 10_000 }).catch(() => null);
    await page.evaluate(run);
    const popup = await popupPromise;
    if (!popup) {
      const reason = blocked || (alerted ? `alert: ${alerted}` : "the button did not open Supperclub");
      results.push({ name, ok: false, detail: `${reason} · page title: ${title || "(empty)"}` });
      continue;
    }
    const preview = await previewDetail(popup, host);
    results.push({
      name,
      ok: preview.ok,
      detail: blocked && !preview.ok ? `${blocked} · ${preview.summary}` : preview.summary,
    });
    await popup.close();
  } catch (error) {
    const message = error instanceof Error ? error.message.split("\n")[0] : "Could not open the page.";
    results.push({ name, ok: false, detail: message });
  } finally {
    await page.close();
  }
  const last = results.at(-1);
  console.log(`${last.ok ? "OK " : "MISS"} ${name}: ${last.detail}`);
}

await browser.close();
console.log("\n| Site | Preview | What the browser showed |");
console.log("| --- | --- | --- |");
for (const result of results) {
  console.log(`| ${result.name} | ${result.ok ? "Filled" : "Not filled"} | ${result.detail.replaceAll("|", "/")} |`);
}
