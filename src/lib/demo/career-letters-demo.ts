import type { CoverLetter } from "@/lib/cover-letters";
import type { CvVersion } from "@/lib/cv-versions";
import { sampleCvCs, sampleCvEn } from "./cv-sample";

/**
 * Synthetic Cover letters and CV versions for `/dev-preview` and `/guest`. Every company, letter and document id is
 * invented; none of it is the owner's. The preview reads and writes these through React Query's cache only, so
 * nothing reaches a database.
 */

const PREVIEW_USER_TS = "2026-12-01T09:00:00.000Z";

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
