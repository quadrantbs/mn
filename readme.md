# Monetary Note

Track income, expenses and monthly spending limits in Indonesian rupiah. Attach a receipt from your phone, review the suggested category and compare monthly cash flow.

**[Device app](https://quadrantbs.github.io/mn/)** · **[Cloud app](https://monetary-note-quadrantbs.vercel.app/mn/)** · [Mobile dashboard](docs/mobile.jpg) · [Receipt scanning](docs/receipt.jpg)

![Desktop dashboard with fictional transactions, a monthly budget and spending by category](docs/overview.jpg)

## Choose where to keep your ledger

| Edition | Storage | Assistant |
| --- | --- | --- |
| [GitHub Pages](https://quadrantbs.github.io/mn/) | Device only, in the original browser profile | On-device ledger and history tools, simulated general chat |
| [Vercel](https://monetary-note-quadrantbs.vercel.app/mn/) | Starts on device. Open **Device → Sign in with Google** for a private Supabase ledger. Access is restricted to the owner. | On-device tools plus optional Gemini Free for approved general questions after login |

Both editions include bank imports, receipt scanning, multiple chat sessions and an installable app shell. Browser storage is separate at each address. Existing GitHub Pages records stay at their original address. Signing in does not transfer them. Browser storage on GitHub Pages shares an origin with other sites on the same account. Only use a trusted browser profile and keep your own backups.

### Investigate a change

Open **Assistant**, choose **Kenapa pengeluaran naik?** and send the message. The assistant compares the selected month with the previous one. If spending changed, it examines the category with the largest change in that direction and shows an example transaction. **Sisa anggaran bulan ini?** checks the budget and investigates increases when spending exceeds it. These are comparisons of recorded entries. Missing transactions can skew the result.

Try **Beli bensin 50 ribu** to prepare a draft. **Review draft** opens the normal editor. Only **Save transaction** writes the entry. The assistant has no write or delete tool. Its step list shows which tools ran. **Stop** cancels further work but cannot recall a request already sent.

### Continue a conversation

**Assistant** has one input for financial questions, conversation history and general chat. It shows which service will handle the message before you send it.

- **New chat** starts an independent session. After the first successful reply, its first question becomes the title. Open **Chats** to search titles, switch sessions or delete a conversation after confirmation. Deleting a conversation leaves saved transactions and reminders intact.
- Try **Cari kopi** followed by **Kalau bulan lalu?** to search a previous month, or **Beli kopi 25 ribu dan bensin 50 ribu** to review two drafts separately. **Ingatkan aku bayar listrik setiap tanggal 20 jam 19.30** prepares a reminder. Open **Review reminder** and select **Save notifications** to apply it.
- **Cari riwayat chat kopi** searches original messages in the current chat. **Ringkas riwayat chat** shows the conversation summary. The browser updates a short, extractive summary after each five completed question-and-answer pairs. It keeps the opening topic, recent topics and the latest reusable ledger query. The full transcript remains available. Summaries use no model calls.
- Signed-in users can type **Demo budget** or **Demo compare** to explore a fictional ledger. Only the scenario ID goes to the assistant function.

### Storage and Gemini privacy

Device chats stay in IndexedDB. While signed in, your full transcript, proposed actions and summaries are stored in your private Supabase account. Device chats are never copied into that account automatically. A stale session cannot overwrite a newer revision from another device. Reload the saved version if a conflict occurs.

Ledger tools and history search run on the device. General questions default to a simulation in an unconfigured installation. With live chat enabled, confirm each general message before sending it to Gemini. You can opt in to context per question and expand **Preview context** to review it. This includes up to three recent general exchanges, or a general summary and up to two newer general exchanges. It excludes ledger messages, history search results, demo replies, attachments and private summaries. The model replies in plain text and cannot execute actions.

Both the browser and server screen general messages. Filters can miss sensitive details. Never share personal, sensitive or confidential information. Google may review content under the [Gemini API terms](https://ai.google.dev/gemini-api/terms). Deleting a session cannot recall messages already sent.

### Import a statement

Use **Import statements** to choose up to 12 IDR bank or e-wallet statements, each up to 20 MB. CSV and XLSX files support Indonesian and English headings. In **Match columns**, select a header row and date order, then map a description and either separate debit and credit columns or one amount column. For unsigned amounts, map the direction column too. Each worksheet has a separate mapping. Changing a mapping resets preview edits.

For text PDFs, a transaction needs a date, a description and a signed amount or an explicit DB, DR or CR marker. One supported line is `01 Des 2026 Kopi -Rp 15.000,00`. If the layout is unclear, export CSV or XLSX and match the columns.

Only synthetic fixtures have been tested. Scanned or locked PDFs, multiline entries and other layouts may be incomplete or unreadable. Check the preview against the original. Exact date, description, direction and amount matches, and likely transfers between pockets, start unchecked. Review the selection before importing. Original files stay on the device. Importing into the cloud ledger saves the selected entries online.

### Notifications

Open the bell to turn on a daily reminder at your chosen local time and spending alerts at 80% and 100% of the current month's budget. Preferences and dismissals are separate for each account in this browser. In-app reminders work without browser notification permissions. You can also set one monthly reminder per account on this device. It appears in the app only. In shorter months it falls on the last available day.

Web Push is optional for cloud ledgers on supported devices. Enable it and grant permission to receive alerts when the app is closed. Turn it off and save to unsubscribe. Signing out also tries to unsubscribe. Messages omit amounts and transaction details. Delivery depends on the browser, network and scheduler. A device that changes time zones should save its settings again.

## Record an expense

1. Select **Scan receipt** (**Scan** on a phone), then **Camera** or **Gallery**. Keep the store name, date and total in the frame. The file picker depends on your device and browser.
2. Check the proposed rupiah amount, description, date and category against the receipt. Tap the thumbnail for a larger view. When totals conflict, choose the correct one or type it in. Always check the date if the scanner falls back to today's date.
3. Edit any field, then select **Save transaction** to add the expense and its photo. Closing the form discards the draft.

You can also start with **Add transaction** to enter details manually. Attaching a receipt preserves fields you have already edited. See the [backlog](docs/backlog.md) for planned assistant improvements.

The overview shows income minus expenses for the selected month. Choose **Set budget** to set that month’s spending limit. Swipe or scroll horizontally in **Cash flow**, or use the arrows to browse at least 12 months and all earlier transactions. The rupiah scale stays fixed as you scroll. Select a month to see its activity.

## How receipt suggestions work

The browser compresses one photo per expense into a JPEG up to 1,800 pixels on its longest edge. The input limit is 20 MB. Use a sharp, well-lit photo with readable text.

[Tesseract.js](https://github.com/naptha/tesseract.js) runs in a worker using Indonesian language data. The app downloads the worker, WebAssembly and language files from this site on demand. The [receipt parser](src/receiptFields.js) looks for a merchant in the header, a recognizable transaction date and a labeled total. It prioritizes final amounts over subtotals and avoids cash tendered and change. [Keyword rules](src/ledger.js) match merchant names and items. For example, “SPBU” suggests Transport and “kopi” suggests Food & drink.

Suggestions can be wrong. Photos without readable text may yield no match. You can choose the category yourself and save even if scanning is unavailable. The OCR step neither uploads images nor stores recognized text. Saving a cloud entry uploads its attached photo to private storage.

## Storage and older entries

- In device mode, transactions, photos and budgets live in IndexedDB in the current browser profile. The theme preference lives in local storage. Signing in opens a different ledger without copying device entries. Other devices, profiles and private windows have separate storage.
- Keep your own copies of important receipts. Clearing site data or losing browser storage can remove your records. Avoid saving sensitive documents on shared devices.
- For 2023 data, open the [same address](https://quadrantbs.github.io/mn/) in the original browser. **Review import** appears when compatible entries exist in the old `rows` list. Check each type before importing. The old format had no income flag, so entries default to expenses and amounts use absolute values.
- Import copies valid entries once and leaves `rows` intact. Unreadable or duplicate entries are skipped. Previously imported entries do not return after deletion.
- Under **Transactions**, filter by month, type, category or text. **Export CSV** includes the visible rows and a photo indicator. It excludes images and budgets. Choose **All months** and clear filters for the full list.

## Release builds

- For GitHub Pages, build from a clean checkout with no environment files or cloud variables. Publish only the contents of `dist/` to `gh-pages`, including `.nojekyll`. Keep the base path at `/mn/`.
- For the dedicated Vercel site, build with the public Supabase URL, publishable key and the approved chat flag. Serve the resulting files under `/mn/` and redirect the root there. Allow the exact app URL ending in `/mn/` in Supabase Auth. Keep the assistant origin list restricted to the dedicated site and the local preview. Never include server secrets in the frontend.
- Web Push requires the optional scheduler and separate setup below. In-app notifications work independently.

## Development

Use Node.js 22.13+ with npm.

```sh
npm ci
npm run dev
```

Open the URL printed by Vite with the `/mn/` path. For install and offline tests use `npm run build` followed by `npm run preview` on localhost or HTTPS. The service worker only caches public app files. PDF and OCR support need an initial online load. Cloud data requires a connection.

### App updates

MN checks for a new release on launch, when you return to the app and when the connection comes back. Once the new app files are ready, select **Update now** to reload that tab. Open forms and chats stay in place until you finish. Other tabs can update independently. If you are upgrading from an older version without the update button, reopen MN online once. Keep your site data to preserve device records.

```sh
npm test
npm run build
npx playwright install chromium webkit
npm run test:e2e
```

The tests use fictional transactions and a generated receipt. They cover calculations, classification, migration, local photo persistence, corrections, filtered exports, consent, context filtering, assistant quotas and confirmation of proposed actions. Model responses are simulated.

## Optional backend

Local mode works without any credentials. For the cloud build, use a dedicated HTTPS origin or an isolated localhost port. The device ledger is shared within the browser profile. Sign-in opens the current account’s private ledger without uploading device data. Reload or focus the window to fetch recent cloud changes. Cloud writes require connectivity.

1. Apply the [ledger migration](supabase/migrations/202612130001_monetary_note.sql), [quota migration](supabase/migrations/202612130002_demo_quota.sql), [push migration](supabase/migrations/202612130003_push.sql) and [chat migration](supabase/migrations/202612130004_chats.sql) in order, skipping migrations already applied. Tables, budgets and JPEG receipt paths use owner-based access rules.
2. Configure [Google sign-in](https://supabase.com/docs/guides/auth/social-login/auth-google) with the exact callback and the app redirect ending in `/mn/`. Keep anonymous and non-Google providers disabled. By default, keep the owner-only signup hook and registration closed. Expanding access requires separately configuring Google’s audience, the Supabase signup hook and registration. Use an approved list or an explicitly public Google audience. Verify isolation with two accounts before sharing.
3. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in the ignored `.env.local` file. Rebuild after changes. Keep private keys on the server.
4. The [assistant](supabase/functions/assistant/index.ts) requires JWT verification, `MN_ORIGIN` (exact local origin), optional `MN_WEB_ORIGIN` (exact dedicated production origin), `MN_OWNER_ID`, `GEMINI_MODEL` and `GEMINI_API_KEY`. Supabase provides `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY`. Set `MN_ACCESS_MODE=google` only for approved multiuser access. Otherwise the function restricts Gemini requests to the owner. Keep project billing disabled and confirm the model has a free tier.

Live general chat is off by default. Keep it off unless the development project has billing disabled, the selected model is available on the free tier and the use case meets the provider's terms. The development integration requires `MN_GENERAL_CHAT=enabled` and `GEMINI_MODEL=gemini-3.1-flash-lite` on the function, plus `VITE_MN_GENERAL_CHAT=enabled` at frontend build time. Keep API keys on the server. The feature flags do not check the project's billing status.

Live general chat and the fictional demo share five started questions per account per day, resetting at midnight in Jakarta. The server reserves each model call separately, including failed attempts, up to 15 calls per rolling minute and 450 per Pacific day across all accounts. General chat uses one call per question. The demo uses up to three. Provider limits can still apply. HTTP 429 includes a retry delay. The client does not retry automatically or switch to a paid model. Ledger tools, history and simulated questions use no Gemini quota.

### Optional Web Push delivery

Generate a dedicated VAPID pair with `npx web-push generate-vapid-keys` in a private environment. Set the public half as `VITE_VAPID_PUBLIC_KEY` at build time. Configure `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (a contact URL or mailto address) and a random `MN_PUSH_CRON` secret of at least 32 random bytes on the [notify function](supabase/functions/notify/index.ts). Its scheduler-only bearer token is checked inside the function. Use a separate credential from the database keys.

For [Supabase scheduling](https://supabase.com/docs/guides/functions/schedule-functions), enable Cron and pg_net and put the project URL and the scheduler token into Vault as `mn_project_url` and `mn_push_cron`. Enable the [optional job](supabase/optional/schedule-notify.sql) only after the function and secrets are in place. It checks up to 50 due devices per minute. A claimed alert is sent at most once per device and period, so transient delivery failures may skip a reminder. Expired endpoints are removed. Local tests simulate push transport and OAuth, including two accounts and rate limits. They do not verify live background delivery or change cloud permissions.
