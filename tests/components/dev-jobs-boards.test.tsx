// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { JobListing, SavedJobPosition } from "@/lib/types";

// The only network edge is the Supabase client; the board save is an upsert of the saved offer.
const upserts: Record<string, unknown>[] = [];
const toastApi = vi.hoisted(() => ({ ok: vi.fn(), err: vi.fn(), info: vi.fn() }));
vi.mock("@/components/ui/toast", () => ({ useToast: () => toastApi }));

function chain(result: () => { data: unknown; error: unknown }) {
  const link: Record<string, unknown> = {};
  for (const name of ["select", "eq", "in", "is", "not", "ilike", "order", "limit", "gte", "lte", "or"]) link[name] = () => link;
  link.single = () => Promise.resolve(result());
  link.maybeSingle = () => Promise.resolve(result());
  link.then = (resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) => Promise.resolve(result()).then(resolve, reject);
  return link;
}

vi.mock("@/lib/supabase/client", () => ({
  createClient: () => ({
    from: () => ({
      select: () => chain(() => ({ data: [], error: null })),
      upsert: (payload: Record<string, unknown>) => {
        upserts.push(payload);
        return chain(() => ({ data: { id: "saved-1", saved_at: "2026-12-13T10:00:00Z", updated_at: "2026-12-13T10:00:00Z", cover_letter: "", notes: null, ...payload }, error: null }));
      },
    }),
    rpc: () => Promise.resolve({ data: null, error: null }),
  }),
}));

vi.mock("@/components/ui/select", () => ({
  SimpleSelect: ({ value, onValueChange, options, id, "aria-label": label }: {
    value: string; onValueChange: (value: string) => void; options: { value: string; label: string }[]; id?: string; "aria-label"?: string;
  }) => (
    <select id={id} aria-label={label} value={value} onChange={(event) => onValueChange(event.target.value)}>
      {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
    </select>
  ),
}));

import { ConfirmationProvider } from "@/components/ui/confirmation-dialog";
import { TooltipProvider } from "@/components/ui/tooltip";
import { JobsPanel } from "@/components/panels/jobs-panel";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// A synthetic posting that names only React: the board's technology match rates it 100.
const LISTING: JobListing = {
  id: "listing-1", source: "startupjobs", external_id: "x1", title: "React Developer", company: "Synthetic Works",
  url: "https://jobs.example/react-developer", location: "Praha", role: "frontend", remote: false, salary: null,
  tags: ["React"], seniority: null, description: "We build with React.", posted_at: "2026-12-12T10:00:00Z",
  first_seen_at: "2026-12-12T10:00:00Z", last_seen_at: "2026-12-13T10:00:00Z",
};

let container: HTMLDivElement;
let root: Root;

async function settle() {
  for (let turn = 0; turn < 5; turn += 1) await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
}

const buttonByText = (text: string) =>
  [...document.body.querySelectorAll<HTMLButtonElement>("button, [role='tab']")].find((item) => item.textContent?.trim() === text);

beforeEach(() => {
  upserts.length = 0;
  document.documentElement.lang = "en";
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.innerHTML = "";
});

describe("Dev jobs, saving a job board listing", () => {
  it("saves the offer without a chance, because the board's technology match is not one", async () => {
    let saved: SavedJobPosition[] = [];
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    await act(async () => root.render(
      <QueryClientProvider client={client}>
        <ConfirmationProvider>
          <TooltipProvider>
            <JobsPanel
              activated
              onActivate={async () => undefined}
              isPreview
              listings={[LISTING]}
              userStates={[]}
              setUserStates={() => undefined}
              savedPositions={saved}
              setSavedPositions={(next) => { saved = typeof next === "function" ? next(saved) : next; }}
              careerStatus={{ ready: true, failed: false }}
              applications={[]}
              setApplications={() => undefined}
              events={[]}
              lastRun={null}
              userId="u1"
              onOpenLetters={() => undefined}
            />
          </TooltipProvider>
        </ConfirmationProvider>
      </QueryClientProvider>,
    ));
    await act(async () => { buttonByText("Find offers: research, job boards, companies")!.click(); });
    await settle();
    await act(async () => { buttonByText("Job boards")!.click(); });
    await settle();
    const save = buttonByText("Save position");
    expect(save, "Save position").toBeDefined();
    await act(async () => { save!.click(); });
    await settle();
    expect(upserts).toHaveLength(1);
    expect(upserts[0]).toMatchObject({ title: "React Developer", company: "Synthetic Works", listing_id: "listing-1" });
    expect(upserts[0].match_score ?? null).toBeNull();
  });
});
