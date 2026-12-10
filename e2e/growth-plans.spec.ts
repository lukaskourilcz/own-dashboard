import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { gotoPreview, watchConsole } from "./helpers";
type AxePage = ConstructorParameters<typeof AxeBuilder>[0]["page"];

/** The growth plans (owner request, 10 December 2026) on /dev-preview, which always shows the plan's first day once the plan is over. */
for (const lang of ["en", "cs"] as const) {
  test(`Home lists today's plan tasks and the section ticks them (${lang})`, async ({ page }) => {
    const errors = watchConsole(page);
    await gotoPreview(page, { lang, theme: lang === "cs" ? "dark" : "light" });
    const card = page.getByTestId("growth-today");
    await expect(card).toBeVisible();
    const tasks = card.getByTestId("growth-task");
    expect(await tasks.count()).toBeGreaterThan(3);
    await tasks.first().getByRole("checkbox").click();
    await expect(tasks.first().getByRole("checkbox")).toBeChecked();
    await card.getByRole("button", { name: lang === "cs" ? "Všechny plány" : "All plans" }).click();

    const panel = page.getByTestId("growth-plans-panel");
    await expect(panel).toBeVisible();
    await expect(page.getByRole("heading", { level: 1, name: lang === "cs" ? "Plány růstu" : "Growth plans" }).first()).toBeVisible();
    await panel.getByRole("button", { name: /devShark/ }).click();
    await expect(panel.getByRole("button", { name: /devShark/ })).toHaveAttribute("aria-pressed", "true");
    const first = panel.getByTestId("growth-task").first();
    await first.getByRole("checkbox").click();
    await expect(first.getByRole("checkbox")).toBeChecked();
    await expect(panel.getByRole("button", { name: /devShark/ })).toContainText("1/");
    const scan = await new AxeBuilder({ page: page as unknown as AxePage }).include('[data-testid="growth-plans-panel"]').withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
    expect(scan.violations.map((violation) => violation.id)).toEqual([]);
    expect(errors).toEqual([]);
  });
}
