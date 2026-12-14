import { beforeEach, describe, expect, it, vi } from "vitest";
import { sampleCvEn } from "@/lib/demo/cv-sample";

// The only network edge: the Supabase client on `cv_versions`. Each call records its payload and filters.
type Call = { op: string; payload?: unknown; filters: [string, unknown][] };
const calls: Call[] = [];
let result: { data: unknown; error: unknown } = { data: null, error: null };
vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    from: () => {
      const start = (op: string, payload?: unknown) => {
        const call: Call = { op, payload, filters: [] };
        calls.push(call);
        const self: Record<string, unknown> = {};
        self.eq = (column: string, value: unknown) => { call.filters.push([column, value]); return self; };
        self.select = () => self;
        self.single = self.maybeSingle = () => Promise.resolve(result);
        return self;
      };
      return { insert: (payload: unknown) => start("insert", payload), update: (payload: unknown) => start("update", payload) };
    },
  }),
}));

import {
  CvInvalidContent,
  CvSaveConflict,
  createCvVersion,
  saveCvContent,
  cvEditUrl,
  googleDocId,
  groupCvByRole,
  nextSortOrder,
  normalizeDocUrl,
  unusedSettingsCvLinks,
  validateCvForm,
  type CvVersion,
} from "@/lib/cv-versions";

// Synthetic document ids only.
const ID = "preview-frontend-en-000000000";
const version = (fields: Partial<CvVersion> & Pick<CvVersion, "id" | "role" | "language">): CvVersion => ({
  doc_url: `https://docs.google.com/document/d/${ID}/edit`,
  content: null,
  note: "",
  sort_order: 0,
  created_at: "2026-12-13T10:00:00Z",
  updated_at: "2026-12-13T10:00:00Z",
  ...fields,
});

describe("googleDocId", () => {
  it.each([
    `https://docs.google.com/document/d/${ID}/edit`,
    `https://docs.google.com/document/d/${ID}/edit?usp=sharing`,
    `https://docs.google.com/document/d/${ID}/edit#heading=h.1`,
    `https://docs.google.com/document/u/0/d/${ID}/edit`,
    `https://docs.google.com/document/d/${ID}/view`,
    `https://docs.google.com/document/d/${ID}`,
    `  https://docs.google.com/document/d/${ID}/  `,
  ])("reads the id from %s", (link) => {
    expect(googleDocId(link)).toBe(ID);
  });

  it.each([
    `https://drive.google.com/file/d/${ID}/view`,
    `http://docs.google.com/document/d/${ID}/edit`,
    "https://docs.google.com/document/d/short/edit",
    `https://docs.google.com/spreadsheets/d/${ID}/edit`,
    `https://docs.google.com.example.com/document/d/${ID}/edit`,
    `https://user:pass@docs.google.com/document/d/${ID}/edit`,
    "javascript:alert(1)",
    "",
    "docs.google.com/document/d/x",
  ])("refuses %s", (link) => {
    expect(googleDocId(link)).toBeNull();
  });
});

describe("Docs links", () => {
  it("stores the /edit form and opens the original from it", () => {
    const stored = normalizeDocUrl(`https://docs.google.com/document/u/1/d/${ID}/edit?usp=sharing`);
    expect(stored).toBe(`https://docs.google.com/document/d/${ID}/edit`);
    expect(cvEditUrl(stored!)).toBe(`https://docs.google.com/document/d/${ID}/edit`);
    expect(cvEditUrl("https://example.com/cv.pdf")).toBeNull();
    expect(cvEditUrl(null)).toBeNull();
  });
});

describe("groupCvByRole", () => {
  it("folds case and spaces into one role, keeps both languages and shows a missing one as missing", () => {
    const groups = groupCvByRole([
      version({ id: "a", role: "AI-native Software Engineer", language: "en", sort_order: 1 }),
      version({ id: "b", role: "frontend engineer ", language: "cs", sort_order: 0 }),
      version({ id: "c", role: "Frontend Engineer", language: "en", sort_order: 0 }),
    ]);
    expect(groups.map((group) => group.role)).toEqual(["Frontend Engineer", "AI-native Software Engineer"]);
    expect(groups[0].versions.en?.id).toBe("c");
    expect(groups[0].versions.cs?.id).toBe("b");
    expect(groups[1].versions.cs).toBeUndefined();
  });

  it("orders roles with the same sort order by name", () => {
    const groups = groupCvByRole([
      version({ id: "a", role: "Zeta", language: "en" }),
      version({ id: "b", role: "Alpha", language: "en" }),
    ]);
    expect(groups.map((group) => group.role)).toEqual(["Alpha", "Zeta"]);
  });
});

