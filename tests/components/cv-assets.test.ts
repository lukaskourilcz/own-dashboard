// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from "vitest";

// The CV's only storage edge: downloads and uploads in the private cv-assets bucket. Synthetic keys only.
const downloads: string[] = [];
const uploads: { key: string; type: string; upsert: boolean }[] = [];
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
          upload: async (key: string, blob: Blob, options: { upsert: boolean }) => {
            uploads.push({ key, type: blob.type, upsert: options.upsert });
            return { error: null };
          },
        };
      },
    },
  }),
}));

const { checkCvPhoto, cvAssetKeys, loadCvAssets, uploadCvPhoto } = await import("@/components/career/cv-pdf/assets");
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
});
