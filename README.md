# Intersect Field Companion

A BDM-focused field companion for outlet review, visit capture, follow-ups, and historical billing. The app is built with React and Vite, uses Supabase for authenticated online data, and IndexedDB for local visit drafts.

## Run locally

Prerequisites: Node.js 24 or a compatible current LTS release, npm, and access to a configured Supabase project with the required tables and row-level security policies.

1. Install dependencies:

   ```powershell
   npm install
   ```

2. Create a local environment file and set the Supabase project URL and anon key:

   ```powershell
   Copy-Item .env.example .env
   ```

   Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `.env`. Keep service-role or secret keys out of browser environment variables. `SUPABASE_SECRET_KEY` is only for the server-side import script.

3. Start the development server:

   ```powershell
   npm run dev
   ```

   Open the URL Vite prints. A Supabase account with a `profiles` row and the appropriate BDM assignment is required to use protected pages. The app cannot provide a real authenticated demo without project credentials and database setup.

## Deploy to Render

The repository includes `render.yaml` for a Render Static Site. Connect the repository in Render and deploy the Blueprint. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as the prompted build environment values. These are embedded in the browser bundle; never add a Supabase service-role/secret key to Render's static-site environment. The Blueprint publishes `dist` and rewrites client-side routes such as `/visits/new` to `index.html`.

After deployment, test login and direct reloads of `/dashboard`, `/outlets`, and `/visits/new`. Browser geolocation requires a secure context; Render's HTTPS site provides one. Configure the deployed origin in Supabase Auth's allowed redirect URLs before testing sign-in.

## Main BDM workflow

- Dashboard: assigned outlet, daily visit, follow-up, latest billing, and priority summaries.
- Outlets: assigned outlet search, status and town filters, pagination, map, and outlet profiles.
- Visit execution: choose an assigned outlet, capture GPS, complete a checklist, record an action and due date, and check out.
- Weekly beat planner: assign outlets to weekdays in a browser-local plan; stops stay in the order added.
- Offline visit drafts: assigned outlets are cached after a successful online load. Visit information, checklist answers, action, due date, and checkout are saved in IndexedDB. Completed visits sync when online.
- App shell: after the first production load, the service worker caches same-origin app assets for later offline navigation.
- Visit history: inspect visits, checklist responses, GPS evidence, and follow-ups.

## Data preparation

The supplied synthetic CSV files are under `data/raw`. Run `npm run validate:data`, then `npm run normalize:data`. Territory and BDM assignment scripts create review CSVs under `data/processed`. Review proposed assignments before import. `npm run import:data` requires `.env` and a Supabase service key; it can modify the connected database, so inspect its dry-run output and flags before applying.

## Assumptions

- Each BDM has one canonical territory, and the reviewed outlet assignment file maps each outlet to that territory's BDM.
- Outlet status and billing history are signals for visit priority, not a substitute for BDM judgment.
- The outlet type labels in the supplied data select a five-question checklist variant. These initial questions are product assumptions and should be reviewed with BDMs.
- Visit GPS is evidence only. The app stores outlet distance, nearest other assigned outlet, distance margin, and a proximity result (`WITHIN_OUTLET_RADIUS`, `OUTSIDE_OUTLET_RADIUS`, `LOW_GPS_ACCURACY`, `OUTLET_COORDINATES_MISSING`, or `AMBIGUOUS_NEARBY_OUTLET`) while keeping `verification_status` as `NOT_VERIFIED`. GPS proximity cannot prove which neighboring counter the BDM occupied.
- Business dates currently use browser-local time.

## Left out / known limitations

- The weekly beat plan is browser-local and has no shared team calendar, route optimization, or travel-time calculation.
- Proximity thresholds are initial product assumptions (100 m radius and 50 m maximum reported GPS accuracy). These need BDM review and on-site testing. Proximity does not change `verification_status`.
- Apply `migrations/20261229_visit_evidence_and_sync_constraints.sql` in Supabase before deploying the latest visit evidence and idempotent sync code. Review its duplicate preflight queries first; the migration has not been applied to a database by this project.
- Sync uses existence checks plus unique-index-backed upserts for checklist responses and follow-ups. Database migration application and concurrent-client behavior still need staging verification.
- Offline app-shell support begins only after a successful production load; first launch requires a network connection. Offline outlet data is available only after that BDM's outlets have been cached on that browser.
- No production deployment or demo video is included in this repository.

## Next steps

1. Review outlet-type checklist wording with BDMs.
2. Agree on GPS evidence, acceptable accuracy, and same-location outlet handling; then review and apply a database migration.
3. Add database-level idempotency constraints for visit checklist and follow-up sync.
4. Build a weekly beat planner and test the complete visit flow with a staging account.
5. Record the requested walkthrough video and publish a repository/live demo when credentials and deployment are available.

## Checks

```powershell
npm run lint
npm run build
```
