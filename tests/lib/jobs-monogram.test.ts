import { describe, expect, it } from "vitest";
import { companyMonogram } from "@/lib/jobs/monogram";

describe("companyMonogram", () => {
  it("takes the first letters of the first two words", () => {
    expect(companyMonogram("Harbour Systems")).toBe("HS");
    expect(companyMonogram("Česká národní banka")).toBe("ČN");
  });
  it("takes two letters of a single word", () => {
    expect(companyMonogram("Clipster")).toBe("CL");
    expect(companyMonogram("n8n")).toBe("N8");
  });
  it("skips words without a letter or digit", () => {
    expect(companyMonogram("LokoTrain – EPH")).toBe("LE");
  });
  it("answers a blank name with a question mark", () => {
    expect(companyMonogram("  ")).toBe("?");
  });
});
