# Five-minute demo outline

Use a staging account and synthetic data. Do not show `.env`, secret keys, or real customer information.

## 0:00–0:35 — Context

Introduce the BDM-first goal: make outlet visits useful to the BDM while collecting credible, reviewable evidence. State that GPS is recorded as evidence and is never automatically treated as verification.

## 0:35–1:20 — Dashboard and priorities

Sign in as a BDM. Show assigned outlets, visits, follow-ups, billing period, and a priority recommendation. Explain that priority is derived from status, billing trend, and overdue follow-ups.

## 1:20–2:05 — Open one supplied outlet

Open one outlet from the supplied synthetic data. Show its type, town, contact details, payment terms, billing history, and the type-selected visit checklist.

## 2:05–3:20 — Execute a visit

Start a visit, select an assigned outlet and purpose, capture GPS, answer the checklist, record an action only if one was agreed, and check out. Point out the GPS accuracy, outlet distance, proximity status, and `NOT_VERIFIED` label.

## 3:20–4:15 — Offline draft and sync

Show the controlled offline test using a previously loaded production app shell and cached outlets. Save and check out a visit while offline, reconnect once, then show the synchronized visit in history. Explain that database uniqueness indexes protect checklist and follow-up retries.

## 4:15–5:00 — Trade-offs and next work

Show the browser-local weekly beat planner. Deliberately left out: GPS does not claim to identify one counter when nearby outlet pins overlap the reported accuracy. Next work: validate thresholds with BDMs, add shared beat planning/road routing, and test sync under concurrent clients in staging.
