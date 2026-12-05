import { expect, test, type Page } from "@playwright/test";

async function signUp(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Need an account? Create one" }).click();
  await page.getByLabel("Email").fill(`cook-${Date.now()}-${Math.random().toString(16).slice(2)}@example.com`);
  await page.getByLabel("Password").fill("supperclub");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByRole("heading", { name: "Your meal plan" })).toBeVisible();
}

test("drags a meal to an empty slot and keeps it after reload", async ({ page }) => {
  await signUp(page);
  const lunch = page.getByRole("button", { name: /Monday.*lunch, Chipotle-Style Chicken Bowl/ });
  await lunch.click();
  await expect(page.getByRole("heading", { name: "Chipotle-Style Chicken Bowl" })).toBeVisible();
  await page.getByRole("button", { name: "Close" }).click();

  const breakfast = page.getByRole("button", { name: /Add Monday.*breakfast/i });
  await lunch.dragTo(breakfast);

  const moved = page.getByRole("button", { name: /Monday.*breakfast, Chipotle-Style Chicken Bowl/ });
  await expect(moved).toBeVisible();
  await expect(page.getByRole("button", { name: /Add Monday.*lunch/i })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Add to meal plan" })).toHaveCount(0);

  await page.reload();
  await expect(page.getByRole("heading", { name: "Your meal plan" })).toBeVisible();
  await expect(moved).toBeVisible();
  await expect(page.getByRole("button", { name: /Add Monday.*lunch/i })).toBeVisible();

  const dinner = page.getByRole("button", { name: /Monday.*dinner, Air-Fryer Chicken Thighs & Fries/ });
  await moved.dragTo(dinner);
  const swappedDinner = page.getByRole("button", { name: /Monday.*dinner, Chipotle-Style Chicken Bowl/ });
  const swappedBreakfast = page.getByRole("button", { name: /Monday.*breakfast, Air-Fryer Chicken Thighs & Fries/ });
  await expect(swappedDinner).toBeVisible();
  await expect(swappedBreakfast).toBeVisible();

  await page.reload();
  await expect(swappedDinner).toBeVisible();
  await expect(swappedBreakfast).toBeVisible();

  await page.getByRole("link", { name: "Grocery List" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "boneless chicken thighs" })).toContainText("2 lb");
});

test("swaps two meals from the Move to menu and keeps the swap after reload", async ({ page }) => {
  await signUp(page);
  const menu = page.getByRole("combobox", { name: "Move Air-Fryer Chicken Thighs & Fries to" });
  await menu.selectOption({ label: "Mon lunch · swap with Chipotle-Style Chicken Bowl" });

  const swappedLunch = page.getByRole("button", { name: /Monday.*lunch, Air-Fryer Chicken Thighs & Fries/ });
  const swappedDinner = page.getByRole("button", { name: /Monday.*dinner, Chipotle-Style Chicken Bowl/ });
  await expect(swappedLunch).toBeVisible();
  await expect(swappedDinner).toBeVisible();
  await expect(page.getByRole("status")).toContainText("Swapped");

  await page.reload();
  await expect(page.getByRole("heading", { name: "Your meal plan" })).toBeVisible();
  await expect(swappedLunch).toBeVisible();
  await expect(swappedDinner).toBeVisible();
});

test.describe("touch", () => {
  test.use({ hasTouch: true, viewport: { width: 1280, height: 900 } });

  test("press and drag on a touch screen moves a meal", async ({ page }) => {
    await signUp(page);
    const source = page.getByRole("button", { name: /Wednesday.*dinner, Pasta with Meat Sauce/ });
    const target = page.getByRole("button", { name: /Add Sunday.*dinner/i });
    await source.scrollIntoViewIfNeeded();
    await target.scrollIntoViewIfNeeded();
    const from = await source.boundingBox();
    const to = await target.boundingBox();
    if (!from || !to) throw new Error("Meal slots are not visible");

    const start = { x: from.x + from.width / 2, y: from.y + from.height / 2 };
    const end = { x: to.x + to.width / 2, y: to.y + to.height / 2 };
    const client = await page.context().newCDPSession(page);
    await client.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: start.x, y: start.y, id: 1 }] });
    for (let step = 1; step <= 8; step += 1) {
      await client.send("Input.dispatchTouchEvent", {
        type: "touchMove",
        touchPoints: [
          {
            x: start.x + ((end.x - start.x) * step) / 8,
            y: start.y + ((end.y - start.y) * step) / 8,
            id: 1,
          },
        ],
      });
    }
    await client.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });

    const moved = page.getByRole("button", { name: /Sunday.*dinner, Pasta with Meat Sauce/ });
    await expect(moved).toBeVisible();
    await expect(page.getByRole("button", { name: /Add Wednesday.*dinner/i })).toBeVisible();
    await page.reload();
    await expect(moved).toBeVisible();
  });
});
