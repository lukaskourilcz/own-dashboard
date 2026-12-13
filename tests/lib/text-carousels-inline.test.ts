import { describe, expect, it } from "vitest";
import { clearMarks, hasFormatting, marksOpenAt, outsideMarks, parseInline, plainText, toggleMark, wrapOpenMarks } from "@/lib/text-carousels/inline";

const styles = (text: string) => parseInline(text).map((run) => [run.text, Object.entries(run.style).filter(([, on]) => on).map(([mark]) => mark).join("+")]);

describe("inline formatting", () => {
  it("reads bold, italic, underline, strike-through and highlight", () => {
    expect(styles("a **b** *c* __d__ ~~e~~ ==f==")).toEqual([
      ["a ", ""],
      ["b", "bold"],
      [" ", ""],
      ["c", "italic"],
      [" ", ""],
      ["d", "underline"],
      [" ", ""],
      ["e", "strike"],
      [" ", ""],
      ["f", "mark"],
    ]);
  });

  it("nests marks and keeps bold apart from italic", () => {
    expect(styles("**tučně *a kurzívou* dál**")).toEqual([
      ["tučně ", "bold"],
      ["a kurzívou", "bold+italic"],
      [" dál", "bold"],
    ]);
    expect(styles("***obojí***")).toEqual([["obojí", "bold+italic"]]);
  });

  it("leaves an unpaired mark and escaped marks as written", () => {
    expect(plainText("5 * 3 = 15")).toBe("5 * 3 = 15");
    expect(plainText("**tučně** a pak **")).toBe("tučně a pak **");
    expect(plainText("\\*\\*není tučně\\*\\*")).toBe("**není tučně**");
    expect(hasFormatting("\\==nic==")).toBe(false);
    expect(hasFormatting("==něco==")).toBe(true);
  });

  it("wraps and unwraps a selection, leaving spaces outside the marks", () => {
    const text = "Jedna dvě tři";
    const bold = toggleMark(text, 5, 10, "bold");
    expect(bold.value).toBe("Jedna **dvě** tři");
    expect(bold.value.slice(bold.start, bold.end)).toBe("dvě");
    const back = toggleMark(bold.value, bold.start, bold.end, "bold");
    expect(back.value).toBe(text);
    expect(toggleMark("**dvě**", 0, 7, "bold").value).toBe("dvě");
  });

  it("does not take bold marks for italic ones", () => {
    const edit = toggleMark("**dvě**", 2, 5, "italic");
    expect(edit.value).toBe("***dvě***");
    expect(styles(edit.value)).toEqual([["dvě", "bold+italic"]]);
  });

  it("inserts an empty pair at the caret", () => {
    const edit = toggleMark("ab", 1, 1, "mark");
    expect(edit.value).toBe("a====b");
    expect(edit.start).toBe(3);
    expect(edit.end).toBe(3);
  });

  it("marks a selection over several paragraphs one paragraph at a time", () => {
    const edit = toggleMark("první\ndruhý\n\ntřetí", 0, 18, "underline");
    expect(edit.value).toBe("__první__\n__druhý__\n\n__třetí__");
    expect(edit.value.split("\n").map(plainText)).toEqual(["první", "druhý", "", "třetí"]);
    expect(toggleMark(edit.value, 0, edit.value.length, "underline").value).toBe("první\ndruhý\n\ntřetí");
  });

  it("clears marks in a selection or in the whole text, keeping escapes", () => {
    expect(clearMarks("**a** ==b== \\*c", 0, 0).value).toBe("a b \\*c");
    expect(clearMarks("**a** ==b==", 6, 11).value).toBe("**a** b");
  });

  it("knows which marks are open where a paragraph is cut", () => {
    const text = "Začátek **tučné věty. Další věta** konec.";
    const [atStart, inside, after] = marksOpenAt(text, [0, text.indexOf("Další"), text.indexOf("konec")]);
    expect(atStart).toEqual([]);
    expect(inside).toEqual(["bold"]);
    expect(after).toEqual([]);
    expect(wrapOpenMarks("Další věta", ["bold", "mark"], [])).toBe("**==Další věta");
    expect(wrapOpenMarks("Začátek **tučné věty.", [], ["bold"])).toBe("Začátek **tučné věty.**");
  });

  it("moves a place inside a mark or an escape to the front of it", () => {
    // Marks at 2, 5, 13 (bold) and 15 (italic), 17 and 19; an escaped star at 8.
    const text = "a **b** \\* c ***d***";
    expect(Array.from({ length: text.length + 1 }, (_, offset) => outsideMarks(text, offset))).toEqual([0, 1, 2, 2, 4, 5, 5, 7, 8, 8, 10, 11, 12, 13, 13, 15, 16, 17, 17, 19, 20]);
    expect(["x__y", "x~~y", "x==y"].map((value) => outsideMarks(value, 2))).toEqual([1, 1, 1]);
    // A single underscore, tilde or equals sign is no mark, and a place past the end stays.
    expect(["a_b", "a~b", "a=b"].map((value) => outsideMarks(value, 2))).toEqual([2, 2, 2]);
    expect(outsideMarks("a**", 9)).toBe(9);
  });
});
