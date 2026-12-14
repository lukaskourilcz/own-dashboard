import type { CvContent } from "@/lib/cv-content";

/**
 * Synthetic CVs for tests, `/dev-preview` and `/guest`: Alex Example, a made-up person at made-up companies. The
 * owner's own CV lives only in his database; never put any of it here. The photo and icon keys are fixed all-zero
 * ids that the preview draws in code (`src/components/career/cv-pdf/assets.ts`).
 */
export const SAMPLE_OWNER = "00000000-0000-0000-0000-000000000000";
export const SAMPLE_PHOTO_KEY = `${SAMPLE_OWNER}/00000000-0000-0000-0000-000000000001.jpg`;
export const SAMPLE_LINKEDIN_ICON_KEY = `${SAMPLE_OWNER}/00000000-0000-0000-0000-000000000002.png`;
export const SAMPLE_GITHUB_ICON_KEY = `${SAMPLE_OWNER}/00000000-0000-0000-0000-000000000003.png`;

const contact = {
  email: { text: "alex@example.com", href: "mailto:alex@example.com" },
  phone: "(+420) 000 000 000",
  website: { text: "www.example.com", href: "https://www.example.com/" },
  linkedin: { text: "linkedin.com/in/alex-example", href: "https://www.linkedin.com/in/alex-example", iconKey: SAMPLE_LINKEDIN_ICON_KEY },
  github: { text: "github.com/alex-example", href: "https://github.com/alex-example", iconKey: SAMPLE_GITHUB_ICON_KEY },
};

export const sampleCvEn: CvContent = {
  schemaVersion: 1,
  header: {
    name: "Alex Example",
    headline: ["Fullstack Engineer |", "Product Development"],
    photo: { storageKey: SAMPLE_PHOTO_KEY },
    ...contact,
    location: "Brno, Czech Republic",
  },
  sections: [
    {
      id: "summary",
      title: null,
      blocks: [
        {
          type: "paragraph",
          id: "summary-text",
          text:
            "Fullstack engineer who takes web products from the first sketch to a stable release. I work mostly with TypeScript, React, Next.js and PostgreSQL, write documentation that other people actually read, and measure performance on real devices instead of guessing. I like small teams, short feedback loops and code that a new colleague can change on their first day. Recent work includes booking and payment flows, internal dashboards and accessible design systems; a selection is in my [portfolio](https://www.example.com/work). I am looking for a team that ships often and cares about the people who use what it builds.",
        },
      ],
    },
    {
      id: "experience",
      title: "EXPERIENCE",
      style: { titleLineHeight: 1.1 },
      blocks: [
        {
          type: "experience",
          id: "job-1",
          organisation: "Example Studio",
          role: "Senior Fullstack Engineer",
          location: "Brno, Czech Republic",
          dates: "4/2024 - 10/2026",
          bullets: [
            "Led the move of a booking product from a single server to a Next.js and PostgreSQL stack, with zero downtime and a shorter release cycle for the whole team.",
            "Introduced shared review rules, typed API contracts and a component library used by four product teams.",
            "Mentored three junior engineers through pairing, design reviews and a weekly reading group.",
          ],
        },
        {
          type: "experience",
          id: "job-2",
          organisation: "Sample Works",
          role: "Fullstack Engineer",
          location: "Prague, Czech Republic",
          dates: "1/2022 - 3/2024",
          bullets: [
            "Built payment and invoicing flows in React and Node.js for a marketplace with thousands of daily orders.",
            "Cut the median page load from 3.1 s to 1.4 s by moving data loading to the server and trimming bundles.",
          ],
        },
        {
          type: "experience",
          id: "job-3",
          organisation: "Demo Bank",
          role: "Frontend Engineer",
          location: "Prague, Czech Republic",
          dates: "6/2020 - 12/2021",
          bullets: [
            "Modernised the customer portal with React, TypeScript and a micro-frontend architecture.",
            "Worked with designers on an accessible form system that passed an external WCAG 2.1 AA audit.",
          ],
        },
        {
          type: "experience",
          id: "job-4",
          organisation: "Placeholder Labs",
          role: "Junior Developer",
          location: "Remote",
          dates: "9/2018 - 5/2020",
          bullets: ["Wrote internal tools and automated tests for a data platform used by research teams."],
        },
        {
          type: "experience",
          id: "job-5",
          organisation: "Test Kitchen",
          role: "Web Developer (part time)",
          location: "Brno, Czech Republic",
          dates: "1/2017 - 8/2018",
          bullets: ["Built and maintained websites for small local businesses, from the first meeting to hosting."],
        },
      ],
    },
    {
      id: "education",
      title: "EDUCATION",
      blocks: [
        { type: "education", id: "school-1", title: "Example University (Brno, Czech Republic)", dates: "9/2014 - 6/2018", description: "Computer Science, Bachelor's degree" },
        { type: "education", id: "school-2", title: "Sample Coding Academy (Prague, Czech Republic)", dates: "7/2016 - 9/2016", description: "Web development summer course" },
      ],
    },
    {
      id: "skills",
      title: "SKILLS",
      blocks: [
        {
          type: "skills",
          id: "skills-groups",
          groups: [
            { label: "Frontend", items: "TypeScript, React, Next.js, Tailwind CSS, TanStack Query, WCAG" },
            { label: "Backend", items: "Node.js, PostgreSQL, Supabase, REST, GraphQL" },
            { label: "Testing", items: "Vitest, Playwright, Testing Library" },
            { label: "Tools", items: "Git, GitHub Actions, Docker, Figma" },
            { label: "Languages", items: "Czech (native), English (C1)" },
          ],
        },
      ],
    },
  ],
};

