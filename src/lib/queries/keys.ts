import type { QueryKey } from "@tanstack/react-query";

/**
 * Centralised React Query keys. Module-level constants → stable references, so
 * hooks can depend on them without re-subscribing every render.
 */
export const qk = {
  // Dashboard entities (seeded from the server load, mutated in place).
  subscriptions: ["subscriptions"] as const,
  todos: ["todos"] as const,
  dailyFocus: ["daily-focus"] as const,
  accounts: ["accounts"] as const,
  transactions: ["transactions"] as const,
  plans: ["plans"] as const,
  organizations: ["organizations"] as const,
  // Opportunities → Contacts and Emails (src/lib/leads.ts).
  leadTrades: ["lead-trades"] as const,
  leadContacts: ["lead-contacts"] as const,
  leadTemplate: ["lead-template"] as const,
  inboxItems: ["inboxItems"] as const,
  notifications: ["notifications"] as const,
  weeklyReviews: ["weeklyReviews"] as const,
  notes: ["notes"] as const,
  prompts: ["prompts"] as const,
  promptLinks: ["promptLinks"] as const,
  repoNotes: ["repoNotes"] as const,
  repoLinks: ["repoLinks"] as const,
  projects: ["projects"] as const,
  projectCommunications: ["projectCommunications"] as const,
  projectCosts: ["projectCosts"] as const,
  projectOperatingCosts: ["project-operating-costs"] as const,
  crons: ["crons"] as const,
  subscriptionAllocations: ["subscriptionAllocations"] as const,
  competitors: ["competitors"] as const,
  aiLinks: ["aiLinks"] as const,
  igCollection: ["ig-collection"] as const,
  aiCategories: ["aiCategories"] as const,
  projectLinks: ["projectLinks"] as const,
  tools: ["tools"] as const,
  spendCategories: ["spendCategories"] as const,
  shortcuts: ["shortcuts"] as const,
  referenceRows: ["referenceRows"] as const,
  importantDates: ["importantDates"] as const,
  backlog: ["backlog"] as const,
  growthChecks: ["growth-checks"] as const,
  /** Design studio text carousels (`design_carousels`), read through the owner's session. */
  textCarousels: ["text-carousels"] as const,
  publishingCalendar: ["publishing-calendar"] as const,
  /** A calendar version drawn on demand by the Design Lab's own preview route (story, unplanned devShark concept). */
  publishingCalendarLive: ["publishing-calendar-live"] as const,
  invoices: ["invoices"] as const,
  invoiceItems: ["invoiceItems"] as const,
  invoiceSettings: ["invoiceSettings"] as const,
  jobListings: ["jobListings"] as const,
  careerCompanies: ["careerCompanies"] as const,
  jobAvailability: ["jobListings", "availability"] as const,
  jobUserStates: ["jobUserStates"] as const,
  savedJobPositions: ["savedJobPositions"] as const,
  jobApplications: ["jobApplications"] as const,
  jobApplicationEvents: ["jobApplicationEvents"] as const,
  // One application's history in its Update dialog, followed by the application id. Invalidating
  // `jobApplicationEvents` covers it too.
  jobApplicationEventsFor: ["jobApplicationEvents", "for"] as const,
  coverLetterTemplates: ["coverLetterTemplates"] as const,
  /** Cover letters (`cover_letters`), read through the owner's session when the section opens. */
  coverLetters: ["cover-letters"] as const,
  /** Only which offers have letters (id, saved_position_id), for Dev jobs. Invalidating `coverLetters` covers it. */
  coverLetterLinks: ["cover-letters", "links"] as const,
  /** The letters Mark as applied offers for one offer, followed by the offer id. */
  coverLettersForOffer: ["cover-letters", "for-offer"] as const,
  /** CV versions (`cv_versions`), links to the owner's Google Docs copies. */
  cvVersions: ["cv-versions"] as const,
  jobLastRun: ["jobLastRun"] as const,
  bankConnections: ["bankConnections"] as const,
  categoryRules: ["categoryRules"] as const,
  transactionRules: ["transactionRules"] as const,
  // Network-backed.
  repos: ["github", "repos"] as const,
  detectedTools: ["github", "detected-tools"] as const,
  marketingState: ["marketing", "state"] as const,
  marketingStrategy: ["marketing", "strategy"] as const,
  dneskaiSources: ["marketing", "dneskai-sources"] as const,
  dneskaiSourceList: ["marketing", "dneskai-source-list"] as const,
  // The DNESKAi workspace tabs (#119), each followed by the project id; lazy, one per tab.
  dneskaiReview: ["marketing", "dneskai-review"] as const,
  dneskaiCosts: ["marketing", "dneskai-costs"] as const,
  dneskaiMedia: ["marketing", "dneskai-media"] as const,
  // The publishing plan („Dnes a zítra“, 30-day plan), followed by the first day and the number of days.
  dneskaiPlan: ["marketing", "dneskai-plan"] as const,
  devsharkDrafts: ["marketing", "devshark-drafts"] as const,
  // Topics (náměty, #154), followed by the project id; read by the Lab only when the server has them on.
  dneskaiTopics: ["marketing", "dneskai-topics"] as const,
  // Zdroje → Denní mix (#156), followed by the project id.
  dneskaiDailyMix: ["marketing", "dneskai-daily-mix"] as const,
  // Not a server read: the versions this browser session saw fail to attach their render, shared by the tabs.
  dneskaiRenderFailed: ["marketing", "dneskai-render-failed"] as const,
  dneskaiAudio: ["marketing", "dneskai-audio"] as const,
  marketingAccounts: ["marketing", "accounts"] as const,
  marketingKnowledge: ["marketing", "knowledge"] as const,
  marketingCalendars: ["github", "marketing-calendars"] as const,
  calendarList: ["calendar", "list"] as const,
  calendarToday: ["calendar", "events", "today"] as const,
  calendarWeek: ["calendar", "events", "week"] as const,
  calendarLastWeek: ["calendar", "events", "last-week"] as const,
  weeklyFocusRecap: ["weeklyReviews", "focus-recap"] as const,
} satisfies Record<string, QueryKey>;
