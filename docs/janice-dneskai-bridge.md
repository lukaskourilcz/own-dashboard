# Janice DNESKAi bridge

Janice researches the biggest AI news each morning and submits Czech DNESKAi source packets to OwnDashboard. OwnDashboard keeps owning photos, slide rendering, draft review and publishing.

## Endpoint

`POST /api/marketing/automation`

Headers:

- `Authorization: Bearer <MARKETING_JANICE_SOURCE_TOKEN>`
- `Content-Type: application/json`

Body:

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

Check `src/lib/marketing/contracts.ts` for the exact current `SourcePacket` and evidence schema before changing the payload shape.

## Security

- `MARKETING_JANICE_SOURCE_TOKEN` must be at least 32 characters.
- Set it only in Vercel environment variables and Janice's secure credential store. Never commit it or paste it into chat.
- The token is accepted only by `/api/marketing/automation`, only as the `source` role for the `dneskai` brand. It cannot save revisions, publish, tick the scheduler or call worker routes.
- Rotating the token means updating Vercel and Janice's credential store together.

## Flow

1. Janice researches primary sources in the morning and verifies facts.
2. Janice sends one source packet per selected news item.
3. OwnDashboard stores eligible sources, generation writes copy from the authored source, and the studio renders photos and slides.
4. Drafts stay in review. Nothing publishes without the owner's approval of the exact revision.
