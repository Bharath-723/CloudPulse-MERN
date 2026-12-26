# CloudPulse

CloudPulse helps a small engineering team find unusual daily cloud charges and record what happened. Import synthetic INR billing data, compare costs by service, search individual charges, set a monthly budget and investigate spikes.

![Dashboard with four flagged charges](docs/dashboard-c5.png)

[Mobile overview](docs/mobile.png) · [Anomaly explanation](docs/anomalies.png) · [Budget forecast](docs/budgets.png)

## Run locally

Use Node.js 24 LTS and npm. Open a terminal in the extracted cloudpulse directory containing package.json.

```sh
npm ci
npm run demo
```

Open http://127.0.0.1:4000 in a browser. The demo builds the React client and starts Express and a temporary MongoDB 7.0.24 process. First launch needs internet access to download the database binary. If downloads are blocked, set MONGOMS_SYSTEM_BINARY to an installed MongoDB 7.0.24 executable. Stop with Ctrl+C. Demo data resets on restart.

### Persistent storage

Start a local MongoDB service or prepare a dedicated Atlas database user with read/write access to cloudpulse. In PowerShell run the following commands, editing .env before starting if using Atlas.

```powershell
Copy-Item .env.example .env
npm run build
npm start
```

The server uses MONGODB_URI and selects the cloudpulse database. Keep .env private. Persistent mode starts empty. Import sample-data/december.csv and set the December budget to 80000 to reproduce the screenshot. Rebuild after client edits and restart after server edits.

## Two-minute walkthrough

1. In demo mode confirm ₹54,028 in spending, 22 billing days and four active alerts. The month-end estimate is ₹54,028 ÷ 22 × 31 = ₹76,130.36.
2. Import sample-data/spike.csv. The worker-east charge adds ₹1,400 and a fifth alert. Import it again and confirm no double counting.
3. Select Investigate on worker-east, then Resolve. Enter a resolution note. Refresh and open Activity log to confirm the note persisted. In Anomalies filter by Resolved and reopen the incident.
4. In Budgets set the limit to ₹50,000 and check the exceeded warning. Search for worker-east in Cost explorer.
5. Try a copy of spike.csv with a different cost for the same day and resource. Expect a conflict with unchanged totals.

## Dashboard and cost explorer

The month selector controls the dashboard. Use the daily chart's pointer readout or keyboard slider to inspect a date, or expand the list of daily amounts. Gaps indicate unreported dates. Select a service in the legend to highlight its share. Cost explorer and Anomalies support case-insensitive search, provider and service filters, and 25 results per page. Anomalies also offers severity and status filters. Clear filters keeps the selected month. Filters and pages do not affect totals, charts, forecasts or the seven-day detector.

Open **Explain increase** to see the baseline dates, comparison, excess and severity rule. Investigate, resolve and reopen from the separate action button. CSV feedback identifies invalid records and fields without displaying the submitted value.

## Monthly budgets and forecasts

Choose a month in Budgets, including one without charges. Enter a positive INR amount and optionally a whole early-warning percentage from 1 to 99. Clear that field to disable the warning. Warnings appear on the Budgets page and do not send notifications. Priority is actual overspend, exactly at budget, projected overspend, early warning and within budget. Actual usage uses exact comparisons. Projected overspend compares against the rounded month-end amount in paise. For example, one paisa across three observed dates projects to 31/3 paise in a 31-day month, rounded to 10 paise. A 10-paisa budget is therefore not exceeded by that projection. A missing forecast cannot trigger projected overspend.

Let S be the sum of observed charges in paise, D the number of distinct observed UTC billing dates, M the number of calendar days in the selected month and B its positive budget.

| Metric | Calculation |
| --- | --- |
| Daily average | S / D |
| Projected month end | round(S × M / D) in paise, without first rounding the average |
| Utilization | 100 × S / B, including values above 100% |
| Remaining budget | max(B − S, 0) |
| Actual excess | max(S − B, 0) |
| Projected excess | max(projected month end − B, 0) |

For February 2028, ₹1,000 across two dates averages ₹500 a day. The 29-day estimate is ₹14,500. A ₹12,000 budget leaves ₹11,000 today and projects an excess of ₹2,500.

- A reported zero counts. Multiple charges on the same day count once toward D. Without observations the daily average and forecast are unavailable. Without a budget the budget comparisons are unavailable.
- Missing elapsed dates run through yesterday in UTC. Today's imported charges count and may be incomplete. A historical month with missing dates shows an estimate. A complete historical month projects its actual total.
- Future-dated charges remain in the workspace and Cost explorer, with a separate total. They enter the spending cards, charts and forecast on their UTC date. The existing anomaly engine continues to evaluate imported records by billing date.

## Architecture

React 19 and Vite render the client with CSS, Lucide icons and SVG charts. Node.js and Express 5 serve the compiled client and JSON API on one loopback port. The official MongoDB driver stores a versioned workspace.

| File | Responsibility |
| --- | --- |
| client/main.jsx | Navigation, forms and filters |
| client/api.js | API requests and error responses |
| client/charts.jsx and client/format.js | Calendar series, interactive charts and financial formatting |
| client/explorer.js | Filtered, sorted results and pagination |
| client/forecast.js | Monthly coverage, daily averages, projections and warning priority |
| server/start.js | Database connection, demo setup and shutdown |
| server/app.js | HTTP validation, workspace reads, conditional writes and error responses |
| server/domain.js | CSV validation, detection, incident transitions and event history |
| tests | Domain checks and integration tests against isolated MongoDB |

