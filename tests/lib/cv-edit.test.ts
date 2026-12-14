import { describe, expect, it } from "vitest";
import { readCvContent, type CvContent } from "@/lib/cv-content";
import {
  canonicalJson,
  contentEquals,
  copyCvContent,
  cvFieldId,
  cvReducer,
  emptyCvContent,
  fromEditContent,
  newBlock,
  newId,
  newSection,
  normalizeTyped,
  profileIconKey,
  toEditContent,
  type CvEditContent,
  type CvEditExperience,
  type CvEditSkills,
} from "@/lib/cv-edit";
import { SAMPLE_GITHUB_ICON_KEY, SAMPLE_LINKEDIN_ICON_KEY, sampleCvCs, sampleCvEn } from "@/lib/demo/cv-sample";

// Synthetic CVs only.
const edit = (): CvEditContent => toEditContent(sampleCvEn);
const firstJob = (state: CvEditContent) => state.sections[1].blocks[0] as CvEditExperience;
const skills = (state: CvEditContent) => state.sections[3].blocks[0] as CvEditSkills;

describe("edit content", () => {
  it("round-trips both samples exactly", () => {
    expect(fromEditContent(toEditContent(sampleCvEn))).toEqual(sampleCvEn);
    expect(fromEditContent(toEditContent(sampleCvCs))).toEqual(sampleCvCs);
    expect(canonicalJson(fromEditContent(toEditContent(sampleCvCs)))).toBe(canonicalJson(sampleCvCs));
  });

  it("keeps the spacing overrides of a heading and a job through an edit", () => {
    const content = structuredClone(sampleCvCs);
    content.sections[3].style = { ...content.sections[3].style, titleSpaceBeforePt: 13.11, titleLineHeight: 1.072 };
    (content.sections[1].blocks[0] as Extract<(typeof content.sections)[number]["blocks"][number], { type: "experience" }>).style = { bulletSpaceAfterPt: 1 };
    const state = toEditContent(content);
    const moved = cvReducer(state, { type: "moveBullet", blockId: state.sections[1].blocks[0].id, key: (state.sections[1].blocks[0] as CvEditExperience).bullets[0].key, delta: 1 });
    const saved = fromEditContent(moved);
    expect(saved.sections[3].style).toEqual(content.sections[3].style);
    expect(saved.sections[1].blocks[0]).toMatchObject({ style: { bulletSpaceAfterPt: 1 } });
  });

  it("gives bullets and skill groups keys that survive a move", () => {
    const state = edit();
    const [first, second] = firstJob(state).bullets;
    expect(first.key).not.toBe(second.key);
    const moved = cvReducer(state, { type: "moveBullet", blockId: "job-1", key: first.key, delta: 1 });
    expect(firstJob(moved).bullets.map((bullet) => bullet.key).slice(0, 2)).toEqual([second.key, first.key]);
  });

  it("builds the empty template in each language, and it is valid", () => {
    for (const language of ["en", "cs"] as const) {
      const content = emptyCvContent(language);
      expect(readCvContent(content).ok, language).toBe(true);
      expect(content.sections.map((section) => section.title)).toEqual(
        language === "en" ? [null, "EXPERIENCE", "EDUCATION", "SKILLS"] : [null, "ZKUŠENOSTI", "VZDĚLÁNÍ", "ZNALOSTI"],
      );
      expect(content.sections[1].style).toEqual({ titleLineHeight: 1.1 });
      expect(content.sections.map((section) => section.blocks[0].type)).toEqual(["paragraph", "experience", "education", "skills"]);
      expect(content.header).toEqual({ name: "", headline: [], photo: null, email: null, phone: "", location: "", website: null, linkedin: null, github: null });
    }
  });

  it("copies content as an independent document", () => {
    const copied = copyCvContent(sampleCvEn);
    copied.header.name = "Changed";
    expect(sampleCvEn.header.name).toBe("Alex Example");
  });

  it("makes short random ids", () => {
    expect(newId("job")).toMatch(/^job-[0-9a-z]{8}$/);
    expect(newId("job")).not.toBe(newId("job"));
    expect(cvFieldId("sections.2.blocks.0.bullets.3")).toBe("cv-field-sections-2-blocks-0-bullets-3");
  });
});

