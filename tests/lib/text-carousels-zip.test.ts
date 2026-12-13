import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { crc32 as nodeCrc32 } from "node:zlib";
import { describe, expect, it } from "vitest";
import { crc32, zipStore } from "@/lib/text-carousels/zip";

describe("zipStore", () => {
  const files = [
    { name: "pribeh-01.png", data: new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3]) },
    { name: "pribeh-02.png", data: new TextEncoder().encode("druhý slide") },
  ];

  it("computes the standard CRC-32", () => {
    for (const file of files) expect(crc32(file.data)).toBe(nodeCrc32(file.data));
  });

  it("writes an archive that a standard unzip reads back byte for byte", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "carousel-zip-"));
    try {
      const archive = path.join(dir, "slides.zip");
      writeFileSync(archive, zipStore(files));
      execFileSync("unzip", ["-q", archive, "-d", path.join(dir, "out")]);
      for (const file of files) expect(new Uint8Array(readFileSync(path.join(dir, "out", file.name)))).toEqual(file.data);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("dates the files with the moment given, so unpacked pictures sort by when they were made", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "carousel-zip-"));
    try {
      const archive = path.join(dir, "slides.zip");
      writeFileSync(archive, zipStore(files, new Date(2026, 11, 13, 18, 30, 44)));
      const listing = execFileSync("unzip", ["-l", archive], { encoding: "utf8" });
      expect(listing.match(/12-13-2026 18:30/g)).toHaveLength(2);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("refuses a name that is not ASCII", () => {
    expect(() => zipStore([{ name: "příběh.png", data: new Uint8Array(1) }])).toThrow();
  });
});
