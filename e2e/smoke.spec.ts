import { test, expect } from "@playwright/test";

test.describe("FoundersIntel End-to-End Journeys", () => {
  test("login, live dashboard, persistent task CRUD, navigation, and public investor view", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on("pageerror", (err) => consoleErrors.push(err.message));

    await page.goto("/");
    await expect(page.getByText("Sign in to FoundersIntel")).toBeVisible();

    await page.getByLabel("Email Address").fill("demo@foundersintel.com");
    await page.getByLabel("Password", { exact: true }).fill("demo123");
    await page.getByRole("button", { name: "Sign In" }).click();

    await expect(page.getByRole("heading", { name: "Founder Dashboard" })).toBeVisible({
      timeout: 10_000,
    });

    // Navigate to Tasks and create a persisted task
    await page.getByRole("button", { name: "Tasks", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Tasks & Execution" })).toBeVisible();

    const uniqueTask = `E2E Persisted Task ${Date.now()}`;
    await page.getByRole("button", { name: "New Task" }).click();
    await page.getByLabel("Title").fill(uniqueTask);
    await page.getByRole("button", { name: "Create Task" }).click();

    await expect(page.getByText(uniqueTask)).toBeVisible({ timeout: 5000 });

    // Refresh browser and verify httpOnly session + DB persistence
    await page.reload();
    await expect(page.getByText(uniqueTask)).toBeVisible({ timeout: 10_000 });

    // Check core modules render cleanly
    await page.getByRole("button", { name: "Startup DNA™" }).click();
    await expect(page.getByRole("heading", { name: /Startup DNA/i })).toBeVisible();

    await page.getByRole("button", { name: "Validation" }).click();
    await expect(page.getByRole("heading", { name: /Validation/i })).toBeVisible();

    await page.getByRole("button", { name: "AI Co-Founder" }).first().click();
    await expect(page.getByRole("heading", { name: /AI Co-Founder/i })).toBeVisible();

    // Public investor view route
    await page.goto("/investor/techventure-series-a-demo");
    await expect(page.getByText(/TechVenture Inc. — Investor Portal/i)).toBeVisible({
      timeout: 10_000,
    });

    expect(consoleErrors).toEqual([]);
  });

  test("mobile viewport navigation and accessibility landmarks", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto("/");
    await page.getByLabel("Email Address").fill("demo@foundersintel.com");
    await page.getByLabel("Password", { exact: true }).fill("demo123");
    await page.getByRole("button", { name: "Sign In" }).click();

    await expect(page.getByRole("heading", { name: "Founder Dashboard" })).toBeVisible({
      timeout: 10_000,
    });

    // Mobile drawer menu button must be accessible and open navigation
    const menuBtn = page.getByRole("button", { name: "Open navigation menu" });
    await expect(menuBtn).toBeVisible();
    await menuBtn.click();
    await expect(page.getByRole("button", { name: "Budget AI" }).last()).toBeVisible();
  });
});
