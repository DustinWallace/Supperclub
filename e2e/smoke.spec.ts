import { expect, test } from "@playwright/test";

test("signs in and plans a meal", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Need an account? Create one" }).click();
  await page.getByLabel("Email").fill(`cook-${Date.now()}@example.com`);
  await page.getByLabel("Password").fill("supperclub");
  await page.getByRole("button", { name: "Create account" }).click();

  await expect(page.getByRole("heading", { name: "Your meal plan" })).toBeVisible();
  await page.getByRole("button", { name: /Add Monday.*breakfast/i }).click();
  await expect(page.getByRole("heading", { name: "Add to meal plan" })).toBeVisible();
  await page.getByLabel("Recipe").selectOption({ label: "Mocha Overnight Oats" });
  await page.getByRole("button", { name: "Save meal" }).click();

  const planned = page.getByRole("button", { name: /Monday.*Mocha Overnight Oats/ });
  await expect(planned).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Your meal plan" })).toBeVisible();
  await expect(planned).toBeVisible();
});