export const sampleCvCs: CvContent = {
  schemaVersion: 1,
  header: {
    name: "Alex Example",
    headline: ["Fullstack Engineer |", "Vývoj produktů"],
    photo: { storageKey: SAMPLE_PHOTO_KEY },
    ...contact,
    location: "Brno, Česká republika",
  },
  sections: [
    {
      id: "summary",
      title: null,
      blocks: [
        {
          type: "paragraph",
          id: "summary-text",
          text:
            "Fullstack vývojář, který dovede webový produkt od prvního náčrtu po stabilní vydání. Pracuji hlavně s TypeScriptem, Reactem, Next.js a PostgreSQL, píšu dokumentaci, kterou ostatní opravdu čtou, a výkon měřím na skutečných zařízeních. Mám rád malé týmy, rychlou zpětnou vazbu a kód, který nový kolega změní hned první den. Ukázky práce najdeš v mém [portfoliu](https://www.example.com/work). Příliš žluťoučký kůň úpěl ďábelské ódy: ÁČĎÉĚÍŇÓŘŠŤÚŮÝŽ.",
        },
      ],
    },
    {
      id: "experience",
      title: "ZKUŠENOSTI",
      style: { titleLineHeight: 1.1 },
      blocks: [
        {
          type: "experience",
          id: "job-1",
          organisation: "Example Studio",
          role: "Senior Fullstack Engineer",
          location: "Brno, Česká republika",
          dates: "4/2024 - 10/2026",
          bullets: [
            "Vedl jsem přechod rezervačního produktu z jednoho serveru na Next.js a PostgreSQL bez výpadku a se zkrácením cyklu vydání pro celý tým.",
            "Zavedl jsem společná pravidla pro code review, typované kontrakty API a knihovnu komponent pro čtyři týmy.",
            "Vedl jsem tři juniorní vývojáře přes párové programování a pravidelné revize návrhů.",
          ],
        },
        {
          type: "experience",
          id: "job-2",
          organisation: "Sample Works",
          role: "Fullstack Engineer",
          location: "Praha, Česká republika",
          dates: "1/2022 - 3/2024",
          bullets: [
            "Postavil jsem platební a fakturační procesy v Reactu a Node.js pro tržiště s tisíci objednávek denně.",
            "Zkrátil jsem medián načtení stránky z 3,1 s na 1,4 s přesunem načítání dat na server.",
          ],
        },
        {
          type: "experience",
          id: "job-3",
          organisation: "Demo Bank",
          role: "Frontend Engineer",
          location: "Praha, Česká republika",
          dates: "6/2020 - 12/2021",
          bullets: [
            "Modernizoval jsem zákaznický portál s Reactem, TypeScriptem a micro-frontend architekturou.",
            "S designéry jsem postavil přístupný systém formulářů, který prošel externím auditem WCAG 2.1 AA.",
          ],
        },
        {
          type: "experience",
          id: "job-4",
          organisation: "Placeholder Labs",
          role: "Junior Developer",
          location: "Na dálku",
          dates: "9/2018 - 5/2020",
          bullets: ["Psal jsem interní nástroje a automatické testy pro datovou platformu výzkumných týmů."],
        },
        {
          type: "experience",
          id: "job-5",
          organisation: "Test Kitchen",
          role: "Webový vývojář (částečný úvazek)",
          location: "Brno, Česká republika",
          dates: "1/2017 - 8/2018",
          bullets: ["Stavěl a spravoval jsem weby pro malé místní firmy, od první schůzky po hosting."],
        },
      ],
    },
    {
      id: "education",
      title: "VZDĚLÁNÍ",
      style: { titleSizePt: 11 },
      blocks: [
        { type: "education", id: "school-1", title: "Example University (Brno, Česká republika)", dates: "9/2014 - 6/2018", description: "Informatika, bakalářský titul" },
        { type: "education", id: "school-2", title: "Sample Coding Academy (Praha, Česká republika)", dates: "7/2016 - 9/2016", description: "Letní kurz webového vývoje" },
      ],
    },
    {
      id: "skills",
      title: "ZNALOSTI",
      style: { titleSizePt: 11 },
      blocks: [
        {
          type: "skills",
          id: "skills-groups",
          style: { fontSizePt: 8 },
          groups: [
            { label: "Frontend", items: "TypeScript, React, Next.js, Tailwind CSS, TanStack Query, WCAG" },
            { label: "Backend", items: "Node.js, PostgreSQL, Supabase, REST, GraphQL" },
            { label: "Testování", items: "Vitest, Playwright, Testing Library" },
            { label: "Nástroje", items: "Git, GitHub Actions, Docker, Figma" },
            { label: "Jazyky", items: "Čeština (rodilý mluvčí) • Angličtina (C1)" },
          ],
        },
      ],
    },
  ],
};
