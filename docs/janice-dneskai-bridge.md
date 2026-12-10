# Janice (Muse) DNESKAi bridge

Janice is the agent the owner calls Muse. The code and the environment variables say Janice; both names mean the same agent.

Each morning Janice researches the biggest AI news and sends one Czech source packet per news item to OwnDashboard. OwnDashboard turns each packet into a finished DNESKAi post: it finds the article's photos, writes the slides and the caption, and renders the slide images. Janice then reads the finished post back through the same endpoint, so the owner can publish it by hand.

OwnDashboard never publishes these posts itself. They stay in review in the DNESKAi workspace.

## Endpoint

`POST /api/marketing/automation`

Headers for every call:

- `Authorization: Bearer <MARKETING_JANICE_SOURCE_TOKEN>`
- `Content-Type: application/json`

The token allows three actions: `source` and `drafts` described here, and `growth`, the daily growth plan reminder (`docs/janice-growth-reminders.md`).

## 1. Send a proposal

```json
{
  "action": "source",
  "packet": {
    "schemaVersion": "marketing-source/1",
    "brand": "dneskai",
    "kind": "article",
    "sourceId": "janice-2026-12-10-example",
    "sourceRevision": "1",
    "contentHash": "<sha256 of canonical content JSON>",
    "canonicalUrl": "https://example.com/news",
    "locale": "cs",
    "observedAt": "2026-12-10T06:30:00.000Z",
    "expiresAt": "2026-12-12T06:30:00.000Z",
    "eligible": true,
    "eligibilityReason": "Morning AI news research by Janice",
    "content": {
      "title": "Czech headline",
      "body": "Czech authored text with verified facts only.",
      "category": "ai-news",
      "difficulty": null,
      "code": null,
      "options": [],
      "answer": null,
      "explanation": null,
      "evidence": [
        {"url": "https://example.com/news", "title": "Primary source", "excerpt": "Short evidence excerpt", "checkedAt": "2026-12-10T06:30:00.000Z"}
      ],
      "image": null
    }
  }
}
```

Answer: `{"id": "<uuid>", "usable": true}`.

Check `src/lib/marketing/contracts.ts` for the exact current `SourcePacket` and evidence schema before changing the payload shape.

Rules that matter for the draft:

- `canonicalUrl` is the article the photos are taken from. Send the page that carries the news photo, not a search result or a homepage.
- `content.title` and `content.body` are the text the post is written from. The article page is read only for its pictures.
- One `sourceId` gives one draft. To correct a proposal after it was sent, send it again under a new `sourceId`.
- A packet with `eligible: false`, or one past its `expiresAt`, gets no draft.

## 2. Read the drafts back

```json
{"action": "drafts"}
```

Optional fields:

- `since`: an ISO date and time. Only packets that arrived at or after it are returned. Without it the last seven days are returned.
- `sourceId`: return only this packet, whatever its age.

At most 50 packets come back, newest first.

Answer:

```json
{
  "drafts": [
    {
      "sourceId": "janice-2026-12-10-example",
      "sourceRevision": "1",
      "status": "ready",
      "reason": null,
      "title": "Czech headline",
      "canonicalUrl": "https://example.com/news",
      "receivedAt": "2026-12-10T07:02:26.016Z",
      "draft": {
        "revisionId": "7f6c1c5e-1d2a-5b3c-8a4d-0123456789ab",
        "title": "Post title",
        "format": "carousel",
        "caption": "Caption text in Czech.\n\n#ai #technologie",
        "hashtags": ["#ai", "#technologie"],
        "slides": [
          {"position": 1, "url": "https://<project>.supabase.co/storage/v1/object/sign/marketing-assets/...jpg?token=...", "width": 1080, "height": 1350, "mimeType": "image/jpeg", "sha256": "<64 hex>", "alt": "What the slide shows"}
        ],
        "slideUrlsExpireAt": "2026-12-11T08:15:00.000Z",
        "updatedAt": "2026-12-10T07:31:12.000Z"
      }
    },
    {
      "sourceId": "janice-2026-12-10-other",
      "sourceRevision": "1",
      "status": "generating",
      "reason": null,
      "title": "Another headline",
      "canonicalUrl": "https://example.com/other",
      "receivedAt": "2026-12-10T07:02:27.100Z",
      "draft": null
    }
  ]
}
```

What the fields mean:

- `status` is one of four values.
  - `received`: the packet is stored and waits for the next scheduler pass. Passes run every five minutes.
  - `generating`: photos are being collected, or the post is being written and rendered.
  - `ready`: the post is finished. `draft` holds it.
  - `failed`: no post will come from this packet. `reason` says why.
- `reason` is a short code. On `failed` it is the cause. On `received` or `generating` it is empty, or it names what the packet waits for.
- `draft.caption` is the complete caption to paste, hashtags included in its last paragraph. `draft.hashtags` lists the same hashtags separately.
- `draft.slides` are the slide images in posting order. Each `url` downloads with a plain GET and no credentials. The links work for 24 hours, until `slideUrlsExpireAt`. Call `drafts` again to get fresh links. `sha256` is the checksum of the file.
- `draft.updatedAt` changes when the owner edits the post in the Design Lab. The newest version is always the one returned.