describe("cvReducer", () => {
  it("sets header text, headline lines and the e-mail", () => {
    let state = edit();
    state = cvReducer(state, { type: "setHeaderText", field: "name", value: "Jordan Sample" });
    state = cvReducer(state, { type: "setHeadline", index: 1, value: "" });
    expect(state.header.headline).toEqual(["Fullstack Engineer |"]);
    state = cvReducer(state, { type: "setHeadline", index: 1, value: "Second" });
    expect(state.header.headline).toEqual(["Fullstack Engineer |", "Second"]);
    state = cvReducer(state, { type: "setEmail", value: "jordan@example.com" });
    expect(state.header.email).toEqual({ text: "jordan@example.com", href: "mailto:jordan@example.com" });
    state = cvReducer(state, { type: "setEmail", value: "" });
    expect(state.header.email).toBeNull();
    expect(state.header.name).toBe("Jordan Sample");
  });

  it("clears the website when both parts are empty, and turns profiles on and off", () => {
    let state = edit();
    state = cvReducer(state, { type: "setLink", field: "website", part: "text", value: "" });
    state = cvReducer(state, { type: "setLink", field: "website", part: "href", value: "" });
    expect(state.header.website).toBeNull();
    state = cvReducer(state, { type: "setLink", field: "website", part: "href", value: "https://example.org/" });
    expect(state.header.website).toEqual({ text: "", href: "https://example.org/" });
    state = cvReducer(state, { type: "setProfile", field: "github", on: false, iconKey: null });
    expect(state.header.github).toBeNull();
    // A part of a profile that is off changes nothing.
    expect(cvReducer(state, { type: "setLink", field: "github", part: "text", value: "x" })).toBe(state);
    state = cvReducer(state, { type: "setProfile", field: "github", on: true, iconKey: SAMPLE_GITHUB_ICON_KEY });
    state = cvReducer(state, { type: "setLink", field: "github", part: "text", value: "github.com/jordan" });
    expect(state.header.github).toEqual({ text: "github.com/jordan", href: "", iconKey: SAMPLE_GITHUB_ICON_KEY });
    state = cvReducer(state, { type: "setPhoto", key: null });
    expect(state.header.photo).toBeNull();
  });

  it("sets and removes a profile's icon, keeping its text and address", () => {
    const uploaded = "00000000-0000-0000-0000-000000000000/00000000-0000-0000-0000-000000000042.png";
    let state = edit();
    const linkedin = state.header.linkedin!;
    state = cvReducer(state, { type: "setProfileIcon", field: "linkedin", key: uploaded });
    expect(state.header.linkedin).toEqual({ ...linkedin, iconKey: uploaded });
    expect(state.header.github?.iconKey).toBe(SAMPLE_GITHUB_ICON_KEY);
    expect(readCvContent(fromEditContent(state)).ok).toBe(true);
    state = cvReducer(state, { type: "setProfileIcon", field: "linkedin", key: null });
    expect(state.header.linkedin).toEqual({ ...linkedin, iconKey: null });
    expect(readCvContent(fromEditContent(state)).ok).toBe(true);
    // A profile that is off stays off.
    state = cvReducer(state, { type: "setProfile", field: "github", on: false, iconKey: null });
    expect(cvReducer(state, { type: "setProfileIcon", field: "github", key: uploaded })).toBe(state);
  });

  it("moves, removes and adds sections, and an empty heading means none", () => {
    let state = edit();
    const ids = state.sections.map((section) => section.id);
    expect(cvReducer(state, { type: "moveSection", sectionId: ids[0], delta: -1 }).sections.map((section) => section.id)).toEqual(ids);
    expect(cvReducer(state, { type: "moveSection", sectionId: ids[3], delta: 1 }).sections.map((section) => section.id)).toEqual(ids);
    state = cvReducer(state, { type: "moveSection", sectionId: ids[3], delta: -1 });
    expect(state.sections.map((section) => section.id)).toEqual([ids[0], ids[1], ids[3], ids[2]]);
    state = cvReducer(state, { type: "removeSection", sectionId: ids[0] });
    state = cvReducer(state, { type: "addSection", section: newSection("skills", "cs") });
    expect(state.sections.at(-1)!.title).toBe("ZNALOSTI");
    state = cvReducer(state, { type: "setSectionTitle", sectionId: ids[1], value: "" });
    expect(state.sections[0].title).toBeNull();
    expect(newSection("paragraph", "en").title).toBeNull();
  });

  it("adds, updates, moves and removes blocks", () => {
    let state = edit();
    const schools = state.sections[2].blocks.map((block) => block.id);
    const school = newBlock("education");
    state = cvReducer(state, { type: "addBlock", sectionId: "education", block: school });
    state = cvReducer(state, { type: "updateBlock", blockId: school.id, patch: { title: "New School", dates: "2020" } });
    expect(state.sections[2].blocks.at(-1)).toMatchObject({ title: "New School", dates: "2020", description: "" });
    state = cvReducer(state, { type: "moveBlock", blockId: school.id, delta: -1 });
    expect(state.sections[2].blocks.map((block) => block.id)).toEqual([...schools.slice(0, -1), school.id, schools.at(-1)]);
    state = cvReducer(state, { type: "removeBlock", blockId: "school-1" });
    expect(state.sections[2].blocks.map((block) => block.id)).toEqual([...schools.slice(1, -1), school.id, schools.at(-1)]);
  });

  it("adds a bullet after an index, updates, moves at the edges and removes the last one", () => {
    let state = edit();
    const keys = firstJob(state).bullets.map((bullet) => bullet.key);
    state = cvReducer(state, { type: "addBullet", blockId: "job-1", after: 0, bullet: { key: "new", text: "" } });
    expect(firstJob(state).bullets.map((bullet) => bullet.key)).toEqual([keys[0], "new", ...keys.slice(1)]);
    state = cvReducer(state, { type: "addBullet", blockId: "job-1", after: 99, bullet: { key: "end", text: "" } });
    expect(firstJob(state).bullets.at(-1)!.key).toBe("end");
    state = cvReducer(state, { type: "updateBullet", blockId: "job-1", key: "new", text: "Typed" });
    expect(firstJob(state).bullets[1].text).toBe("Typed");
    const same = cvReducer(state, { type: "moveBullet", blockId: "job-1", key: keys[0], delta: -1 });
    expect(firstJob(same).bullets.map((bullet) => bullet.key)).toEqual(firstJob(state).bullets.map((bullet) => bullet.key));
    const fresh = edit();
    // Test Kitchen, the fifth job, has a single bullet.
    let single = cvReducer(fresh, { type: "removeBullet", blockId: "job-5", key: (fresh.sections[1].blocks[4] as CvEditExperience).bullets[0].key });
    expect((single.sections[1].blocks[4] as CvEditExperience).bullets).toEqual([]);
    single = cvReducer(single, { type: "addBullet", blockId: "job-5", after: -1, bullet: { key: "only", text: "Back" } });
    expect((single.sections[1].blocks[4] as CvEditExperience).bullets).toEqual([{ key: "only", text: "Back" }]);
  });

  it("adds, updates, moves and removes skill groups", () => {
    let state = edit();
    const keys = skills(state).groups.map((group) => group.key);
    state = cvReducer(state, { type: "addGroup", blockId: "skills-groups", group: { key: "g-new", label: "Design", items: "Figma" } });
    state = cvReducer(state, { type: "updateGroup", blockId: "skills-groups", key: "g-new", patch: { items: "Figma, Sketch" } });
    state = cvReducer(state, { type: "moveGroup", blockId: "skills-groups", key: "g-new", delta: -1 });
    expect(skills(state).groups.map((group) => group.key)).toEqual([...keys.slice(0, -1), "g-new", keys.at(-1)]);
    state = cvReducer(state, { type: "removeGroup", blockId: "skills-groups", key: keys[0] });
    expect(fromEditContent(state).sections[3].blocks[0]).toMatchObject({ groups: expect.arrayContaining([{ label: "Design", items: "Figma, Sketch" }]) });
    expect(skills(state).groups).toHaveLength(keys.length);
  });

  it("replaces everything at once", () => {
    const other = toEditContent(sampleCvCs);
    expect(cvReducer(edit(), { type: "replaceAll", content: other })).toBe(other);
  });
});

