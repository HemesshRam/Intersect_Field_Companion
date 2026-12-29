# AI usage

## Tools used

- OpenAI Codex in ChatGPT: used as a coding assistant to inspect project files, implement React pages and service functions, troubleshoot lint/build output, and draft documentation.

## What AI helped with

- CSV normalization and review-mapping scripts.
- Supabase-backed outlet, dashboard, and visit workflows.
- IndexedDB visit drafts and retry-oriented sync logic.
- Outlet-type-specific visit checklists, proximity evidence, a local weekly beat planner, and service-worker app-shell caching.
- ESLint fixes and README documentation.

## Specific AI error caught

An AI-generated mapping script used `summary.keys()` after creating `summary` with `Object.groupBy()`. `Object.groupBy()` returns an object, not a `Map`, so the script failed with `TypeError: summary.keys is not a function`. Running the script exposed the mistake; the loop was corrected to sort `Object.keys(summary)` and rerun successfully.

## Review practice

AI output was checked against the local source files and command output. Database writes, RLS behavior, GPS verification, and offline sync still require review and testing against a staging Supabase project before production use.
