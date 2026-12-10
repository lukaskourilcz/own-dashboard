# Janice (Muse) growth plan reminders

Janice is the agent the owner calls Muse. From 11 to 31 December 2026 the owner follows two 21-day growth plans: his Threads profile @lukaskouril93 and devShark. OwnDashboard holds the daily tasks and the owner ticks them off there. Muse reads the day's tasks from OwnDashboard and reminds him every day (owner request, 10 December 2026).

Muse only reads. She does not tick tasks, post on Threads or Instagram, or reply to anyone for the owner.

## Endpoint

The same endpoint and token as the DNESKAi bridge (`docs/janice-dneskai-bridge.md`):

`POST https://own-dashboard-tau.vercel.app/api/marketing/automation`

- `Authorization: Bearer <MARKETING_JANICE_SOURCE_TOKEN>`
- `Content-Type: application/json`

## Request

```json
{"action": "growth"}
```

Optional fields:

- `date`: a Prague calendar day, `YYYY-MM-DD`. Without it, OwnDashboard uses today in Prague.
- `lang`: `cs` (default) or `en`, the language of the task texts and of `message`.

Anything else in the body is refused with `400`.

## Answer

```json
{
  "date": "2026-12-15",
  "timezone": "Europe/Prague",
  "plan": {"start": "2026-12-11", "end": "2026-12-31", "status": "active", "day": 5, "days": 21},
  "tasksDate": "2026-12-15",
  "tasks": [
    {"id": "threads:2026-12-15:topic", "date": "2026-12-15", "plan": "threads", "account": "@lukaskouril93", "time": "08:00", "title": "...", "detail": "...", "done": false}
  ],
  "missed": [{"id": "...", "date": "2026-12-12", "plan": "devshark", "title": "...", "done": false}],
  "missedCount": 3,
  "progress": {"threads": {"done": 12, "total": 80, "dueDone": 12, "due": 18}, "devshark": {"done": 8, "total": 50, "dueDone": 8, "due": 11}},
  "message": "Plány růstu, den 5 z 21 (úterý 15. prosince). Dnes:\n• 08:00 Threads: ...\nHotovo 0 z 6.\nOdškrtnout: https://own-dashboard-tau.vercel.app/growth",
  "dashboardUrl": "https://own-dashboard-tau.vercel.app/growth"
}
```

- `plan.status` is `upcoming` before 11 December, `active` from 11 to 31 December and `finished` after.
- `tasks` are the day's tasks in working order. Before the start they are the first day's tasks and `tasksDate` is `2026-12-11`. After the end the list is empty.
- `time` is Prague time. A task without a time is a one-off for that day.
- `done` is true when the owner ticked the task in OwnDashboard.
- `missed` lists unticked tasks from earlier days, oldest first, at most 20; `missedCount` is the full number.
- `message` is a ready reminder in the requested language. Muse may send it as it is or write her own from the fields.

Errors: `401` for a wrong token, `403` for a signed secret instead of the token, `400` for a body that does not match, `409` when the ticks could not be read. Try again later on `409`.

## Daily routine

1. **Morning, 07:30 Prague time, every day from 11 to 31 December.** Call `{"action": "growth"}` and send the owner the day's reminder on the channel Muse already uses with him. The first task of a day is at 08:00.
2. **Evening, 21:45 Prague time.** Call it again. If any of the day's tasks still has `done: false`, send a short reminder with only those tasks and the `dashboardUrl`. If everything is done, send nothing.
3. **The day before the start, 10 December, evening.** `status` is `upcoming`; send the first day's tasks once.
4. **From 1 January 2027** `status` is `finished`. Stop the daily reminders. If `missedCount` is above zero, send one last summary.

Keep each reminder short: the tasks with their times, what is still open, and the link. Do not repeat the plan's background.

## Security

- The token stays in Vercel and Muse's credential store. Never put it in a message to the owner.
- `growth` returns only the plan tasks, the owner's ticks and the progress counts. It returns no accounts, tokens, costs or other dashboard data, and it changes nothing.
- The signed producer, worker, publisher and scheduler secrets cannot call `growth`.