GET /api/workspace returns the version, daily records, budgets, activity history and derived alerts. POST /api/actions accepts JSON containing the current version and one of the following payloads.

| action | Fields |
| --- | --- |
| import | csv as a UTF-8 string |
| budget | month in YYYY-MM, amount as a positive INR string, optional warningPercent as an integer from 1 to 99 or null |
| transition | id from alerts, status and optional note. Resolution requires 5–240 characters. |

Omitting `warningPercent` keeps the existing month setting. A null value disables it. New months default to off. The optional `budgetWarnings` map keeps these values separate from numeric budgets. A successful save updates both in one versioned write with one history event.

Responses contain message and data on success or error on failure. Malformed input returns 400, missing alerts 404 and conflicts 409. Refresh after a stale write. A conditional replacement matches both workspace ID and version. This prevents two clients from overwriting each other. Each import validates all rows before one database write. Exact duplicates are skipped.

### CSV import errors

The first validation failure returns HTTP 400 with code `CSV_VALIDATION`. A changed provider, service or charge returns HTTP 409 with code `CSV_CONFLICT`. The existing `error` string includes the location for older clients. The import dialog uses `record`, `field` and `details.message` directly.

```json
{
  "error": "Record 2 (cost) — Enter a non-negative INR amount with up to eight digits and two decimals.",
  "code": "CSV_VALIDATION",
  "record": 2,
  "field": "cost",
  "details": {
    "record": 2,
    "field": "cost",
    "message": "Enter a non-negative INR amount with up to eight digits and two decimals."
  }
}
```

Record numbers start at 1 after the header and skip empty lines. Unknown locations are `null`, including file-level errors such as malformed quotes. Rejected imports leave the workspace unchanged. Other errors, including stale workspace versions, retain the `error` string without CSV metadata.

## Data contract and detection

```csv
date,resource,provider,service,cost
2026-12-23,worker-east,GCP,Compute,1400.00
```

Use ISO calendar dates in 2000–2099, a workspace-unique resource name with letters, digits, underscores, dots or hyphens, and AWS, Azure or GCP. Resource provider and service must stay consistent. Costs have up to eight whole digits and two decimal places. Internally money is stored in integer paise.

For each resource and day the detector looks up the preceding seven calendar days, including across month boundaries. Missing days or a zero average suppress detection. A rise of at least 20%, 50%, 100% or 200% triggers Low, Medium, High or Critical respectively. Thresholds use unrounded values. Displayed percentages are rounded. The detector recomputes on reads so late records can fill missing baselines. Incident history is keyed by resource and date.

## Verification

The release checks passed 58/58 tests on Node 24 with a real MongoDB 7.0.24 process. See the [release evidence](docs/RELEASE.md) for browser checks, limitations and the persistence exercise. Run `node tools/c5-benchmark.mjs` for synthetic import, reporting and forecast timings.

Run npm test. Node's test runner checks thresholds, gaps, zero baselines, invalid dates, precision, import rollback, retries, transitions, persistence across Express restarts and concurrent updates. The API tests use a disposable MongoDB process and ignore MONGODB_URI. The GitHub Actions workflow runs installation, build and tests on pushes and pull requests.

The independent C3/C4 run passed [all 49 tests](docs/verification/c34-tests.txt), including the isolated MongoDB checks. The [production build](docs/verification/c34-build.txt) and [Git whitespace check](docs/verification/c34-diff.txt) also exited successfully. The [development log](docs/CODE0_USAGE.md) distinguishes these results from the earlier restricted run.

## Known limitations

- Single trusted local workspace without authentication. Keep the server on loopback. Use synthetic billing data only.
- One document limits the workspace to 3,000 charges and 4,000 events. Client imports allow 500 KB per file. The UI loads the whole workspace. For larger deployments separate records and events, index resource plus date uniquely, and paginate queries.
- Billing records are append-only. No live provider integration, credits, currency conversion or automatic remediation.
- Forecasts assume observed dates represent the month. A CSV cannot establish that every resource reported. Both partial reports and seasonal spending may skew estimates.
- No hosted deployment. Browser checks used Chromium with simulated viewport sizes.

## AI development record

The [C5 audit](docs/C5_AUDIT.md) records independent calculations, performance measurements and open release checks. See the release evidence for subsequent corrections.

ChatGPT Codex assisted with the initial implementation and final fixes. Code0 was used in VS Code for the following activities. The [Code0 development log](docs/CODE0_USAGE.md) records CSV validation, anomaly explanations, dashboard interactions, budget calculations and verification evidence.

| Problem | What Code0 helped change | Independent local evidence |
| --- | --- | --- |
| Invalid CSV costs lost their row number | Replaced two always-true checks with structured CSV errors while keeping the shared money validator. | C1 passed 19/19 tests, including rejection of an invalid second record without saving the first. |
| Rounded percentages could suggest the wrong severity | Kept exact seven-day comparisons and aligned percentage formatting with the classification. | C2 passed 32/32 tests, including values one paisa below each threshold. |
| Missing billing days and filtered lists could mislead readers | Separated missing dates from reported zeroes and kept search and pagination separate from financial totals. | The combined C3/C4 suite passed 49/49 tests, including combined filters and the 25/26-row boundary.  |
| A partial month needs an explainable projection | Counted distinct observed dates and rounded the final projection in paise. Added tests for warning persistence and stale edits. | The same 49-test run covered February 2028. ₹1,000 over two dates projected to ₹14,500, or ₹2,500 over a ₹12,000 budget. |
