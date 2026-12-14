// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The CV's only storage edge: downloads and uploads in the private cv-assets bucket. Synthetic keys only.
const downloads: string[] = [];
const uploads: { key: string; type: string; contentType: string; upsert: boolean }[] = [];
let failKeys = new Set<string>();

vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    auth: { getSession: async () => ({ data: { session: { user: { id: "11111111-1111-1111-1111-111111111111" } } } }) },
    storage: {
      from: (bucket: string) => {
        expect(bucket).toBe("cv-assets");
        return {
          download: async (key: string) => {
            downloads.push(key);
            return failKeys.has(key) ? { data: null, error: new Error("not found") } : { data: new Blob(["img"], { type: "image/png" }), error: null };
          },
          upload: async (key: string, blob: Blob, options: { contentType: string; upsert: boolean }) => {
            uploads.push({ key, type: blob.type, contentType: options.contentType, upsert: options.upsert });
            return { error: null };
          },
        };
      },
    },
  }),
}));

const { checkCvIcon, checkCvPhoto, cvAssetKeys, loadCvAssets, uploadCvIcon, uploadCvPhoto } = await import("@/components/career/cv-pdf/assets");
const { sampleCvEn, SAMPLE_PHOTO_KEY, SAMPLE_LINKEDIN_ICON_KEY, SAMPLE_GITHUB_ICON_KEY } = await import("@/lib/demo/cv-sample");

const key = (n: number) => `11111111-1111-1111-1111-111111111111/00000000-0000-0000-0000-00000000010${n}.png`;

beforeEach(() => {
  downloads.length = 0;
  uploads.length = 0;
  failKeys = new Set();
});

