# Ricotta Orders

Restaurant orders, suppliers, items, units, Records, Rozh's Admin tab and Ricotta Assistant chat. The static web app supports English, Kurdish and Arabic. GitHub Pages serves the app; Supabase runs the database and the `api` and `send-push` Edge Functions.

## Data and sign-in

Two named accounts use server-verified PINs. Only Rozh changes a PIN, hers or Yunis's, in Admin › PINs: the server checks her current PIN first (wrong tries count like wrong sign-ins), refuses weak PINs and the other account's PIN, and signs that account out everywhere except the device making the change. There is no secret code. Wrong PINs lock sign-in for a while, but a trusted device (one that signed in and was used in the last 30 days, `trustedDevicePrint` in `api/index.ts`) has its own count, so wrong tries elsewhere never lock out the kitchen's own phones. Browser requests use revocable session tokens. Database tables and internal helpers are restricted to `service_role`; never put that key in the browser or commit it.

**Yunis's roles** (`app_accounts.roles`): Rozh always has everything. For Yunis, `null` is the standard set (everything); Admin › Access saves an explicit list once Rozh changes it. The roles are `order`, `recipes`, `history`, `manage`, `catalog`, `record`, `assistant`, `send`, `exports`, `notify`, `receipts` and `transfers` (`ROLES` in `api/index.ts`). The api checks them on every request (`can()` in `api/index.ts`) and answers 403 without the role; bootstrap sends the screens (`views`) and `roles`, and the app hides what he can't use. A change shows up on his phone at its next refresh, without signing in again.

History has one **wipe day every 60 days** (`app_wipe.next_wipe`): on that day, `ricotta-monthly-history` deletes orders, Records, Ricotta Assistant's test orders and saved Ricotta Assistant chats older than 60 days, so 60 to 120 days are kept. The app warns from 2 days before, on History, on Record and in a message from Ricotta Assistant. Finished months keep their summary, and the daily cleanup catches up after downtime. PINs, the catalog and reminder settings are kept.

Orders retry with stable IDs. Each pending order has its own local storage entry so tabs cannot overwrite one shared queue. Settings shows the pending count, Retry sync and Export copy. Export a previous month's unsynced order before clearing browser storage: it cannot be written into a later month's history. An order whose save the server refuses can be dropped with Clear order (Undo brings it back). A phone whose clock runs ahead still saves: the server uses its own time for an order dated in the future.

The cloud reader (`api/rr-reader.ts`) reads Ricotta Restaurant every few minutes. It never deletes saved receipts because one read came back short: a receipt missing from a month is removed only when a few are missing, or when the next full read is missing the same ones too (`app_rr_invoice_months`). Reports and Ricotta Assistant say when a month is partly read or only as of an earlier read. A USD receipt without its own dollar rate is worked out at the newest recorded rate and marked as an estimate.

