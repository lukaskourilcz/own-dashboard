import type { CvContent } from "@/lib/cv-content";
import { SAMPLE_GITHUB_ICON_KEY, SAMPLE_LINKEDIN_ICON_KEY, SAMPLE_OWNER, SAMPLE_PHOTO_KEY } from "@/lib/demo/cv-sample";
import { createClient } from "@/lib/supabase/client";
import type { CvAssets } from "./cv-pdf-document";

/**
 * The CV's photo and header icons: files in the private `cv-assets` bucket under `<owner id>/<uuid>.jpg|png`, turned
 * into `data:` URLs for the PDF and kept for the session. `/dev-preview` never touches storage: its fixed sample keys
 * are drawn in code (a grey box with initials, black circles), and an upload there stays in memory.
 */

export const CV_ASSET_BUCKET = "cv-assets";
export const CV_PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const CV_PHOTO_MAX_BYTES = 10 * 1024 * 1024;
export const CV_PHOTO_MAX_SIDE = 1200;
export const CV_PHOTO_QUALITY = 0.92;
export type CvPhotoError = "photo-type" | "photo-too-big" | "photo-unreadable";

const loaded = new Map<string, Promise<string | null>>();

/** Every storage key the content draws: the photo and the two profile icons. */
export function cvAssetKeys(content: CvContent): string[] {
  const { photo, linkedin, github } = content.header;
  return [photo?.storageKey, linkedin?.iconKey, github?.iconKey].filter((key): key is string => !!key);
}

export type CvAssetKind = "photo" | "linkedin" | "github";

/** Which of the content's pictures a load left out, in header order, so the owner can be told before a download. */
export function missingCvAssets(content: CvContent, missing: readonly string[]): CvAssetKind[] {
  const { photo, linkedin, github } = content.header;
  const slots: [CvAssetKind, string | null | undefined][] = [["photo", photo?.storageKey], ["linkedin", linkedin?.iconKey], ["github", github?.iconKey]];
  return slots.filter(([, key]) => !!key && missing.includes(key)).map(([kind]) => kind);
}

/** Loads what the content needs. A key that fails is left out and reported, so its box stays empty. */
export async function loadCvAssets(content: CvContent, isPreview: boolean): Promise<{ assets: CvAssets; missing: string[] }> {
  const assets: CvAssets = {};
  const missing: string[] = [];
  await Promise.all(
    cvAssetKeys(content).map(async (key) => {
      const url = await assetUrl(key, isPreview);
      if (url) assets[key] = url;
      else missing.push(key);
    }),
  );
  return { assets, missing };
}

function assetUrl(key: string, isPreview: boolean): Promise<string | null> {
  let pending = loaded.get(key);
  if (!pending) {
    pending = (isPreview ? previewAsset(key) : storageAsset(key)).catch(() => null);
    loaded.set(key, pending);
    // A failure is not remembered: the next layout tries again.
    void pending.then((url) => {
      if (!url) loaded.delete(key);
    });
  }
  return pending;
}

async function storageAsset(key: string): Promise<string | null> {
  const { data, error } = await createClient().storage.from(CV_ASSET_BUCKET).download(key);
  if (error || !data) return null;
  return blobToDataUrl(data);
}

async function previewAsset(key: string): Promise<string | null> {
  if (key === SAMPLE_PHOTO_KEY) return drawStandIn(432, 406, (context) => {
    context.fillStyle = "#C9D1D6";
    context.fillRect(0, 0, 432, 406);
    context.fillStyle = "#5F6B73";
    context.font = "600 120px system-ui, sans-serif";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText("AE", 216, 210);
  });
  if (key === SAMPLE_LINKEDIN_ICON_KEY || key === SAMPLE_GITHUB_ICON_KEY) return drawStandIn(64, 64, (context) => {
    context.fillStyle = "#111111";
    context.beginPath();
    context.arc(32, 32, 32, 0, Math.PI * 2);
    context.fill();
  });
  return null;
}

function drawStandIn(width: number, height: number, draw: (context: CanvasRenderingContext2D) => void): Promise<string | null> {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) return Promise.resolve(null);
  draw(context);
  return Promise.resolve(canvas.toDataURL("image/png"));
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error("read-failed"));
    reader.readAsDataURL(blob);
  });
}

/** Checks a chosen photo before any work: the type and the size. */
export function checkCvPhoto(file: Blob): CvPhotoError | null {
  if (!(CV_PHOTO_TYPES as readonly string[]).includes(file.type)) return "photo-type";
  if (file.size > CV_PHOTO_MAX_BYTES) return "photo-too-big";
  return null;
}

/** The photo as it is stored: a JPEG at most 1200 px on its longer side. The crop happens when the PDF draws it. */
async function photoJpeg(file: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error("photo-unreadable");
  });
  try {
    const scale = Math.min(1, CV_PHOTO_MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) throw new Error("photo-unreadable");
    context.fillStyle = "#FFFFFF";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("photo-unreadable"))), "image/jpeg", CV_PHOTO_QUALITY),
    );
  } finally {
    bitmap.close();
  }
}

async function ownerId(): Promise<string> {
  const { data } = await createClient().auth.getSession();
  const id = data.session?.user.id;
  if (!id) throw new Error("not-authenticated");
  return id;
}

/** Stores a new photo and returns its key; in `/dev-preview` it stays in memory. Never overwrites a file. */
export async function uploadCvPhoto(file: Blob, isPreview: boolean): Promise<string> {
  const problem = checkCvPhoto(file);
  if (problem) throw new Error(problem);
  const jpeg = await photoJpeg(file);
  const key = `${isPreview ? SAMPLE_OWNER : await ownerId()}/${globalThis.crypto.randomUUID()}.jpg`;
  if (!isPreview) {
    const { error } = await createClient().storage.from(CV_ASSET_BUCKET).upload(key, jpeg, { contentType: "image/jpeg", upsert: false });
    if (error) throw error;
  }
  loaded.set(key, blobToDataUrl(jpeg));
  return key;
}
