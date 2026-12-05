import { mkdir } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";

test.setTimeout(120_000);

async function signUp(page: Page, label: string) {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Welcome back|Create your account/ })).toBeVisible();
  if (await page.getByText("Supabase is not configured").isVisible()) {
    throw new Error("Start local Supabase (supabase start) before the household browser test.");
  }
  await page.getByRole("button", { name: "Need an account? Create one" }).click();
  const email = `${label}-${Date.now()}-${Math.random().toString(16).slice(2)}@example.com`;
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("supperclub");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Your meal plan" })).toBeVisible();
  return email;
}

async function openHousehold(page: Page) {
  await page.getByRole("link", { name: "My Data" }).click();
  await expect(page.getByRole("heading", { name: "Household" })).toBeVisible();
}

async function addBreakfast(page: Page, day: "Monday" | "Tuesday", recipe: string) {
  await page.getByRole("link", { name: "Meal Plan" }).click();
  await page.getByRole("button", { name: new RegExp(`Add ${day}.*breakfast`, "i") }).click();
  await expect(page.getByRole("heading", { name: "Add to meal plan" })).toBeVisible();
  await page.getByLabel("Recipe").selectOption({ label: recipe });
  await page.getByRole("button", { name: "Save meal" }).click();
}

test("two people share a household, then leave and get removed", async ({ browser }) => {
  await mkdir("/opt/cursor/artifacts", { recursive: true });
  const owner = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const guest = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const pageA = await owner.newPage();
  const pageB = await guest.newPage();

  const emailB = await signUp(pageB, "guest");
  await signUp(pageA, "owner");

  await openHousehold(pageA);
  await pageA.getByLabel("Household name").fill("Test House");
  await pageA.getByRole("button", { name: "Create household" }).click();
  await expect(pageA.getByText("You are in Test House.")).toBeVisible();
  await pageA.getByRole("button", { name: "Create invite link" }).click();
  const link = await pageA.getByLabel("Invite link").inputValue();
  expect(link).toContain("?invite=");
  await pageA.screenshot({ path: "/opt/cursor/artifacts/household-screen.png", fullPage: true });

  await pageA.setViewportSize({ width: 390, height: 800 });
  const overflows = await pageA.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
  expect(overflows).toBe(false);
  await pageA.setViewportSize({ width: 1280, height: 800 });

  await pageB.goto(link);
  await openHousehold(pageB);
  await expect(pageB.getByText("You are in Test House.")).toBeVisible();
  await expect(pageA.getByRole("listitem").filter({ hasText: emailB })).toBeVisible({ timeout: 15_000 });

  await addBreakfast(pageA, "Monday", "Apple Cinnamon Overnight Oats");
  await pageB.getByRole("link", { name: "Meal Plan" }).click();
  const sharedMeal = pageB.getByRole("button", { name: /Monday.*Apple Cinnamon Overnight Oats/ });
  await expect(sharedMeal).toBeVisible({ timeout: 15_000 });
  await pageA.screenshot({ path: "/opt/cursor/artifacts/household-sync-a.png", fullPage: true });
  await pageB.screenshot({ path: "/opt/cursor/artifacts/household-sync-b.png", fullPage: true });

  await openHousehold(pageB);
  await pageB.getByRole("button", { name: "Leave household" }).click();
  await expect(pageB.getByRole("button", { name: "Create household" })).toBeVisible();
  await pageB.getByRole("link", { name: "Meal Plan" }).click();
  await expect(pageB.getByRole("button", { name: /Monday.*Apple Cinnamon Overnight Oats/ })).toBeVisible();

  await pageB.goto(link);
  await openHousehold(pageB);
  await expect(pageB.getByText("You are in Test House.")).toBeVisible();
  await openHousehold(pageA);
  await expect(pageA.getByRole("button", { name: `Remove ${emailB}` })).toBeVisible({ timeout: 10_000 });
  await pageA.getByRole("button", { name: `Remove ${emailB}` }).click();
  await expect(pageB.getByRole("button", { name: "Create household" })).toBeVisible({ timeout: 10_000 });

  await pageB.getByRole("link", { name: "Meal Plan" }).click();
  await expect(pageB.getByRole("button", { name: /Monday.*Apple Cinnamon Overnight Oats/ })).toBeVisible();
  await addBreakfast(pageA, "Tuesday", "Strawberry Vanilla Overnight Oats");
  await pageB.waitForTimeout(3_000);
  await expect(pageB.getByRole("button", { name: /Tuesday.*Strawberry Vanilla Overnight Oats/ })).toHaveCount(0);

  await owner.close();
  await guest.close();
});