describe("normalizeTyped", () => {
  it("removes invisible and control characters, keeps line breaks only where they may be, and composes accents", () => {
    expect(normalizeTyped("Al\u200Bex\u0007 Exa\uFEFFmple")).toBe("Alex Example");
    expect(normalizeTyped("a\tb")).toBe("a b");
    expect(normalizeTyped("one\r\ntwo\n\nthree")).toBe("one two three");
    expect(normalizeTyped("one\r\ntwo", { multiline: true })).toBe("one\ntwo");
    expect(normalizeTyped("line\u2028next", { multiline: true })).toBe("line\nnext");
    expect(normalizeTyped("Křestí")).toBe("Křestí");
    expect(normalizeTyped("no\u00A0break")).toBe("no\u00A0break");
  });
});

describe("profileIconKey and contentEquals", () => {
  it("finds the icon another readable version uses", () => {
    expect(profileIconKey([null, { broken: true }, sampleCvEn], "linkedin")).toBe(SAMPLE_LINKEDIN_ICON_KEY);
    expect(profileIconKey([emptyCvContent("en")], "github")).toBeNull();
  });

  it("compares the printed content whatever the key order", () => {
    const reordered = JSON.parse(canonicalJson(sampleCvEn)) as CvContent;
    expect(contentEquals(reordered, sampleCvEn)).toBe(true);
    const changed = copyCvContent(sampleCvEn);
    changed.header.phone = "1";
    expect(contentEquals(changed, sampleCvEn)).toBe(false);
  });
});
