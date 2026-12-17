# Nakamura-Tome Difference Checker（相違点チェッカー）

Things that should be the same but are not, across the manuals, the unit table and quotations, in one
place for Nakamura-Tome staff. Japanese first, English on request.

Checks:

| Check | Source | What it finds |
| --- | --- | --- |
| 取説 英語版と日本語版 | spec master Excel | Rows marked `cf`: the English and Japanese manuals disagree |
| ユニット名の数値 | unit table (Unit name sheet) | Japanese and English names that state a different speed, diameter, stations, kW… |
| ユニット名の型式 | unit table | Japanese and English names that give a different model or part number |
| 英語名の不統一 | unit table | One unit + Japanese name with several English names (content / detail / spelling) |
| 英語名なし | unit table | Units shown on quotations with no English name |

There are no "checked / fixed" statuses: fix the source and upload it again, and the finding is gone.

## How it works

- `worker/index.ts`: Cloudflare Worker. Serves `dist/` and a small password-protected API. The findings live
  in Workers KV (namespace `nt-difference-checker-data`), never in this repo.
- The Excel files are read in the editor's browser (`src/lib/unitTable.ts`, `src/lib/specMaster.ts`,
  `src/lib/values.ts`); only the findings are published.
- Columns are found by header name, as in the quotation macro. The Update page shows where each header was found.

## Passwords (Worker secrets, the same values as Spec Search)

- `VIEW_PASSWORD` (or `SALES_PASSWORD`): opens the site
- `EDITOR_PASSWORD`: also opens the Update page

## Development

```
npm ci
npm test        # unit tests; the real-data tests run only if private/unit.xlsm and private/master.xlsx exist
npm run build
npx wrangler dev   # with a .dev.vars file holding test passwords
```

`private/`, `*.xlsx`, `*.xlsm` and `.dev.vars` are git-ignored: company data must never be committed.

Deploy: every push to `main` runs `.github/workflows/deploy.yml` (needs the repository secrets
`CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`).
