import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  user: { id: "11111111-1111-4111-8111-111111111111" } as { id: string } | null,
  limited: vi.fn(async () => ({ ok: true, retryAfter: 0 })),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user: mocks.user } }) } }) }));
vi.mock("@/lib/rate-limit", () => ({ rateLimit: mocks.limited }));

import { POST } from "@/app/api/design-studio/photos/route";
import { mapPexelsPhoto } from "@/lib/text-carousels/pexels";

const url = "https://own.example/api/design-studio/photos";
const request = (body: unknown, origin = "https://own.example") =>
  new Request(url, { method: "POST", headers: { Origin: origin, "Content-Type": "application/json" }, body: JSON.stringify(body) });

const photo = (id: number, extra: Record<string, unknown> = {}) => ({
  id,
  width: 3000,
  height: 4000,
  url: `https://www.pexels.com/photo/poker-chips-${id}/`,
  photographer: "Jane Doe",
  avg_color: "#2A2B30",
  alt: "Chips on a table",
  src: { original: `https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg`, large2x: "ignored" },
  ...extra,
});

const fetchMock = vi.fn();

beforeEach(() => {
  mocks.user = { id: "11111111-1111-4111-8111-111111111111" };
  mocks.limited.mockResolvedValue({ ok: true, retryAfter: 0 });
  vi.stubEnv("PEXELS_API_KEY", "test-pexels-key");
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("POST /api/design-studio/photos", () => {
  it("rejects another origin and a signed-out caller", async () => {
    expect((await POST(request({ query: "poker" }, "https://evil.example"))).status).toBe(403);
    mocks.user = null;
    expect((await POST(request({ query: "poker" }))).status).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects an empty or overlong query", async () => {
    expect((await POST(request({ query: "  " }))).status).toBe(400);
    expect((await POST(request({ query: "x".repeat(81) }))).status).toBe(400);
  });

  it("reports a missing key without calling Pexels", async () => {
    vi.stubEnv("PEXELS_API_KEY", "");
    expect((await POST(request({ query: "poker" }))).status).toBe(503);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("passes the limiter's refusal on", async () => {
    mocks.limited.mockResolvedValue({ ok: false, retryAfter: 12 });
    const response = await POST(request({ query: "poker" }));
    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("12");
  });

  it("asks Pexels for portrait photos with the key and returns only safe fields", async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify({ photos: [photo(1871508), photo(2, { src: { original: "https://evil.example/x.jpeg" } })], next_page: "https://api.pexels.com/v1/search?page=2" })));
    const response = await POST(request({ query: "poker chips", page: 1 }));
    expect(response.status).toBe(200);
    const [called, init] = fetchMock.mock.calls[0] as [URL, RequestInit];
    expect(called.toString()).toBe("https://api.pexels.com/v1/search?query=poker+chips&page=1&per_page=24&orientation=portrait");
    expect(init.headers).toEqual({ Authorization: "test-pexels-key" });
    const body = await response.json();
    expect(body.hasMore).toBe(true);
    expect(body.photos).toEqual([
      {
        id: 1871508,
        src: "https://images.pexels.com/photos/1871508/pexels-photo-1871508.jpeg",
        thumb: "https://images.pexels.com/photos/1871508/pexels-photo-1871508.jpeg?auto=compress&cs=tinysrgb&w=420",
        page: "https://www.pexels.com/photo/poker-chips-1871508/",
        photographer: "Jane Doe",
        alt: "Chips on a table",
        width: 3000,
        height: 4000,
        color: "#2A2B30",
      },
    ]);
    expect(JSON.stringify(body)).not.toContain("test-pexels-key");
  });

  it("answers 502 when Pexels fails", async () => {
    fetchMock.mockResolvedValue(new Response("nope", { status: 500 }));
    expect((await POST(request({ query: "poker" }))).status).toBe(502);
    fetchMock.mockRejectedValue(new Error("network"));
    expect((await POST(request({ query: "poker" }))).status).toBe(502);
  });
});

describe("mapPexelsPhoto", () => {
  it("drops a photo whose page or file is not on Pexels", () => {
    expect(mapPexelsPhoto(photo(5, { url: "https://evil.example/photo/5" }))).toBeNull();
    expect(mapPexelsPhoto({ id: 5 })).toBeNull();
    expect(mapPexelsPhoto(photo(5, { avg_color: "red", alt: null }))).toMatchObject({ color: "#3a3846", alt: "" });
  });
});
