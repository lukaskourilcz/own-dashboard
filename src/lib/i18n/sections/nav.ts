import { brandConfig } from "@/lib/brand";
import type { NavTab } from "@/lib/nav-tabs";

type NavGroup = "work" | "career" | "money" | "planning" | "library";

type NavStrings = {
  brand: string;
  sections: Record<NavTab, string>;
  groups: Record<NavGroup, string>;
  short: Partial<Record<NavTab, string>>;
  theme: string;
  settings: string;
  collapse: string;
  expand: string;
  disconnectConfirm: string;
  disconnectOk: string;
  disconnectErr: string;
  networkErr: string;
  signOut: string;
  more: string;
  mobileNavigation: string;
  allAreas: string;
  allAreasDescription: string;
  skipToContent: string;
  hiddenFromNavigation: string;
};

export const nav: { en: NavStrings; cs: NavStrings } = {
  en: {
    brand: brandConfig.name,
    sections: {
      home: "Home",
      inbox: "Inbox",
      work: "Work overview",
      marketing: "Marketing",
      schedule: "Publishing calendar",
      topics: "Topics",
      workflows: "Workflows",
      projects: "Projects",
      competition: "Competition",
      opportunities: "Opportunities",
      clients: "Clients",
      career: "Dev jobs",
      "cover-letters": "Cover letters",
      cv: "CV",
      invoices: "Invoices",
      money: "Money overview",
      accounts: "Accounts",
      transactions: "Transactions",
      subscriptions: "Subscriptions",
      categories: "Categories",
      tasks: "Tasks",
      backlog: "Backlog",
      calendar: "Calendar",
      goals: "Goals",
      growth: "Growth plans",
      "design-studio": "Design studio",
      dates: "Dates",
      notes: "Notes",
      prompts: "Prompts",
      tools: "Tools",
      links: "Links",
      "ig-tips": "IG TIPS",
      "ig-collection": "IG Collection",
      references: "References",
      settings: "Settings",
    },
    groups: { work: "Work", career: "Career", money: "Money", planning: "Planning", library: "Library" },
    short: { opportunities: "Leads", subscriptions: "Subs", transactions: "Tx", competition: "Compete" },
    theme: "Theme",
    settings: "Settings",
    collapse: "Collapse sidebar",
    expand: "Expand sidebar",
    disconnectConfirm: "Disconnect Google? Calendar features will need a re-link.",
    disconnectOk: "Google disconnected.",
    disconnectErr: "Could not disconnect Google.",
    networkErr: "Network error.",
    signOut: "Sign out",
    more: "More",
    mobileNavigation: "Primary navigation",
    allAreas: "All areas",
    allAreasDescription: "Open any visible OwnDashboard destination.",
    skipToContent: "Skip to content",
    hiddenFromNavigation: "Hidden from navigation. This section stays available at its URL.",
  },
  cs: {
    brand: brandConfig.name,
    sections: {
      home: "Domů",
      inbox: "Doručené",
      work: "Přehled práce",
      marketing: "Marketing",
      schedule: "Kalendář sdílení",
      topics: "Náměty",
      workflows: "Workflows",
      projects: "Projekty",
      competition: "Konkurence",
      opportunities: "Příležitosti",
      clients: "Klienti",
      career: "Dev inzeráty",
      "cover-letters": "Motivační dopis",
      cv: "Životopis",
      invoices: "Faktury",
      money: "Přehled peněz",
      accounts: "Účty",
      transactions: "Transakce",
      subscriptions: "Předplatná",
      categories: "Kategorie",
      tasks: "Úkoly",
      backlog: "Backlog",
      calendar: "Kalendář",
      goals: "Cíle",
      growth: "Plány růstu",
      "design-studio": "Design studio",
      dates: "Termíny",
      notes: "Poznámky",
      prompts: "Prompty",
      tools: "Nástroje",
      links: "Odkazy",
      "ig-tips": "IG TIPS",
      "ig-collection": "IG Kolekce",
      references: "Reference",
      settings: "Nastavení",
    },
    groups: { work: "Práce", career: "Kariéra", money: "Peníze", planning: "Plánování", library: "Knihovna" },
    short: { opportunities: "Lead", subscriptions: "Předpl.", transactions: "Trans.", competition: "Konkur." },
    theme: "Motiv",
    settings: "Nastavení",
    collapse: "Sbalit panel",
    expand: "Rozbalit panel",
    disconnectConfirm: "Odpojit Google? Funkce kalendáře budou vyžadovat opětovné propojení.",
    disconnectOk: "Google odpojen.",
    disconnectErr: "Nepodařilo se odpojit Google.",
    networkErr: "Chyba sítě.",
    signOut: "Odhlásit se",
    more: "Více",
    mobileNavigation: "Hlavní navigace",
    allAreas: "Všechny sekce",
    allAreasDescription: "Otevřete libovolnou viditelnou část OwnDashboardu.",
    skipToContent: "Přejít na obsah",
    hiddenFromNavigation: "Skryto z navigace. Sekce zůstává dostupná přes svou adresu URL.",
  },
};
