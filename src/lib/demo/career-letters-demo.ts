import type { CoverLetter } from "@/lib/cover-letters";
import type { CvVersion } from "@/lib/cv-versions";
import { sampleCvCs, sampleCvEn } from "./cv-sample";

/**
 * Synthetic Cover letters and CV versions for `/dev-preview` and `/guest`. Every company, letter and document id is
 * invented; none of it is the owner's. The preview reads and writes these through React Query's cache only, so
 * nothing reaches a database.
 */

const PREVIEW_USER_TS = "2026-12-01T09:00:00.000Z";

/**
 * The preview's universal letters (14 December 2026): one per track and language, invented text with the
 * placeholders the composer and Mark as applied fill from the offer.
 */
const universal = (index: number, universal_track: "fullstack" | "frontend" | "ai", language: "en" | "cs", title: string, paragraphs: string[]): CoverLetter => ({
  id: `00000000-0000-4000-8000-0000000c010${index}`,
  title,
  company: "",
  role: "",
  language,
  body: paragraphs.join("\n\n"),
  saved_position_id: null,
  sent_on: null,
  tags: [],
  created_at: "2026-12-14T08:00:00.000Z",
  updated_at: `2026-12-14T08:0${index}:00.000Z`,
  universal_track,
});

const previewUniversalLetters: CoverLetter[] = [
  universal(1, "fullstack", "en", "Universal letter: Fullstack, EN", [
    "Hello {company} team,",
    "I would like to join you as {role}. I like work that runs from the database to the screen and back.",
    "For the last five years I have built booking and payment flows with Next.js, Node and PostgreSQL, with tests on both sides.",
    "Thank you for your time.\nAlex Preview",
  ]),
  universal(2, "fullstack", "cs", "Univerzální dopis: Fullstack, CZ", [
    "Dobrý den,",
    "rád bych se ve firmě {firma} ucházel o pozici {pozice}. Baví mě práce od databáze až po obrazovku.",
    "Posledních pět let stavím rezervace a platby v Next.js, Node a PostgreSQL, s testy na obou stranách.",
    "Děkuji za váš čas.\nAlex Preview",
  ]),
  universal(3, "frontend", "en", "Universal letter: Frontend, EN", [
    "Hello {company} team,",
    "I would like to join you as {role}. Interfaces that load fast and work from the keyboard are what I care about most.",
    "I build React and TypeScript components, look after the design system and test what users touch.",
    "Thank you for your time.\nAlex Preview",
  ]),
  universal(4, "frontend", "cs", "Univerzální dopis: Frontend, CZ", [
    "Dobrý den,",
    "rád bych se ve firmě {firma} ucházel o pozici {pozice}. Nejvíc mi záleží na rozhraní, které se rychle načte a dobře ovládá z klávesnice.",
    "Stavím komponenty v Reactu a TypeScriptu, starám se o designový systém a testuji to, na co uživatelé sahají.",
    "Děkuji za váš čas.\nAlex Preview",
  ]),
  universal(5, "ai", "en", "Universal letter: AI, EN", [
    "Hello {company} team,",
    "I would like to join you as {role}. I build products where a model does one clear job and the rest is plain, tested code.",
    "I have shipped retrieval, evaluation sets and small agents behind feature switches, and I measure them before I trust them.",
    "Thank you for your time.\nAlex Preview",
  ]),
  universal(6, "ai", "cs", "Univerzální dopis: AI, CZ", [
    "Dobrý den,",
    "rád bych se ve firmě {firma} ucházel o pozici {pozice}. Stavím produkty, kde model dělá jednu jasnou práci a zbytek je obyčejný otestovaný kód.",
    "Nasadil jsem vyhledávání v dokumentech, sady pro hodnocení a malé agenty za přepínači a měřím je dřív, než jim uvěřím.",
    "Děkuji za váš čas.\nAlex Preview",
  ]),
];