Scheduled jobs (pg_cron): `ricotta-reminder-tick` every minute (reminders, Ricotta Assistant's messages, weather), `ricotta-daily-cleanup` (expired sessions, old attempts, alerts, inbox), `ricotta-monthly-history` (the monthly cut) and `ricotta-cron-history` (keeps a week of pg_cron run history). The reminder tick reads its secret from Supabase Vault (`ricotta_cron_secret`), never from the job's text.

## The kitchen

Unfinished orders sync between devices signed in to the same account. Quantities are saved locally before syncing. Edits to different items merge; two different edits to the same item require choosing which quantity to keep. Rozh and Yunis have separate drafts. Visible devices check about every eight seconds and on returning to the app. The WhatsApp send queue stays on the device where it was started.

- **Kitchen streak** (`kitchen.js`, `app_streak`): every Baghdad day with a sent order adds a day for the whole kitchen. Ricotta Assistant can bring a broken streak back within 7 days (`recover_streak`). Undoing the day's only order takes the day back.
- **Report card**: at the top of History, computed from this month's orders, with an Excel file and a PDF.
- **Exports** (`exports.js`): Excel and PDF of items and suppliers with this month's order counts (`reports/catalog`), the month's report and a sent order as a PDF. Files carry the Ricotta header; Excel cells are written as text, never formulas. PDFs open in a sheet with a Done button, so a phone always has a way back.
- **Weather**: the reminder tick keeps Erbil's weather from Open-Meteo in `app_weather` for Ricotta Assistant's morning messages.
- Pinned items (`app_accounts.pins`), item notes (`app_items.note`, sent in the WhatsApp message) and, for Rozh, Undo for 15 minutes after an order is saved (older ones with her PIN).
- Ricotta Assistant's chat history is one list for both people, each chat marked with who started it; both can open and delete any chat (or all), and each only continues their own.
- **App icon badge**: late suppliers (Home Screen app; on iPhone with notifications on).
- **Month archive** (`app_month_summaries`): when a month ends, `app_internal_monthly_cleanup` keeps its summary (orders, days, top items, suppliers, who sent). History › Past months.
- **Friday summary**: Ricotta Assistant's short weekly recap on Friday evening.
- **Settings** (`features.js`): saved per account on the server (`app_accounts.settings`, `PUT settings`), so they follow the account to every phone; notifications stay per phone (one switch: Ricotta Assistant's messages and supplier reminders). Sections: Notifications, Ordering, Ricotta Assistant, Look. Interactive tables are off by default. There is no daily reminder.
- **Ricotta Assistant's AIs**: Admin › Ricotta Assistant has an on/off switch per AI (`app_ai_switches`); one that is off is skipped.
- **Food and Expenses** (`app_suppliers.buys`, `app_items.kind`): Order has two tabs, Food and Expenses (tea, paper cups, towels, tissues). Pull down on Order in the Home Screen app (or tap the switch at the top) to go to the other tab; the pull also refreshes the app. Each supplier says what we buy from them (Food, Expenses or Both) and is offered only for those items; an item is food or an expense, both using the Units list. Expenses has the white summary card, Food the green one. One Send sends what is picked in both. Everything older is food.
- **Order helpers** (`order-tools-plus.js`): the usual order for a weekday and swipe for the usual. A tap on + counts only when the finger lifts without moving, so a page swipe never adds an item. Hold a supplier's tab to pin it first (`settings.pinnedSuppliers`) or edit it.
- **Ricotta Assistant tab** (`rico-plus.js`): a quiet first screen (its latest message and the shortcuts), the morning briefing, receipts answered on the phone, What Ricotta Assistant remembers (`app_rico_rules`, in the header), and its sheet on Order. Ricotta Assistant itself is the Spark; `rico-<mood>.png` are its notification pictures (Android shows them; an iPhone Home Screen app always shows the app icon).
- **Reports** (`month-report.js`, `charts.js`, `reports-plus.js`): the monthly report, past months, comparing two, the app's charts, trends, a past month as PDF, and the tour.
- **Camera** (`camera.js`): one camera for order codes, receipts and barcodes, its zoom, the code reader and the receipt finder.
- **Restore** (`app_backups`): a daily copy on the server, kept 7 days. Admin, Restore brings back only what is gone, after Rozh's PIN.
- **Rico's analysis** (`rico-analysis.ts`): `analyze_data` groups, compares and charts orders, invoices and transfers; `stock_forecast` says how many days the stock lasts; `kitchen_check` lists what needs a look, with the money. What it looked up in a chat is remembered for 2 days (`rico-lookups.ts`, `app_rico_lookups`), and it ends with next questions as buttons.
- **Ricotta Assistant's letter and the daily check**: on the 1st, a letter from the finished month's summary; each morning a quiet line for Rozh in Ricotta Assistant's messages (no notification).
- On phones the WhatsApp buttons open the WhatsApp app directly (`whatsapp://send`); computers use `wa.me`.

The Lab (`lab/`, see its README) runs the real app on sample data for trying these without touching the kitchen.

- **Ricotta Assistant's orders (test)** (`send_test_order` in `assistant.ts`, `app_rico_orders`): when Rozh asks ("Ricotta Assistant, order from the bakery"), Ricotta Assistant builds each supplier's order (usual amounts from recent orders, plus any she names) and sends it at once over the WhatsApp Cloud API. While testing, every message goes only to her own number. The orders are kept apart from the kitchen's (not in History, the report or the streak) and listed under History › Ricotta Assistant's orders (`GET rico/orders`, Rozh only). The token, sending number and her number are Supabase Edge Function secrets (`WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID`, `WHATSAPP_TEST_TO`) that the app never sees. Messages are plain text, so she messages the test number once a day (WhatsApp's 24-hour window). At most 20 an hour.
- **WhatsApp review copies (owner only):** After the migration and both Edge Functions are deployed, the optional server flag `WHATSAPP_OWNER_REVIEW_ENABLED=true` allows this path to use the same private test recipient. Rozh can type **Send this order** in Ricotta Assistant to request a copy of the exact synchronized Order draft. For an existing recurring prepared order, **Ricotta Assistant → Scheduled Tasks → Send a copy to my WhatsApp** is a separate opt-in; pause or edit the schedule to remove that opt-in. Each message contains one supplier's forwardable text, but the only WhatsApp recipient is the server-configured `WHATSAPP_TEST_TO`. Rozh reviews and forwards it manually. No review copy clears the draft or records a supplier order. Provider acceptance isn't a delivery or forwarding receipt. Plain-text sends need an open 24-hour WhatsApp chat; after a rejected or uncertain delivery, check Ricotta Assistant's notice and your WhatsApp instead of assuming it went out. Deploy off first and verify the sender and allowlisted review number in Meta before activating; no supplier number is used or needed.

## Simple workspace

The tab bar holds the first four screens of Order, History, Manage, Records and Admin that the person may open. With four or fewer there is no More (Yunis's standard set is Order, History, Manage and Records); with more, the rest are under More on phones and listed in the desktop sidebar. Ricotta Assistant is the Ricotta Assistant button in the top bar and Settings is in the account sheet. On phones the pages swipe like the Home Screen (the next page follows the finger and carries on at its speed), the tab bar shrinks to icons while scrolling down, and a round button beside it goes back to the top. Items and Suppliers are interactive tables: tap a column to sort, filter with the chips, choose the columns, and tap a row for its details and actions. The search button in each heading (or ⌘K / Ctrl+K) searches items (with − and + in place), suppliers (with Call and WhatsApp), this month's orders (by item, supplier, person or day, such as "24/10"), units, Ricotta Assistant's chats, screens, actions and switches, best match first; it understands "tomato 5", has All, Items, Suppliers, Orders and Actions, remembers what was opened lately, and offers Ask Ricotta Assistant for anything it cannot answer. Press ? for the other keyboard shortcuts. Order keeps its large summary, then Ricotta Assistant suggests and Clear order (with Undo), shown directly. Import Excel / CSV is next to Add item. Transfers (`transfers.js`) moves stock between Ricotta Restaurant's storages: a person writes or approves each transfer, Ricotta Assistant checks the live stock on Ricotta Restaurant's page right before moving, and every transfer is kept in History. English aliases remain searchable and editable without adding lines to item lists. The web app is green with light, dark or system appearance; the Mac app also offers the Ricotta, Shayda Cosmetic, Shayda Beauty, Glass and Deep Blue themes (`MAC_THEMES` in `sounds.js`). Quantity taps and the order-sent chime have switches in Settings › Order sounds. Endless decorations (the Online dot, the only pulsing dot; the streak flame; the Transfers tape; Ricotta Assistant's face) run only on the screen that shows them, pause while the app is out of sight or the battery is low and not charging (where the browser tells), and stop with Reduce Motion. Themes, weather effects, seasonal surprises and Face ID have been removed; PIN sign-in stays protected by Cloudflare, which checks and continues by itself (Try Again appears only if it fails).

## Admin

Rozh's Admin opens with one plain sentence (everything is working, or what needs her, each with one button), today's numbers, then every page as a row under People, Ricotta Assistant and Ricotta Restaurant, and The app; each page says in one line what it is for. **Problems**: errors on any phone (crashes, failed promises, console errors, server errors) and Settings › Report a Problem arrive quietly through `POST problems` (`reports.js`; at most 10 per call and 20 a minute, sizes checked by the api and again by `app_problem_reports`), grouped by problem with the phones and app versions. **Security**: sign-ins, wrong PINs, locks (with Unlock), new phones (Rozh also gets a notification), PIN and role changes (`app_security_events`, 90 days). **Health Check**: the server, database space, the four jobs, notifications, problems and wrong PINs in plain words. **Access**: Yunis's roles. **PINs**, **Devices**, **Time in the app** (`app_usage_time`, per person and phone, daily, weekly or monthly with the average per day; never deleted, not even at sign-out), **Ricotta Assistant** (this month's use; Ricotta Assistant's AI: Claude Haiku 5.5 first, then the free Gemini and Groq, each with its last state, replies and tokens; no bill or cost is guessed; the AI keys are never typed into or shown by the app: they are set on the server only, as Supabase Edge Function secrets (`ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, `GROQ_API_KEY`) or in the locked `app_secrets` table; last states in `app_ai_status`) and **Catalog check-up** (items without a supplier or unit, unavailable, or not ordered in 30 days, from `app_items.last_ordered_at`).

The sign-in is a kitchen table seen from above (`login-art.js`, small drawings, one per corner): at the top of a phone, and the whole screen on a computer with the sign-in as a card on it. It ships with the app, so it shows offline.

**Finding things** (`supabase/functions/_shared/app-map.js`): one list of every tab, page, setting and common action, named in English, Kurdish and Arabic, with who can use it and how to open it. Ricotta Assistant's `find_in_app` searches it for the asking account only, and `open_screen` with a `place` shows a button that opens it (Settings scrolls to the row and lights it). A new screen or setting gets an entry there; `scripts/app-map-smoke.mjs` checks every entry points at something real.

## Live changes

An open app keeps one request waiting on `GET signals` (`app_signals`, bumped by triggers on the tables): the server answers within about a second of a change (orders, items, suppliers, units, Yunis's access, drafts, sign-ins and sign-outs, remote Refresh or Log Out, the security log, problems, Ricotta Assistant's messages) or after 25 seconds, and the app loads only what changed. Only kinds and counters travel, never data. If it cannot connect, the app checks every 15 to 20 seconds instead; app updates are checked every 15 seconds.

The site is kept out of search engines with `noindex` on every page (a `robots.txt` would only count at the domain's root, which GitHub Pages gives to another repository). `404.html` is the branded page for addresses that don't exist.

## Development and checks

Use Node 24, pnpm 10 and Deno 2. Serve the repository with a static HTTP server; do not open `index.html` as a file.

```sh
pnpm install --frozen-lockfile
pnpm exec playwright install chromium
pnpm run lint
pnpm test
pnpm run test:ui
deno check --node-modules-dir=none --lock=deno.lock --frozen-lockfile supabase/functions/api/index.ts supabase/functions/send-push/index.ts
```

`EDGE_PATH` points the UI tests at an already installed Chromium or Edge instead of Playwright's own download.

Tests use mocked network requests and disposable PGlite/PostgreSQL databases. They do not access restaurant data or the internet. Database tests apply the baseline and every migration, then cover monthly cutoffs, cascading order-line deletion, audit rollback, session revocation, chat ownership, idempotent saves, the kitchen streak, the 15-minute undo and restricted helper permissions.

## Database bootstrap and deployment

`supabase/baseline.sql` is a verified schema-only snapshot of the retained tables/functions. On an **empty Supabase project**, enable `pgcrypto` and `pg_cron`, apply the baseline, then the SQL in `supabase/migrations/` in filename order. Configure the two account rows with privately generated bcrypt PIN hashes and push/AI secrets. Do not use sample credentials in production.

The earlier migration chain mixed removed features with missing live migrations. It has been replaced in the repository by this baseline. Do not replay the baseline on production. On 2026-11-19 the 69 production history rows from before the baseline (20260916063832 to 20261006143307, which have no files) were marked reverted with `supabase migration repair`, after checking that the live public schema equals the baseline plus `supabase/migrations/`; so the production history now lists exactly the files in `supabase/migrations/`, and `supabase db push --dry-run` reports "Remote database is up to date" until a new file is added. Future migrations extend this baseline. Migrations written but not to be applied yet wait in `supabase/pending/`.

On the existing project, apply only the migrations that are not yet in its history (the first one, `simplify_orders_monthly_retention`, dropped the retired feature objects and reset sessions and devices once). Deploy both Edge Functions with JWT verification disabled because they verify their own PIN sessions or cron secret. `send-push` requires `x-cron-secret`; the existing minute tick remains configured. Update `APP_VERSION` whenever deploying browser changes.

## Optional Cloudflare sign-in protection

Turnstile can protect PIN sign-in on the existing GitHub Pages hostname, without buying a domain or moving hosting. It remains disabled until configured. Create a free **Managed** widget for `rozhzero969-hub.github.io`, then set these Supabase Edge Function secrets privately: `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`, and `TURNSTILE_HOSTNAME=rozhzero969-hub.github.io`. Never commit the secret key. Configure both keys together and redeploy the API; partial configuration blocks sign-in safely.

The app requests Cloudflare's script only when enabled. The API verifies each token with Cloudflare and checks its hostname and `ricotta_auth` action before checking credentials. Tokens expire and cannot be reused. `GET /auth/security` exposes only whether protection is required and its public site key. Existing signed-in sessions keep working. This adds bot protection to sign-in; it does not put a Cloudflare firewall in front of Supabase. Test PIN and cancelled checks on the live hostname after activation. Remove both key secrets and redeploy to disable it if recovery is needed.

## Backups and recovery

`scripts/backup-local.sh`, run once a day by a LaunchAgent whenever the Mac is on on Rozh's Mac, saves the kitchen's data (no secrets, PIN hashes, sessions or push keys) to `~/Ricotta Backups` and keeps 30 files. It includes Ahmad's recipe book and minibar picks, and copies the recipe photo files to `~/Ricotta Backups/recipe-photos` (each once, kept after a recipe is deleted). Admin › Restore (the server's daily copy, 7 days) also brings back deleted recipes, ingredients, categories and minibar picks; a restored recipe's photos come back only if their files are still in the `recipe-photos` bucket. Keep encrypted database backups outside the repository and browser. Supabase's backup availability depends on the project's plan; check the dashboard and use an external backup if necessary. Review the retention policy before restoring: normal cleanup immediately removes data from previous months. Restore business backups to a separate project first, verify catalog and current-month order counts, then redeploy functions and revoke restored sessions before switching traffic. `pnpm test` verifies that the schema baseline restores into an empty database; it is not a production-data recovery drill.

## Ordering tools

Supplier cards include WhatsApp and phone links. Quantities have up to three decimal places. The WhatsApp message to a supplier is the same for everyone: a heading, then one line per item (with the item's note, if it has one).

Items can be marked unavailable without deletion and given alternate search names. Items → Import Excel previews a first-sheet `.xlsx` or `.csv` file before saving, with at most 500 rows and a 2 MB file limit. Required column headings are `Name`, `Unit`, and `Supplier`; unit and supplier values must match one existing entry by name or ID. Optional headings are `ID`, `Aliases`, `Available`, and `Note`. Existing items match by ID or a unique name and supplier; omitted optional fields are preserved. Ambiguous or invalid rows must be corrected before importing.

The spreadsheet reader is the official SheetJS Community Edition 0.20.3 standalone build, stored locally in `vendor/` with its Apache 2.0 license. It loads only when importing items from a spreadsheet or reading a stock list in Transfers, and does not execute spreadsheet formulas. Excel and PDF exports don't use it.

## Smart search and Ricotta Assistant aliases

Order, Items, Suppliers, Units, History, Records and long dropdowns use the shared matcher in `supabase/functions/_shared/search.js`. It matches Kurdish/Arabic letter variants, English aliases, plural forms, unordered words and bounded spelling mistakes. Exact matches rank first; numeric values and short food names are not fuzzy matched. English aliases appear beneath the primary Kurdish item name, which remains the name sent to suppliers. Searches have clear buttons and result feedback. Record search searches beyond the first visible page without rebuilding the input.

Ricotta Assistant reads aliases, availability and item notes and can propose changes to these fields. `propose_item_aliases` previews up to 200 alias changes together. Confirmation calls an authenticated, atomic alias-only RPC that preserves all other catalog fields, writes audit events and refuses stale aliases or renamed/deleted items. Repeated confirmation is idempotent. Ricotta Assistant suggestions preserve fractional quantities and skip unavailable items.

The sign-in security check centres the Cloudflare widget and continues automatically after successful verification. PIN validation still happens on the server.

## Security checks and publishing

See [SECURITY.md](SECURITY.md) for the authentication model, permission boundaries, rate limits and hosting limitations. Build the browser-only publishing artifact with `node scripts/build-site.cjs`; configure GitHub Pages to use GitHub Actions. Do not publish the repository root. Publishing waits for the tests: `pages.yml` runs only after **Checks** passed on main, also requires **Security** to have passed for that commit, and builds that exact commit (never a newer, untested one). Main is protected: changes arrive through pull requests whose `smoke` and `audit` checks passed. Security CI audits the Node and Deno dependency locks and scans Git history without logging secret values.

## Loading and performance

`pnpm install --frozen-lockfile` then `node scripts/build-site.cjs` builds minified JavaScript/CSS with content-hashed filenames. Fonts are self-hosted WOFF2 (licenses in `fonts/`); `font-display: optional` avoids late swaps moving controls. Spreadsheet parsing/export and Cloudflare's widget load only when needed. The install icon uses a sized, lazy WebP; notification/PWA icons remain losslessly compressed PNGs.

The loading screen is inline in `index.html`, so it paints on the first frame: solid dark green, a green bar paints the word in, then the dot, "ORDERS" and a filling bar. On a fast start it stays only until the word is painted (about a second), never longer; with reduced motion it lifts at once.

On phones the sign-in page is one light column: the ricotta mark, "Welcome back.", six PIN boxes, the number pad (with a "Clear" key) and the language at the bottom. On computers it has two halves: the green "A calmer kitchen" side and a white side where the PIN is typed on the keyboard, with the language in the top corner. The number pad shows only on touch screens; everywhere else the page says the PIN is typed and signs in by itself after the sixth digit. The green side stays green in dark mode.

Every screen opens with today's date in a small green line, its name and one sentence on what it is for. Cards are white with a hairline edge and no shadow; items on the Order screen are soft grey tiles that turn white with a green edge once picked. On computers the sidebar runs the full height with the ricotta mark at the top and the current screen in a mint highlight. Buttons are round (pills and circles). Every switch (Record's filters, Manage's Items / Suppliers / Units, dark mode, Ricotta Assistant's history) and the phone tab bar can be held and slid: the highlight follows the finger and each part it passes opens as it goes (dark mode waits until you let go). The shared values (surfaces, corner sizes, the switch highlight) are tokens at the top of `style.css`. App text never uses em dashes.

If starting ever fails, the app shows "Ricotta could not open" with Refresh instead of an endless loading screen; if its scripts cannot load at all, a Reload link appears on the loading screen after 15 seconds (it needs no script).

The service worker caches only exact, immutable files from the current build. Opening the app always asks the server for the newest page (a quick "not modified" when nothing changed), so a page saved before an update can never point at files the update replaced; offline, the copy the browser kept is used. It never caches HTML, the live version marker, API replies, sessions or business data. New builds discard obsolete static caches and preserve notification badges. GitHub Pages still controls HTTP cache headers; its short TTL may remain a Lighthouse warning on cold visits.

For repeatable local phone measurements, run `node scripts/performance-browser.cjs dist /tmp/ricotta-performance`. This uses 179 sample items, a mocked API, Slow 4G and 4x CPU throttling; it does not measure production database speed. Run Lighthouse against the published URL for public sign-in metrics. `UI_SITE_DIR=dist` exercises the actual optimized artifact with the UI, order-queue and search smoke scripts.

## Ahmad and the recipe book

Ahmad starts with Recipes only. Rozh always has Recipes, and may grant it to Yunis in Admin > Access. Rozh and anyone with Recipes access can edit the shared book and its separate ingredient list. Every ingredient must link to a restaurant stock item and one of its units; recipes never change stock quantities. Recipes have ordered ingredients and steps, yield and batch scaling, preparation times, notes, drafts, private photos (8 per recipe, compressed on the device), and a cooking view with optional screen wake lock. Concurrent edits use versions and refuse stale writes.

After applying `20261116111626_ahmad_recipes.sql` and deploying both functions, open Admin > Ahmad > PIN to set his first PIN using Rozh's current PIN. No usable initial PIN is shipped or logged. Admin > Access selects Yunis or Ahmad; their permanent tab is Order or Recipes respectively. Ahmad's unrelated settings stay visibly locked, with matching server checks. The private `recipe-photos` storage bucket has no browser access policies; the API returns 15-minute signed image links. Recipes and photos are not included in the old daily business snapshot restore.

## What’s New

When a release changes what people can do or see, add a dated entry to `whats-new.js` in
English, Sorani Kurdish, and Arabic in the same PR. Describe what users can do differently,
not CI or implementation details. Do not announce behavior that is disabled or not shipping.