describe("nextSortOrder", () => {
  const versions = [version({ id: "a", role: "Frontend", language: "en", sort_order: 0 }), version({ id: "b", role: "Fullstack", language: "en", sort_order: 3 })];
  it("puts a new role last and the second language of a role in the role's place", () => {
    expect(nextSortOrder([], "Frontend")).toBe(0);
    expect(nextSortOrder(versions, "Backend")).toBe(4);
    expect(nextSortOrder(versions, " fullstack ")).toBe(3);
  });
});

describe("validateCvForm", () => {
  const versions = [version({ id: "a", role: "Frontend", language: "en" })];
  const link = `https://docs.google.com/document/d/${ID}/edit`;
  it("asks for a role, and for a Docs link only when one is given", () => {
    expect(validateCvForm({ role: " ", language: "en", link: "https://example.com", note: "" }, versions)).toEqual({ role: "missing", link: "invalid" });
    expect(validateCvForm({ role: "Backend", language: "en", link: "  ", note: "" }, versions)).toEqual({});
    expect(validateCvForm({ role: "x".repeat(81), language: "en", link, note: "" }, versions).role).toBe("long");
    expect(validateCvForm({ role: "Backend", language: "en", link, note: "x".repeat(501) }, versions).note).toBe("long");
  });

  it("asks to keep the link of a version without content, which holds nothing else", () => {
    expect(validateCvForm({ role: "Backend", language: "en", link: " ", note: "", linkRequired: true }, versions)).toEqual({ link: "missing" });
    expect(validateCvForm({ role: "Backend", language: "en", link, note: "", linkRequired: true }, versions)).toEqual({});
    expect(validateCvForm({ role: "Backend", language: "en", link: "https://example.com", note: "", linkRequired: true }, versions)).toEqual({ link: "invalid" });
  });

  it("refuses a second version of a role in the same language, except the one being edited", () => {
    expect(validateCvForm({ role: "frontend ", language: "en", link, note: "" }, versions).duplicate).toBe("en");
    expect(validateCvForm({ role: "Frontend", language: "cs", link, note: "" }, versions)).toEqual({});
    expect(validateCvForm({ role: "Frontend", language: "en", link, note: "" }, versions, "a")).toEqual({});
  });
});

describe("unusedSettingsCvLinks", () => {
  it("offers the old Settings links that are Docs documents no version uses", () => {
    const other = "preview-frontend-cs-111111111";
    const versions = [version({ id: "a", role: "Frontend", language: "en" })];
    expect(unusedSettingsCvLinks({ en: `https://docs.google.com/document/d/${ID}/edit?usp=sharing`, cs: `https://docs.google.com/document/d/${other}/edit` }, versions))
      .toEqual([{ language: "cs", url: `https://docs.google.com/document/d/${other}/edit` }]);
    expect(unusedSettingsCvLinks({ en: "https://example.com/cv.pdf", cs: "" }, [])).toEqual([]);
  });
});

describe("CV content writes", () => {
  beforeEach(() => {
    calls.length = 0;
    result = { data: { id: "v1", updated_at: "2026-12-14T10:00:01Z" }, error: null };
  });

  it("creates a version with its content and refuses invalid content before any request", async () => {
    await createCvVersion({ role: "Frontend", language: "en", doc_url: null, note: "", sort_order: 0, content: sampleCvEn });
    expect(calls).toEqual([{ op: "insert", payload: { role: "Frontend", language: "en", doc_url: null, note: "", sort_order: 0, content: sampleCvEn }, filters: [] }]);
    await expect(createCvVersion({ role: "Frontend", language: "en", doc_url: null, note: "", sort_order: 0, content: { ...sampleCvEn, schemaVersion: 2 } as never }))
      .rejects.toBeInstanceOf(CvInvalidContent);
    expect(calls).toHaveLength(1);
  });

  it("saves content only while the row has the loaded updated_at, and says when it changed elsewhere", async () => {
    await saveCvContent("v1", sampleCvEn, "2026-12-14T10:00:00Z");
    expect(calls[0]).toEqual({ op: "update", payload: { content: sampleCvEn }, filters: [["id", "v1"], ["updated_at", "2026-12-14T10:00:00Z"]] });
    result = { data: null, error: null };
    await expect(saveCvContent("v1", sampleCvEn, "2026-12-14T09:00:00Z")).rejects.toBeInstanceOf(CvSaveConflict);
    // Save mine over it: no condition on updated_at.
    result = { data: { id: "v1" }, error: null };
    await saveCvContent("v1", sampleCvEn, null);
    expect(calls[2].filters).toEqual([["id", "v1"]]);
    const broken = structuredClone(sampleCvEn);
    broken.header.website!.href = "javascript:alert`1`";
    await expect(saveCvContent("v1", broken, null)).rejects.toBeInstanceOf(CvInvalidContent);
    expect(calls).toHaveLength(3);
  });
});
