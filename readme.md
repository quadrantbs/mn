# Monetary Note

Track income, expenses and monthly spending limits in Indonesian rupiah. Attach a receipt from your phone, review the suggested category and compare six months of cash flow.

**[Open Monetary Note](https://quadrantbs.github.io/mn/)** · [Mobile dashboard](docs/mobile.jpg) · [Receipt scanning](docs/receipt.jpg)

![Desktop dashboard with fictional transactions, a monthly budget and spending by category](docs/overview.jpg)

## Record an expense

1. Choose **Add transaction** (**Add** on a phone). Enter a positive amount, a description and the transaction date.
2. Choose **Camera** or **Gallery** to attach a photo. The file picker depends on your device and browser.
3. Review the suggested category. Select a different category or choose **Custom…** to create your own. Enter amounts and dates yourself.
4. Select **Save transaction**. Open the transaction again to edit it, view or remove its photo, or delete the entry.

The overview shows income minus expenses for the selected month. Choose **Set budget** to set that month’s spending limit. Select a bar in **Cash flow** to move between months.

## How receipt suggestions work

The browser compresses one photo per expense into a JPEG up to 1,800 pixels on its longest edge. The input limit is 20 MB. Use a sharp, well-lit photo with readable text.

[Tesseract.js](https://github.com/naptha/tesseract.js) runs in a worker using Indonesian language data. The app downloads the worker, WebAssembly and language files from this site on demand. [Keyword rules](src/ledger.js) match merchant names and items in the recognized text or description. For example, “SPBU” suggests Transport and “kopi” suggests Food & drink.

Suggestions can be wrong. Photos without readable text may yield no match. You can choose the category yourself and save even if scanning is unavailable. The app does not save the recognized text or upload receipt images.

## Storage and older entries

- Transactions, photos and budgets live in IndexedDB in the current browser profile. The theme preference lives in local storage. No account or automatic sync is available. Other devices, profiles and private windows have separate storage.
- Keep your own copies of important receipts. Clearing site data or losing browser storage can remove your records. Avoid saving sensitive documents on shared devices.
- For 2023 data, open the [same address](https://quadrantbs.github.io/mn/) in the original browser. **Review import** appears when compatible entries exist in the old `rows` list. Check each type before importing. The old format had no income flag, so entries default to expenses and amounts use absolute values.
- Import copies valid entries once and leaves `rows` intact. Unreadable or duplicate entries are skipped. Previously imported entries do not return after deletion.
- Under **Transactions**, filter by month, type, category or text. **Export CSV** includes the visible rows and a photo indicator. It excludes images and budgets. Choose **All months** and clear filters for the full list.

## Development

Use Node.js 22.12+ with npm.

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite with the `/mn/` path. For a physical phone, use the HTTPS site above. Camera availability depends on device permissions.

```sh
npm test
npm run build
npx playwright install chromium webkit
npm run test:e2e
```

The tests use fictional transactions and a generated receipt. They cover calculations, classification, migration, local photo persistence, corrections and filtered exports.

The `main` branch holds the React source. GitHub Pages serves the static build from the root of [gh-pages](https://github.com/quadrantbs/mn/tree/gh-pages). The [asset script](scripts/ocr-assets.js) copies the OCR runtime, language data and notices from npm packages during development and builds. The dashboard uses [Manrope](https://github.com/sharanda/manrope) and [Lucide](https://lucide.dev/).
