/** Strings for the public link library at /odkazy (owner request, 10 December 2026). The descriptions are Czech. */
const en = {
  title: "Links for developers",
  intro: "Tools, libraries and resources for building for the web and with AI, sorted by category. The descriptions are in Czech.",
  count: (links: number, categories: number) => `${links} links in ${categories} categories`,
  search: "Search the links",
  searchPlaceholder: "Search by name, description or category",
  found: (links: number) => `${links} ${links === 1 ? "link" : "links"} found`,
  categories: "Categories",
  none: "No link matches. Try a different word.",
  unavailable: "The links could not be loaded right now. Try again in a moment.",
  empty: "No links have been published yet.",
  opens: "opens in a new tab",
  pricing: { free: "Free", freemium: "Free tier", paid: "Paid" },
  top: "Back to top",
};
const cs: typeof en = {
  title: "Odkazy pro vývojáře",
  intro: "Nástroje, knihovny a zdroje pro tvorbu webu a práci s AI, rozdělené podle kategorií.",
  count: (links, categories) => `${links} odkazů ve ${categories} kategoriích`,
  search: "Hledat v odkazech",
  searchPlaceholder: "Hledat podle názvu, popisu nebo kategorie",
  found: (links) => `Nalezeno: ${links}`,
  categories: "Kategorie",
  none: "Žádný odkaz neodpovídá. Zkus jiné slovo.",
  unavailable: "Odkazy se teď nepodařilo načíst. Zkus to za chvíli znovu.",
  empty: "Zatím tu nejsou žádné zveřejněné odkazy.",
  opens: "otevře se v nové kartě",
  pricing: { free: "Zdarma", freemium: "Základ zdarma", paid: "Placené" },
  top: "Zpět nahoru",
};
export const publicLinks = { en, cs };