export const previewCoverLetters: CoverLetter[] = [
  {
    id: "00000000-0000-4000-8000-0000000c0001",
    title: "Lumen Labs · AI Product Engineer",
    company: "Lumen Labs",
    role: "AI Product Engineer",
    language: "cs",
    body: [
      "Dobrý den,",
      "rád bych se ucházel o pozici {pozice} ve firmě {firma}. Vaše produkty sleduji delší dobu a líbí se mi, jak dbáte na přístupnost.",
      "Posledních pět let stavím rozhraní v Reactu a TypeScriptu. Starám se o sdílené komponenty, testy a o to, aby se aplikace dobře ovládala z klávesnice.",
      "Ve firmě {firma} bych rád pomohl s designovým systémem a s rychlostí načítání stránek.",
      "Děkuji za váš čas a těším se na případný rozhovor.\nAlex Preview",
    ].join("\n\n"),
    // Lumen Labs in the preview offers, which has no Drive letter, so Dev jobs shows all three letter controls.
    saved_position_id: "00000000-0000-4000-8000-000000000102",
    sent_on: null,
    tags: ["frontend"],
    created_at: "2026-12-10T09:00:00.000Z",
    updated_at: "2026-12-10T09:00:00.000Z",
  },
  {
    id: "00000000-0000-4000-8000-0000000c0002",
    title: "Northwind Labs · Frontend Developer",
    company: "Northwind Labs",
    role: "Frontend Developer",
    language: "en",
    body: [
      "Hello Northwind Labs team,",
      "I would like to join you as Frontend Developer. Your planning tool solves a problem I know from my own projects.",
      "For the last five years I have built React and TypeScript interfaces: shared components, tests and keyboard access come first for me.",
      "At Northwind Labs I would like to help with the editor and with page speed.",
      "Thank you for your time.\nAlex Preview",
    ].join("\n\n"),
    saved_position_id: null,
    sent_on: "2026-11-18",
    tags: [],
    created_at: "2026-11-18T09:00:00.000Z",
    updated_at: "2026-11-18T09:00:00.000Z",
  },
  {
    id: "00000000-0000-4000-8000-0000000c0003",
    title: "Atlas Retail · Fullstack Developer",
    company: "Atlas Retail",
    role: "Fullstack Developer",
    language: "en",
    body: [
      "Dear Atlas Retail team,",
      "I am applying for the Fullstack Developer role. I enjoy work that goes from the database to the screen.",
      "I have built booking and payment flows with Next.js, PostgreSQL and Prisma, including sign-in and e-mail.",
      "Thank you for your time.\nAlex Preview",
    ].join("\n\n"),
    saved_position_id: null,
    sent_on: null,
    tags: ["fullstack"],
    created_at: PREVIEW_USER_TS,
    updated_at: PREVIEW_USER_TS,
  },
  ...previewUniversalLetters,
];

const doc = (id: string) => `https://docs.google.com/document/d/${id}/edit`;

/**
 * The preview's CVs (14 December 2026): Frontend Engineer in English and Czech with the synthetic Alex Example CV,
 * and an English AI-native version that has only its Google Docs reference, so the start view shows too.
 */
export const previewCvVersions: CvVersion[] = [
  { id: "00000000-0000-4000-8000-0000000d0001", role: "Frontend Engineer", language: "en", doc_url: null, content: structuredClone(sampleCvEn), note: "", sort_order: 0, created_at: PREVIEW_USER_TS, updated_at: PREVIEW_USER_TS },
  { id: "00000000-0000-4000-8000-0000000d0002", role: "Frontend Engineer", language: "cs", doc_url: null, content: structuredClone(sampleCvCs), note: "Česká verze s praxí v Praze.", sort_order: 0, created_at: PREVIEW_USER_TS, updated_at: PREVIEW_USER_TS },
  { id: "00000000-0000-4000-8000-0000000d0003", role: "AI-native Software Engineer", language: "en", doc_url: doc("preview-ai-native-en-0000000"), content: null, note: "", sort_order: 1, created_at: PREVIEW_USER_TS, updated_at: PREVIEW_USER_TS },
];
