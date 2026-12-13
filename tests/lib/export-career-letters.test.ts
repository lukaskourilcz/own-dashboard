import { beforeEach, describe, expect, it, vi } from "vitest";

// The export reads each table of a scope through the owner's session; only the table names matter here.
const read: string[] = [];
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "owner" } } }) },
    from: (table: string) => {
      read.push(table);
      const rows = table === "cover_letters" ? [{ id: "letter-1", user_id: "owner", title: "Example Studio · Frontend", body: "Synthetic letter." }] : [];
      const chain = { select: () => chain, eq: () => chain, maybeSingle: async () => ({ data: null, error: null }), then: (resolve: (value: unknown) => unknown) => Promise.resolve({ data: rows, error: null }).then(resolve) };
      return chain;
    },
  }),
}));

import { GET } from "@/app/api/export/[scope]/route";

const call = (scope: string, query = "") => GET(new Request(`https://dashboard.example/api/export/${scope}${query}`), { params: Promise.resolve({ scope }) });

beforeEach(() => {
  read.length = 0;
});

describe("Cover letters and CV in the exports", () => {
  it.each(["career", "professional"])("adds both tables at the end of the %s export", async (scope) => {
    const body = await (await call(scope)).json();
    expect(read.slice(-2)).toEqual(["cover_letters", "cv_versions"]);
    expect(Object.keys(body.data).slice(-2)).toEqual(["cover_letters", "cv_versions"]);
    expect(body.data.cover_letters).toHaveLength(1);
  });

  it("offers the letters as CSV in the Career scope", async () => {
    const response = await call("career", "?format=csv&table=cover_letters");
    expect(response.status).toBe(200);
    expect((await response.text()).split("\n")[0]).toBe('"id","user_id","title","body"');
  });

  it("includes them in the full export through the professional part", async () => {
    const body = await (await call("full")).json();
    expect(Object.keys(body.data.professional).slice(-2)).toEqual(["cover_letters", "cv_versions"]);
  });
});
