import { test, expect } from "@playwright/test";

/**
 * The public link library (owner request, 10 December 2026). The test build has no service-role key, so the read
 * fails; the page must still be reachable without a session and say so, never redirect to the login page.
 */
test("the public link library is reachable logged out and reports a failed read", async ({ page }) => {
  const response = await page.goto("/odkazy");
  expect(response?.status()).toBe(200);
  await expect(page).toHaveURL(/\/odkazy$/);
  await expect(page.getByRole("heading", { level: 1, name: "Odkazy pro vývojáře" })).toBeVisible();
  await expect(page.getByTestId("public-links").getByRole("alert")).toBeVisible();
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  // The page and its link preview carry their own title, not the dashboard's name.
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", "Odkazy pro vývojáře");
  await expect(page.locator('meta[name="application-name"]')).toHaveAttribute("content", "Odkazy pro vývojáře");
});
