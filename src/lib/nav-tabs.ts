// Canonical professional information architecture. The app intentionally keeps
// its existing catch-all SPA shell; these ids are both the client view keys and
// the canonical URL slugs.
export const NAV_TABS = [
  "home",
  "inbox",
  "work",
  "marketing",
  "schedule",
  "topics",
  "design-studio",
  "workflows",
  "projects",
  "competition",
  "opportunities",
  "clients",
  "career",
  "cover-letters",
  "cv",
  "invoices",
  "money",
  "accounts",
  "transactions",
  "subscriptions",
  "categories",
  "tasks",
  "backlog",
  "calendar",
  "goals",
  "growth",
  "dates",
  "notes",
  "prompts",
  "tools",
  "links",
  "ig-tips",
  "ig-collection",
  "references",
  "settings",
] as const;

export type NavTab = (typeof NAV_TABS)[number];

/**
 * Sections kept out of every navigation surface (sidebar, mobile bar, More
 * sheet, command palette, keyboard chords, Settings, Home widgets). This is a
 * product decision, not a preference: the routes still render by URL and
 * their data is kept.
 */
export const HIDDEN_NAV_TABS = ["inbox", "references"] as const satisfies readonly NavTab[];

export function isHiddenNavTab(tab: string): boolean {
  return (HIDDEN_NAV_TABS as readonly string[]).includes(tab);
}

/** Old bookmarks that still have a meaningful professional destination. */
export const LEGACY_ROUTE_ALIASES = {
  overview: "home",
  todos: "tasks",
  plans: "goals",
  jobs: "career",
  finances: "money",
  github: "projects",
  repositories: "projects",
  costs: "projects",
  scaling: "projects",
  ai: "links",
  "ai-links": "links",
  shortcuts: "references",
  tugedr: "opportunities",
  // Client work is listed in Projects behind the freelance divider.
  works: "projects",
} as const satisfies Record<string, NavTab>;

export function isNavTab(value: string | undefined | null): value is NavTab {
  return value != null && (NAV_TABS as readonly string[]).includes(value);
}

export function isNavPathSegment(value: string | undefined | null): boolean {
  return (
    isNavTab(value) ||
    (value != null && value in LEGACY_ROUTE_ALIASES)
  );
}

/** The only nested dashboard route is a canonical project workspace. */
export function isDashboardSlug(slug: string[] | undefined): boolean {
  if (!slug || slug.length === 0) return true;
  if (slug.length === 1) return isNavPathSegment(slug[0]);
  return slug.length === 2 && slug[0] === "projects" && slug[1].trim().length > 0;
}

export function tabToPath(tab: NavTab): string {
  return tab === "home" ? "/" : `/${tab}`;
}

export function tabFromSlug(slug: string[] | undefined): NavTab {
  const first = slug?.[0];
  if (isNavTab(first)) return first;
  if (first && first in LEGACY_ROUTE_ALIASES) {
    return LEGACY_ROUTE_ALIASES[first as keyof typeof LEGACY_ROUTE_ALIASES];
  }
  return "home";
}

export function tabFromPath(pathname: string): NavTab {
  const segment = pathname.replace(/^\//, "").split("/")[0];
  return tabFromSlug(segment ? [segment] : undefined);
}

export function isLegacyRouteSegment(value: string | undefined): boolean {
  return value != null && value in LEGACY_ROUTE_ALIASES;
}