describe("CV assets", () => {
  it("lists the photo and both icons", () => {
    expect(cvAssetKeys(sampleCvEn)).toEqual([SAMPLE_PHOTO_KEY, SAMPLE_LINKEDIN_ICON_KEY, SAMPLE_GITHUB_ICON_KEY]);
    const bare = structuredClone(sampleCvEn);
    bare.header.photo = null;
    bare.header.github = null;
    expect(cvAssetKeys(bare)).toEqual([SAMPLE_LINKEDIN_ICON_KEY]);
  });

  it("downloads each key once as a data URL and reports one that fails, trying it again next time", async () => {
    const content = structuredClone(sampleCvEn);
    content.header.photo = { storageKey: key(1) };
    content.header.linkedin!.iconKey = key(2);
    content.header.github!.iconKey = key(3);
    failKeys = new Set([key(3)]);
    const first = await loadCvAssets(content, false);
    expect(Object.keys(first.assets).sort()).toEqual([key(1), key(2)]);
    expect(first.assets[key(1)]).toMatch(/^data:image\/png;base64,/);
    expect(first.missing).toEqual([key(3)]);
    failKeys = new Set();
    const second = await loadCvAssets(content, false);
    expect(second.missing).toEqual([]);
    expect(downloads.filter((entry) => entry === key(1))).toHaveLength(1);
    expect(downloads.filter((entry) => entry === key(3))).toHaveLength(2);
  });

  it("never reaches storage in the preview", async () => {
    await loadCvAssets(sampleCvEn, true);
    expect(downloads).toEqual([]);
  });

  it("refuses a photo of the wrong type or over 10 MB before any upload", async () => {
    expect(checkCvPhoto(new Blob(["x"], { type: "image/gif" }))).toBe("photo-type");
    expect(checkCvPhoto({ type: "image/jpeg", size: 10 * 1024 * 1024 + 1 } as Blob)).toBe("photo-too-big");
    expect(checkCvPhoto(new Blob(["x"], { type: "image/webp" }))).toBeNull();
    await expect(uploadCvPhoto(new Blob(["x"], { type: "image/gif" }), false)).rejects.toThrow("photo-type");
    expect(uploads).toEqual([]);
  });

  it("takes an icon as PNG, JPEG or WebP up to 2 MB and refuses anything else before any upload", async () => {
    for (const type of ["image/png", "image/jpeg", "image/webp"]) expect(checkCvIcon(new Blob(["x"], { type }))).toBeNull();
    for (const type of ["image/gif", "image/svg+xml", "image/avif", "application/pdf", ""]) expect(checkCvIcon(new Blob(["x"], { type }))).toBe("icon-type");
    expect(checkCvIcon({ type: "image/png", size: 2 * 1024 * 1024 } as Blob)).toBeNull();
    expect(checkCvIcon({ type: "image/png", size: 2 * 1024 * 1024 + 1 } as Blob)).toBe("icon-too-big");
    await expect(uploadCvIcon(new Blob(["<svg/>"], { type: "image/svg+xml" }), false)).rejects.toThrow("icon-type");
    await expect(uploadCvIcon({ type: "image/webp", size: 3 * 1024 * 1024 } as Blob, false)).rejects.toThrow("icon-too-big");
    expect(uploads).toEqual([]);
  });

  describe("an icon upload", () => {
    type Drawn = { canvas: { width: number; height: number }; filled: boolean; drawn: number[] | null; exported: { type?: string; quality?: unknown } | null };
    let drawn: Drawn[];
    let bitmap: { width: number; height: number } | null;

    beforeEach(() => {
      drawn = [];
      bitmap = { width: 1024, height: 512 };
      vi.stubGlobal("createImageBitmap", async () => {
        if (!bitmap) throw new Error("not an image");
        return { ...bitmap, close: () => {} };
      });
      vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (this: HTMLCanvasElement) {
        const record: Drawn = { canvas: this, filled: false, drawn: null, exported: null };
        drawn.push(record);
        return {
          set fillStyle(_value: string) {},
          set imageSmoothingQuality(_value: string) {},
          fillRect: () => { record.filled = true; },
          drawImage: (_image: unknown, x: number, y: number, w: number, h: number) => { record.drawn = [x, y, w, h]; },
        } as unknown as CanvasRenderingContext2D;
      } as never);
      vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(function (callback: BlobCallback, type?: string, quality?: unknown) {
        drawn.at(-1)!.exported = { type, quality };
        callback(new Blob(["png"], { type: type ?? "image/png" }));
      });
    });

    afterEach(() => {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    });

    it("draws it at most 256 px on its longer side without a background, stores a PNG under the owner and never overwrites", async () => {
      const key = await uploadCvIcon(new Blob(["x"], { type: "image/webp" }), false);
      expect(key).toMatch(/^11111111-1111-1111-1111-111111111111\/[0-9a-f-]{36}\.png$/);
      expect(drawn).toHaveLength(1);
      expect(drawn[0]).toMatchObject({ canvas: { width: 256, height: 128 }, filled: false, drawn: [0, 0, 256, 128], exported: { type: "image/png" } });
      expect(uploads).toEqual([{ key, type: "image/png", contentType: "image/png", upsert: false }]);
      // The uploaded icon is drawn at once, without a download.
      const content = structuredClone(sampleCvEn);
      content.header.linkedin!.iconKey = key;
      const loaded = await loadCvAssets(content, false);
      expect(loaded.assets[key]).toMatch(/^data:image\/png;base64,/);
      expect(downloads).not.toContain(key);
    });

    it("never draws a small icon larger, and keeps it in memory in the preview", async () => {
      bitmap = { width: 48, height: 40 };
      const key = await uploadCvIcon(new Blob(["x"], { type: "image/png" }), true);
      expect(drawn[0]).toMatchObject({ canvas: { width: 48, height: 40 }, filled: false, drawn: [0, 0, 48, 40] });
      expect(uploads).toEqual([]);
      const content = structuredClone(sampleCvEn);
      content.header.github!.iconKey = key;
      expect((await loadCvAssets(content, true)).assets[key]).toMatch(/^data:image\/png;base64,/);
    });

    it("says a picture the browser cannot read is unreadable", async () => {
      bitmap = null;
      await expect(uploadCvIcon(new Blob(["x"], { type: "image/png" }), false)).rejects.toThrow("icon-unreadable");
      expect(uploads).toEqual([]);
    });

    it("still fills a photo white, because a JPEG has no transparency", async () => {
      await uploadCvPhoto(new Blob(["x"], { type: "image/png" }), false);
      expect(drawn[0]).toMatchObject({ filled: true, exported: { type: "image/jpeg", quality: 0.92 } });
      expect(uploads[0]).toMatchObject({ contentType: "image/jpeg", upsert: false });
    });
  });
});
