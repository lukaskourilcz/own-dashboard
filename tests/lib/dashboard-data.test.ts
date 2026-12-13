import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { dashboardDataKeysForTab, onDemandDataKeys, serverDataKeysForTab, tabNeedsDashboardData } from "@/lib/dashboard-data";
import { NAV_TABS } from "@/lib/nav-tabs";

describe("dashboard route data boundaries", () => {
  it("keeps unrelated financial and career records out of Home", () => {
    const keys = dashboardDataKeysForTab("home");
    expect(keys.has("todos")).toBe(false);
    expect(keys.has("todayCalendar")).toBe(false);
    expect(keys.has("transactions")).toBe(false);
    expect(keys.has("jobListings")).toBe(false);
    expect(keys.has("jobUserStates")).toBe(false);
    expect(keys.has("weekCalendar")).toBe(false);
  });

  it("loads saved positions and applications on Home to exclude already applied roles", () => {
    // The hero merges opportunity and career follow-ups; neither the scraped
    // board nor the application history belongs on Home.
    expect(dashboardDataKeysForTab("home").has("jobApplications")).toBe(true);
    expect(dashboardDataKeysForTab("home").has("jobApplicationEvents")).toBe(false);
    expect(dashboardDataKeysForTab("home").has("savedJobPositions")).toBe(true);
  });

  it("loads the relationships required by a project workspace", () => {
    const keys = dashboardDataKeysForTab("projects");
    for (const key of [
      "projects",
      "projectCommunications",
      "todos",
      "subscriptions",
      "transactions",
      "invoices",
      "notes",
      "prompts",
      "repoNotes",
      "crons",
    ] as const) {
      expect(keys.has(key), key).toBe(true);
    }
  });

  it("loads competitors and allocations where the new sections render them", () => {
    expect(dashboardDataKeysForTab("competition").has("competitors")).toBe(true);
    expect(dashboardDataKeysForTab("competition").has("transactions")).toBe(false);
    expect(dashboardDataKeysForTab("projects").has("competitors")).toBe(true);
    expect(dashboardDataKeysForTab("projects").has("subscriptionAllocations")).toBe(true);
    expect(dashboardDataKeysForTab("projects").has("aiLinks")).toBe(true);
    expect(dashboardDataKeysForTab("money").has("subscriptionAllocations")).toBe(true);
    expect(dashboardDataKeysForTab("home").has("competitors")).toBe(false);
  });

  it("loads invoices only where payments are matched against them", () => {
    for (const tab of ["accounts", "transactions", "categories"] as const) {
      expect(dashboardDataKeysForTab(tab).has("invoices"), tab).toBe(true);
      expect(dashboardDataKeysForTab(tab).has("invoiceItems"), tab).toBe(true);
    }
    // The Money overview renders development finance only, so it needs neither.
    expect(dashboardDataKeysForTab("money").has("invoices")).toBe(false);
    expect(dashboardDataKeysForTab("money").has("invoiceItems")).toBe(false);
    // The invoice list names the payment that settled a paid invoice.
    expect(dashboardDataKeysForTab("invoices").has("transactions")).toBe(true);
    expect(dashboardDataKeysForTab("home").has("invoices")).toBe(false);
  });

  it("loads last week's calendar only where weekly planning measures it", () => {
    expect(dashboardDataKeysForTab("work").has("lastWeekCalendar")).toBe(true);
    expect(dashboardDataKeysForTab("work").has("weeklyReviews")).toBe(true);
    expect(dashboardDataKeysForTab("home").has("lastWeekCalendar")).toBe(false);
    expect(dashboardDataKeysForTab("calendar").has("lastWeekCalendar")).toBe(false);
  });

  it("never loads last week's calendar on the server, whose clock is not the owner's", () => {
    expect(serverDataKeysForTab("work").has("lastWeekCalendar")).toBe(false);
    expect(serverDataKeysForTab("work").has("weeklyReviews")).toBe(true);
    for (const tab of NAV_TABS) {
      const server = serverDataKeysForTab(tab);
      for (const key of server) expect(dashboardDataKeysForTab(tab).has(key), `${tab}:${key}`).toBe(true);
      expect(server.has("lastWeekCalendar"), tab).toBe(false);
    }
  });

  it("loads notifications only for the Inbox", () => {
    for (const tab of NAV_TABS) {
      expect(tabNeedsDashboardData(tab, "notifications"), tab).toBe(tab === "inbox");
    }
    expect(dashboardDataKeysForTab("home").has("inboxItems")).toBe(false);
  });

  it("seeds Dev jobs' offers and applications with the route and loads the rest after the check; Opportunities reads its own contact pages", () => {
    expect([...dashboardDataKeysForTab("career")]).toEqual(["savedJobPositions", "jobApplications"]);
    // Cover letters needs the offers and applications for its composer; CV reads only its own query.
    expect([...dashboardDataKeysForTab("cover-letters")]).toEqual(["savedJobPositions", "jobApplications"]);
    expect([...dashboardDataKeysForTab("cv")]).toEqual([]);
    expect(onDemandDataKeys("cover-letters")).toEqual([]);
    expect(onDemandDataKeys("cv")).toEqual([]);
    expect(tabNeedsDashboardData("career", "jobLastRun")).toBe(false);
    expect(tabNeedsDashboardData("career", "jobLastRun", true)).toBe(true);
    expect([...dashboardDataKeysForTab("opportunities")]).toEqual([]);
    for (const key of ["savedJobPositions", "jobApplications"] as const) {
      expect(tabNeedsDashboardData("career", key), key).toBe(true);
      expect(onDemandDataKeys("career")).toContain(key);
    }
    for (const key of ["jobListings", "jobUserStates", "jobApplicationEvents", "coverLetterTemplates"] as const) {
      expect(tabNeedsDashboardData("career", key), key).toBe(false);
      expect(tabNeedsDashboardData("career", key, true), key).toBe(true);
    }
    expect(onDemandDataKeys("opportunities")).toEqual([]);
    for (const key of ["projects", "organizations"] as const) {
      expect(tabNeedsDashboardData("opportunities", key, true), key).toBe(false);
    }
    // Activation never widens another destination.
    expect(onDemandDataKeys("home")).toEqual([]);
    expect(tabNeedsDashboardData("home", "jobListings", true)).toBe(false);
  });

  it("schedules no daily job scrape", () => {
    const vercel = JSON.parse(readFileSync(new URL("../../vercel.json", import.meta.url), "utf8")) as { crons: { path: string }[] };
    expect(vercel.crons.map((cron) => cron.path)).not.toContain("/api/cron/jobs-scrape");
    expect(vercel.crons.map((cron) => cron.path)).toContain("/api/cron/renewal-warnings");
    expect(vercel.crons.map((cron) => cron.path)).toContain("/api/cron/payment-match");
  });
});