Common `reason` codes:

| Code | Meaning |
|---|---|
| `copy-validation-failed` | The written text broke the DNESKAi post rules twice. Send the proposal again under a new `sourceId`, with a clearer body. |
| `media-photo-missing` | The article page has no photo good enough for a slide. Send a `canonicalUrl` whose page carries one. |
| `collection-already-covered` | DNESKAi already has a post about this story from the last 14 days. |
| `brief-slot-passed`, `brief-expired`, `topic-expired` | The packet waited too long, for example behind a spending limit, and was closed. |
| `job-budget-exhausted` | Seen on a `generating` packet: 24 generation jobs ran in the last 24 hours. The packet continues when one frees up. |
| `dneskai-daily-generation-budget-exhausted` | The day's spending limit for DNESKAi generation was used up when this post was being written. Send the proposal again the next day under a new `sourceId`. |
| `source-expired`, `source-not-eligible` | The packet expired or was sent with `eligible: false` before a draft was started. |
| `draft-returned`, `draft-skipped`, `draft-superseded` | The owner set the finished post aside in the workspace. |
| `slides-unavailable`, `draft-not-rendered` | The post exists but its images could not be handed over. Try again later. |

Other answers: `401` for a wrong token, `403` for an action the token may not use, `400` for a body that does not match the shapes above, `409` when the drafts could not be read.

## 3. Optional push

When `MARKETING_JANICE_CALLBACK_URL` is set, OwnDashboard sends one POST to that URL each time a draft becomes ready:

```json
{"event": "draft-ready", "draft": { "sourceId": "...", "status": "ready", "draft": { "...": "the same record as in the drafts answer" } }}
```

Headers: `X-Marketing-Timestamp` (Unix seconds) and `X-Marketing-Signature`, the hex HMAC-SHA256 of `timestamp + "." + body` keyed with `MARKETING_JANICE_SOURCE_TOKEN`. The token itself is not sent. Check the signature before trusting the body.

Answer with any 2xx status. Anything else is tried again on later scheduler passes, five times at most. The `drafts` action always returns the same record, so a lost push loses nothing. When the variable is empty, nothing is sent.

## Security

- `MARKETING_JANICE_SOURCE_TOKEN` must be at least 32 characters.
- Set it only in Vercel environment variables and Janice's secure credential store. Never commit it or paste it into chat.
- The token is accepted only by `/api/marketing/automation`, only for the `dneskai` brand, and only for `source`, `drafts` and the read-only `growth`. It cannot save revisions, approve, publish, tick the scheduler or call worker routes.
- `drafts` returns only posts made from packets that came in through `source` for DNESKAi. It never returns devShark content, other DNESKAi posts, accounts, tokens or costs.
- The signed producer, worker, publisher and scheduler secrets cannot call `drafts`.
- Rotating the token means updating Vercel and Janice's credential store together. The callback signature changes with it.

## What happens inside

1. `source` stores the packet in `marketing_sources`.
2. Within five minutes the scheduler's enrichment step (`advanceJaniceDrafts` in `src/lib/marketing/dneskai-janice.ts`) makes an approved news topic for the packet, with the reference `manual:janice:<sourceId>`.
3. The topic bridge stores Janice's title and body as the topic's report and selects it. The media step downloads the photos of the article at `canonicalUrl`. When the night's collection already holds a report for the same URL, that report and its photos are used.
4. The brief is built and a generation job is queued. Generation writes the copy, picks the photos and renders the slides in the carousel studio. One job runs per five-minute pass, so four proposals take about half an hour.
5. The draft is in review. `drafts` now returns it as `ready`, and the callback fires if it is set.

A draft needs a time on the calendar even though it is never published by the pipeline. Janice drafts get a review-only time between 23:00 and 23:59 Prague time, today when 23:00 is at least four hours away and tomorrow otherwise. That time takes no publishing slot. The owner sees the draft at that time in the DNESKAi workspace and gets the usual in-app review reminder for it.

Why nothing publishes: the publishing plan fills its slots only from education topics and from proposed news topics. A Janice topic is an approved news topic without a slot, so the plan never renders, approves or queues it. A draft is published only if the owner approves it in the workspace.

Janice topics that have not reached a draft after three days are closed as `expired`.

## What must be on

The bridge adds no switch of its own and raises no budget. It runs inside what DNESKAi already uses:

- `MARKETING_JANICE_SOURCE_TOKEN` set in Vercel.
- `DNESKAI_TOPICS_ENABLED=true` and `DNESKAI_TOPIC_BRIEFS_ENABLED=true` (the enrichment step), and `MARKETING_DNESKAI_COLLECTION_ENABLED=true` (photo collection).
- `MARKETING_AI_CONSENT=true` (generation).
- A verified @dneskai Instagram account and at least one finished collection run.
- Room in the daily limits: `MARKETING_DNESKAI_DAILY_GENERATION_USD` (default 1.00 USD a day for all DNESKAi generation) and 24 generation jobs in 24 hours. Janice drafts share both with the planned posts.
