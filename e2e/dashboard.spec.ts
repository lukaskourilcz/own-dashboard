import { test, expect } from "@playwright/test";
import { CHANGELOG } from "../src/lib/changelog";
import { gotoPreview, watchConsole } from "./helpers";

// Section labels in English (gotoPreview forces lang=en).
const TABS = [
  "Home",
  "Work overview",
  "Projects",
  "Competition",
  "Opportunities",
  "Clients",
  "Invoices",
  "Dev jobs",
  "Cover letters",
  "CV",
  "Money overview",
  "Accounts",
  "Transactions",
  "Subscriptions",
  "Categories",
  "Tasks",
  "Calendar",
  "Goals",
  "Dates",
  "Notes",
  "Prompts",
  "Tools",
  "Links",
  "IG TIPS",
] as const;

test.describe("dashboard sections", () => {
  test("every section opens from the sidebar without console errors", async ({
    page,
  }, testInfo) => {
    test.skip(
      testInfo.project.name === "mobile",
      "Sidebar navigation is desktop-only; mobile nav is covered in responsive.spec.",
    );

    const errors = watchConsole(page);
    await gotoPreview(page);

    const sidebar = page.locator("aside");
    const nav = sidebar.locator("nav");
    await expect(nav).toBeVisible();

    for (const name of TABS) {
      const item = nav.getByRole("button", { name, exact: true });
      await item.click();
      await expect(item).toHaveAttribute("aria-current", "page");
      // Let the tab transition settle before moving on.
      await page.waitForTimeout(120);
    }

    // Settings lives outside the nav list (gear button in the footer).
    await sidebar.getByRole("button", { name: "Settings" }).click();

    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("home shows lifelike fixture content and no removed personal navigation", async ({ page }, testInfo) => {
    await gotoPreview(page);
    // The window toolbar owns the screen title; the compact greeting remains
    // a secondary heading inside the Home attention surface.
    await expect(
      page.getByRole("heading", { level: 1, name: "Home" }),
    ).toBeVisible();
    if (testInfo.project.name === "desktop") {
      await expect(page.locator(".mac-window")).toBeVisible();
      await expect(page.locator(".mac-toolbar")).toBeVisible();
      await expect(page.locator("aside").getByText("OwnDashboard", { exact: true })).toBeVisible();
    }
    const home = page.getByTestId("execution-home");
    await expect(home.getByRole("list", { name: "Backlog tasks" }).getByRole("listitem")).toHaveCount(5);
    await expect(home.getByRole("list", { name: "Opportunities to apply" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Customize" })).toHaveCount(0);
    await expect(page.getByText("Completion garden")).toHaveCount(0);
    const sidebar = page.locator("aside");
    if (testInfo.project.name === "desktop") {
      await expect(
        sidebar.getByRole("link", { name: "DNESKAi", exact: true }),
      ).toBeVisible();
      await expect(
        sidebar.getByRole("link", { name: "own-dashboard", exact: true }),
      ).toBeVisible();
    }
    await expect(sidebar.getByRole("button", { name: "Habits" })).toHaveCount(0);
    await expect(sidebar.getByRole("button", { name: "Books" })).toHaveCount(0);
    await expect(sidebar.getByRole("button", { name: "Couple" })).toHaveCount(0);
  });

  test("repairs stale personal navigation preferences", async ({ page }, testInfo) => {
    await page.addInitScript(() => {
      localStorage.setItem("hiddenNavSections", JSON.stringify(["books", "couple", "overview"]));
      localStorage.setItem("navOrder", JSON.stringify(["streaks", "tugedr", "todos"]));
    });
    await gotoPreview(page);
    const nav = testInfo.project.name === "mobile" ? page.getByTestId("mobile-nav") : page.locator("aside");
    await expect(nav.getByRole("button", { name: /^(Home|Domů)$/ })).toBeVisible();
    if (testInfo.project.name === "mobile") {
      await nav.getByRole("button", { name: /^(More|Více)$/ }).click();
      await expect(page.getByRole("dialog", { name: /^(All areas|Všechny sekce)$/ }).getByRole("button", { name: /^(Opportunities|Příležitosti)$/ })).toBeVisible();
    } else {
      await expect(nav.getByRole("button", { name: /^(Opportunities|Příležitosti)$/ })).toBeVisible();
    }
  });

  test("project workspace exposes the unified project context", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === "mobile", "covered once on desktop");
    await gotoPreview(page);
    // The pre-rename slug still resolves to the DNESKAi workspace.
    await page.goto("/dev-preview?project=aifirst");
    // No project header (#171): the toolbar breadcrumb "Projects › DNESKAi" carries the context.
    await expect(page.locator("header").getByText("DNESKAi", { exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(["Projects"]);
    // DNESKAi shows its seven tabs; the general project sections open from the More menu (#169).
    await expect(page.getByRole("tab")).toHaveText(["Today and tomorrow", "For review today", "Calendar", "Posts", "Promo slide", "Sources (DNESKAi)", "Strategy"]);
    const more = page.getByTestId("dneskai-more");
    await expect(more).toHaveAccessibleName("More");
    await more.click();
    const menu = page.getByTestId("dneskai-more-menu");
    for (const section of ["Overview", "Tasks", "Activity", "Communication", "Repository", "Finance", "Competition", "Knowledge", "Scaling", "Monetization"]) {
      await expect(menu.getByRole("button", { name: section })).toBeVisible();
    }
    await menu.getByRole("button", { name: "Finance" }).click();
    await expect(page.getByRole("tab", { name: "Finance" })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByText("Supabase", { exact: true }).last()).toBeVisible();
    await more.click();
    await menu.getByRole("button", { name: "Communication" }).click();
    await expect(page.getByText("Confirmed the first release scope and the weekly review cadence.")).toBeVisible();
    await expect(page.getByText("Send the revised launch checklist.")).toBeVisible();
  });

  test("project navigation stays in the shell and Projects returns to the table", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === "mobile", "covered once on desktop");
    await gotoPreview(page);
    const sidebar = page.locator("aside");

    await sidebar.getByRole("link", { name: "DNESKAi", exact: true }).click();
    await expect(page.locator("header").getByText("DNESKAi", { exact: true })).toBeVisible();
    await expect(page).toHaveURL(/\/projects\/dneskai$/);
    // Every project workspace opens straight on its tabs: no back button, eyebrow, summary or status badge (#171).
    await expect(page.getByRole("button", { name: "All projects", exact: true })).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    // The breadcrumb's "Projects" is the keyboard way back to the table.
    const back = page.locator("header").getByRole("button", { name: "Projects", exact: true });
    await back.focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/projects$/);
    await page.goto("/dev-preview?project=devshark");
    await expect(page.getByRole("tab").first()).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(["Projects"]);
    await expect(page.getByRole("button", { name: "All projects", exact: true })).toHaveCount(0);

    await sidebar.getByRole("link", { name: "DNESKAi", exact: true }).click();

    await sidebar.getByRole("button", { name: "Projects", exact: true }).click();
    await expect(
      page.getByRole("heading", { level: 1, name: "Projects" }),
    ).toBeVisible();
    await expect(page.getByRole("columnheader", { name: "Project" })).toBeVisible();
    await expect(page).toHaveURL(/\/projects$/);
  });

  test("Inbox and References are hidden from navigation but open by URL", async ({ page }, testInfo) => {
    await gotoPreview(page);
    if (testInfo.project.name === "mobile") {
      const bar = page.getByTestId("mobile-nav");
      await expect(bar.getByRole("button", { name: "Inbox", exact: true })).toHaveCount(0);
      await bar.getByRole("button", { name: "More", exact: true }).click();
      const sheet = page.getByRole("dialog", { name: "All areas" });
      await expect(sheet.getByRole("button", { name: "Links", exact: true })).toBeVisible();
      await expect(sheet.getByRole("button", { name: "Inbox", exact: true })).toHaveCount(0);
      await expect(sheet.getByRole("button", { name: "References", exact: true })).toHaveCount(0);
      await page.keyboard.press("Escape");
    } else {
      const sidebar = page.locator("aside");
      await expect(sidebar.getByRole("button", { name: "Inbox", exact: true })).toHaveCount(0);
      await expect(sidebar.getByRole("button", { name: "References", exact: true })).toHaveCount(0);

      // The command palette offers neither destination.
      await page.keyboard.press("Control+k");
      const input = page.getByPlaceholder("Type a command or search…");
      await expect(input).toBeVisible();
      await input.fill("Links");
      await expect(page.getByRole("button", { name: "Links", exact: true }).last()).toBeVisible();
      await input.fill("Inbox");
      await expect(page.getByRole("dialog").getByRole("button", { name: "Inbox", exact: true })).toHaveCount(0);
      await input.fill("References");
      await expect(page.getByRole("dialog").getByRole("button", { name: "References", exact: true })).toHaveCount(0);
      await page.keyboard.press("Escape");
      await expect(input).toBeHidden();

      // `g r` and `g i` no longer navigate.
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await page.keyboard.press("g");
      await page.keyboard.press("r");
      await page.keyboard.press("g");
      await page.keyboard.press("i");
      await expect(page.locator("header").getByRole("heading", { level: 1, name: "Home" })).toBeVisible();

      // Settings lists neither section.
      await sidebar.getByRole("button", { name: "Settings" }).click();
      await expect(page.getByRole("switch", { name: "References", exact: true })).toHaveCount(0);
      await expect(page.locator("#main-content").getByText("Inbox", { exact: true })).toHaveCount(0);
    }

    // Both routes still render, with a note that they are hidden.
    await page.goto("/dev-preview?tab=inbox");
    await expect(page.locator("header").getByRole("heading", { level: 1, name: "Inbox" })).toBeVisible();
    await expect(page.getByText("Hidden from navigation.", { exact: false })).toBeVisible();
    await page.goto("/dev-preview?tab=references");
    await expect(page.locator("header").getByRole("heading", { level: 1, name: "References" })).toBeVisible();
    await expect(page.getByText("Hidden from navigation.", { exact: false })).toBeVisible();
  });

  test("Projects lists only DNESKAi, devShark and heyDarlink", async ({ page }, testInfo) => {
    await gotoPreview(page);
    if (testInfo.project.name === "mobile") {
      await page.getByTestId("mobile-nav").getByRole("button", { name: "Projects", exact: true }).click();
    } else {
      await page.locator("aside nav").getByRole("button", { name: "Projects", exact: true }).click();
    }
    const table = page.getByRole("table");
    // Owner request, 8 November 2026: the other projects (own-dashboard, boardlessAI and the freelance work) keep their
    // data and stay in the sidebar, but leave the Projects section. The fixtures have no heyDarlink row.
    const names = await table.locator("tbody tr td:nth-child(2) a").allTextContents();
    expect(names).toEqual(["DNESKAi", "devShark"]);
    await expect(table.getByRole("row", { name: "Freelance", exact: true })).toHaveCount(0);
    // The wide table scrolls inside its card; the page itself never widens.
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
    if (testInfo.project.name === "desktop") {
      const sidebar = page.locator("aside");
      await expect(sidebar.getByText("Freelance", { exact: true })).toBeVisible();
      await expect(sidebar.getByRole("link", { name: "Harbor Bakery website" })).toBeVisible();
    }
  });

  test("navigation and project-tab visibility survive a refresh", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === "mobile", "covered once on desktop");
    await gotoPreview(page);
    const sidebar = page.locator("aside");
    await sidebar.getByRole("button", { name: "Settings" }).click();

    await page.getByRole("switch", { name: "Dev jobs", exact: true }).click();
    await page.getByRole("switch", { name: "Communication", exact: true }).click();
    await expect(
      sidebar.getByRole("button", { name: "Dev jobs", exact: true }),
    ).toHaveCount(0);

    // Re-enter the deterministic preview as a real refresh would re-enter the
    // authenticated catch-all route. The client cache must survive the page.
    await page.goto("/dev-preview");
    await expect(
      page.locator("aside").getByRole("button", { name: "Dev jobs", exact: true }),
    ).toHaveCount(0);
    await page
      .locator("aside")
      .getByRole("link", { name: "DNESKAi", exact: true })
      .click();
    // The general sections of DNESKAi live in its More menu; a hidden one leaves it.
    await page.getByTestId("dneskai-more").click();
    const menu = page.getByTestId("dneskai-more-menu");
    await expect(menu.getByRole("button", { name: "Communication", exact: true })).toHaveCount(0);
    await expect(menu.getByRole("button", { name: "Activity", exact: true })).toBeVisible();
  });

  test("Tasks groups manual and imported work by active project", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === "mobile", "covered once on desktop");
    await gotoPreview(page);
    await page.locator("aside nav").getByRole("button", { name: "Tasks" }).click();
    const main = page.locator("#main-content");
    await expect(main.getByText("DNESKAi", { exact: true }).first()).toBeVisible();
    await expect(
      main.getByText("own-dashboard", { exact: true }).first(),
    ).toBeVisible();
    await expect(
      main.getByText("Verify project deployment").first(),
    ).toBeVisible();
    await expect(
      main.getByText("Review dashboard accessibility report").first(),
    ).toBeVisible();
  });

  test("destructive confirmation opens at a stable viewport center", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === "mobile", "covered once on desktop");
    await gotoPreview(page);
    await page.locator("aside nav").getByRole("button", { name: "Tasks" }).click();
    await page.getByRole("button", { name: "Delete", exact: true }).first().click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    const first = await dialog.boundingBox();
    await page.waitForTimeout(80);
    const settled = await dialog.boundingBox();
    expect(first).not.toBeNull();
    expect(settled).not.toBeNull();
    expect(Math.abs((first?.x ?? 0) - (settled?.x ?? 0))).toBeLessThan(1);
    expect(Math.abs((first?.y ?? 0) - (settled?.y ?? 0))).toBeLessThan(1);
    const viewport = page.viewportSize();
    expect(viewport).not.toBeNull();
    expect(
      Math.abs(
        (settled?.x ?? 0) +
          (settled?.width ?? 0) / 2 -
          (viewport?.width ?? 0) / 2,
      ),
    ).toBeLessThan(2);
  });

  test("Dev jobs keeps the job boards and companies under More, and letters have their own section", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === "mobile", "covered once on desktop");
    await gotoPreview(page);
    const sidebar = page.locator("aside");
    // Career is its own group after Work and holds Dev jobs, Cover letters and CV.
    const careerHeading = sidebar.getByText("Career", { exact: true });
    await expect(careerHeading).toBeVisible();
    expect((await sidebar.getByText("Work", { exact: true }).boundingBox())!.y).toBeLessThan((await careerHeading.boundingBox())!.y);
    await expect(sidebar.locator("nav").getByRole("button", { name: "Cover letters", exact: true })).toBeVisible();
    await expect(sidebar.locator("nav").getByRole("button", { name: "CV", exact: true })).toBeVisible();
    await sidebar.locator("nav").getByRole("button", { name: "Dev jobs", exact: true }).click();
    const main = page.locator("#main-content");
    await expect(main.getByRole("button", { name: "Letters and documents", exact: true })).toHaveCount(0);
    await main.getByRole("button", { name: "Find offers: research, job boards, companies", exact: true }).click();
    await expect(main.getByRole("tab", { name: "Companies", exact: true })).toBeVisible();
    await main.getByRole("tab", { name: "Job boards", exact: true }).click();
    await expect(page.getByRole("button", { name: "Senior Frontend Engineer (React)", exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Senior Frontend Engineer (React)", exact: true })).toBeVisible();
    await page.getByLabel("Sort").click();
    await page.getByRole("option", { name: "Remote first" }).click();
    await page.getByLabel("Sort").click();
    await page.getByRole("option", { name: "Location A–Z" }).click();
  });

  test("the weekly review lists what shipped since the last completed review", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === "mobile", "covered once on desktop");
    await gotoPreview(page);
    await page.locator("aside nav").getByRole("button", { name: "Work overview", exact: true }).click();
    // The fixture review closed the week of 2026-09-07, so the two newest
    // changelog entries published after it are the ones the block should name.
    await expect(page.getByText("Shipped since last review")).toBeVisible();
    // Read from the changelog itself, so a new entry does not break the check.
    const [newest, second] = CHANGELOG;
    await expect(page.getByText(newest!.title)).toBeVisible();
    await expect(page.locator("li").filter({ hasText: newest!.title })).toContainText(newest!.date);
    await expect(page.getByText(second!.title)).toBeVisible();
    // Only the two newest are named; the third is beyond SHIPPED_ENTRY_LIMIT.
    await expect(page.getByText("IG TIPS meet the marketing calendars")).toHaveCount(0);
  });

  test("weekly planning walks five steps from last week's time to next week's objectives", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === "mobile", "covered once on desktop");
    const errors = watchConsole(page);
    await gotoPreview(page);
    await page.locator("aside nav").getByRole("button", { name: "Work overview", exact: true }).click();

    await expect(page.getByText("Weekly planning", { exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { level: 3, name: "Time by channel" })).toBeVisible();
    // The fixture week names the client, a project and neither, so all three
    // channels are rendered from real classification rather than placeholders.
    await expect(page.getByText("Client work", { exact: true })).toBeVisible();
    await expect(page.getByText("Own projects", { exact: true })).toBeVisible();
    await expect(page.getByText("Admin and other", { exact: true })).toBeVisible();

    const next = page.getByRole("button", { name: "Next", exact: true });
    const back = page.getByRole("button", { name: "Back", exact: true });
    await expect(back).toBeDisabled();

    for (const heading of [
      "What you finished",
      "Carry forward",
      "Next week's objectives",
      "Week summary",
    ]) {
      await next.click();
      await expect(page.getByRole("heading", { level: 3, name: heading })).toBeVisible();
    }
    await expect(next).toBeDisabled();

    // Mutations are disabled in the public preview, so the flow reads without
    // writing.
    await expect(page.getByRole("button", { name: "Complete week", exact: true })).toBeDisabled();

    await back.click();
    await expect(page.getByRole("heading", { level: 3, name: "Next week's objectives" })).toBeVisible();

    expect(errors, errors.join("\n")).toEqual([]);
  });

  test("Subscriptions group comparable services and show every renewal", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === "mobile", "covered once on desktop");
    await gotoPreview(page);
    await page.locator("aside nav").getByRole("button", { name: "Subscriptions", exact: true }).click();
    const netflix = page.getByRole("listitem").filter({ hasText: "Netflix" }).filter({ hasText: "Entertainment" });
    await expect(netflix).toContainText("Entertainment");
    await expect(netflix).toContainText("Optional");
    // Preview dates are fixed when built; the browser may cross local midnight before this test.
    await expect(netflix).toContainText(/next \d{4}-\d{2}-\d{2} · in \d+d/);
    const figma = page.getByRole("listitem").filter({ hasText: "Figma" });
    await expect(figma).toContainText("Development");
    await expect(figma).toContainText("Useful");
    await expect(figma).toContainText(/next \d{4}-\d{2}-\d{2} · in \d+d/);
  });

  test("Money overview marks amounts not yet checked against an invoice", async ({ page }, testInfo) => {
    test.skip(testInfo.project.name === "mobile", "covered once on desktop");
    await gotoPreview(page);
    await page.locator("aside nav").getByRole("button", { name: "Money overview", exact: true }).click();
    // Figma and Mobbin are the running development subscriptions without amount_confirmed_on.
    await expect(page.getByText(/across 2 subscriptions whose amount has not been checked against an invoice\./)).toBeVisible();
    await expect(page.getByText(/An amount taken from a renewal notice or a price change is an estimate/)).toBeVisible();
    const mobbin = page.getByRole("row").filter({ hasText: "Mobbin" });
    await expect(mobbin).toContainText("Amount not confirmed");
    await expect(mobbin).toContainText("the amount comes from the renewal notice, not from the receipt.");
    const vercel = page.getByRole("row").filter({ hasText: "Vercel" });
    await expect(vercel).toContainText("Amount confirmed");
    await expect(vercel).not.toContainText("Amount not confirmed");
    // An ended subscription carries no confirmation marker either way.
    await expect(page.getByRole("row").filter({ hasText: "UptimeRobot" })).not.toContainText("Amount not confirmed");
  });

});
