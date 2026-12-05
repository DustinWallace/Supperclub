import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { BOOKMARK_ALERT, bookmarkletHref } from "../src/lib/bookmarkImport";

const recipeHtml = readFileSync(new URL("./fixtures/csp-recipe.html", import.meta.url), "utf8");
const appOrigin = "http://127.0.0.1:5173";

function bookmarkletRunner(href: string) {
  return new Function(href.slice("javascript:".length)) as () => void;
}

async function signUp(page: Page) {
  await page.getByRole("button", { name: "Need an account? Create one" }).click();
  await page.getByLabel("Email").fill(`cook-${Date.now()}-${Math.random().toString(16).slice(2)}@example.com`);
  await page.getByLabel("Password").fill("supperclub");
  await page.getByRole("button", { name: "Create account" }).click();
}

test("bookmarklet fills the import preview from a page with a strict CSP", async ({ page }, testInfo) => {
  const leaked: string[] = [];
  await page.route("https://recipes.example/soup", (route) =>
    route.fulfill({
      status: 200,
      contentType: "text/html; charset=utf-8",
      headers: {
        "content-security-policy":
          "default-src 'none'; script-src 'none'; connect-src 'none'; img-src 'none'; style-src 'none'",
      },
      body: recipeHtml,
    }),
  );
  await page.goto("https://recipes.example/soup");
  await expect(page.getByRole("heading", { name: "CSP Soup" })).toBeVisible();
  page.on("request", (request) => leaked.push(request.url()));

  const popupPromise = page.waitForEvent("popup");
  await page.evaluate(bookmarkletRunner(bookmarkletHref(appOrigin)));
  expect(leaked).toEqual([]);

  const popup = await popupPromise;
  await signUp(popup);
  await expect(popup.getByRole("heading", { name: "Check this recipe" })).toBeVisible();
  await expect(popup.getByLabel("Name")).toHaveValue("CSP Soup");
  await expect(popup.getByRole("textbox", { name: "Ingredient 1", exact: true })).toHaveValue("onions");
  await expect(popup.getByRole("textbox", { name: "Ingredient 2", exact: true })).toHaveValue("butter");
  await expect(popup.getByLabel("Steps, one per line")).toHaveValue("Cook the onions.\nStir in the butter.");
  await expect(popup.getByLabel("Servings")).toHaveValue("4");
  await expect(popup.getByLabel("Total time (minutes)")).toHaveValue("25");
  await expect(popup.locator("dialog img")).toHaveAttribute("src", /imported-placeholder\.svg/);
  await expect(popup.getByRole("link", { name: "Source" })).toHaveAttribute("href", "https://recipes.example/soup");
  expect(popup.url()).toContain("#recipes");
  expect(popup.url()).not.toContain("#save=");
  await expect(popup.locator("dialog")).not.toContainText("evil.example");

  if (testInfo.project.name === "chromium") {
    await popup.setViewportSize({ width: 900, height: 1400 });
    await popup.locator("dialog").screenshot({ path: "/opt/cursor/artifacts/bookmark-preview.png" });
  }
});

test("bookmarklet alerts instead of opening the app when a page has no recipe", async ({ page }) => {
  let alerted = "";
  page.on("dialog", async (dialog) => {
    alerted = dialog.message();
    await dialog.accept();
  });
  await page.setContent(
    `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'none'; connect-src 'none'"></head><body><h1>About</h1></body></html>`,
  );
  const popupPromise = page.waitForEvent("popup", { timeout: 1500 }).catch(() => null);
  await page.evaluate(bookmarkletRunner(bookmarkletHref(appOrigin)));
  expect(await popupPromise).toBeNull();
  expect(alerted).toBe(BOOKMARK_ALERT);
});

test("the import dialog links to the button page", async ({ page }, testInfo) => {
  await page.goto("/");
  await signUp(page);
  await page.getByRole("link", { name: "Recipes" }).click();
  await page.getByRole("button", { name: "Import from a link" }).click();
  await page.getByRole("link", { name: "Get the Save to Supperclub button" }).click();
  await expect(page.getByRole("heading", { name: "Get the button" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "iPhone Safari" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Save to Supperclub" })).toHaveAttribute("href", /^javascript:/);
  await expect(page.getByLabel("Button code")).toHaveValue(/^javascript:\(function/);
  if (testInfo.project.name === "chromium") {
    await page.screenshot({ path: "/opt/cursor/artifacts/bookmark-setup.png", fullPage: true });
  }
  await page.getByRole("button", { name: "Copy the code" }).click();
});
