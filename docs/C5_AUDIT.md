> Historical audit before the final fixes. See [release checks](RELEASE.md) for subsequent results.

# CloudPulse engineering audit

## A. Architecture and code quality

The client separates charts, formatting, forecasting and list exploration from React state. Express owns HTTP errors and versioned storage in `server/app.js`. Validation, detection, report generation and mutations live in `server/domain.js`. Keep those boundaries. The API consistently handles typed errors, but the client assumes every response is JSON. A reference check of both JSX modules and the two server modules found no obvious unused named imports. Default React imports may be needed by the JSX transform. This was a source review, not a runtime profile or a dead-code proof.

| ID | Location and evidence | Cause and recommendation | Verification |
| --- | --- | --- | --- |
| C5-A-001 P2 | `client/main.jsx` contains 714 lines. App handles navigation, month selection, requests, forms and page composition. | Shared state and presentation grew together. Extract Results with AnomalyRow and AnomalyExplanation, then BudgetSummary. Keep fetch and shared state in App. Prefer descriptive props over a and f at module boundaries. | Compare filtering, incident dialogs, month switching and budget editing before and after extraction. |
| C5-A-002 P2 | App filters and sorts monthly rows and calls forecastMonth on every parent render. Results calls explore, which sorts matches again. | Derived data is rebuilt for unrelated modal state changes. Profile a full workspace before caching monthly data by workspace, month and UTC date. Keep filters downstream. | Compare profiler calls on modal open and close, then check totals after changing the month and UTC date. |
| C5-A-003 P2 | App's next map and domain change repeat the same three status transitions. | Separate maps can drift. Keep server enforcement and add a shared transition contract test. | Exercise all legal and illegal transitions and resolution notes. |
| C5-A-004 P2 | Client request calls res.json before checking HTTP status. | An empty or HTML response can surface a parser error. Handle decoding failure with a safe retry message while preserving structured CSV errors. | Mock empty and HTML 502 responses and a structured CSV rejection. Confirm retry keeps the dialog open. |

## B. Financial and algorithm review

Independent arithmetic checked against source and regression expectations, without rerunning the suite.

- With ₹100 as the mean, subtracting 10,000 paise and dividing by 100 gives percentage points. ₹119.99 gives 19.99% Normal, ₹120 gives 20.00% Low, ₹149.99 gives 49.99% Low, ₹150 gives 50.00% Medium, ₹199.99 gives 99.99% Medium, ₹200 gives 100.00% High, ₹299.99 gives 199.99% High and ₹300 gives 200.00% Critical. These agree with all eight domain test rows. Seven ₹500 days followed by ₹1,800 give ₹1,300 excess and 260% Critical.
- In `server/domain.js`, assess keys by resource and UTC date, then probes offsets 1–7 across month, year and leap boundaries. Missing days, prehistory and a zero sum have distinct outcomes. One map entry yields at most one alert. classify compares integer products before rounding and guards labels below the next band. At the eight-digit rupee cap, even 300 × 7 × 9,999,999,999 paise is below the safe integer limit.
- In `client/forecast.js`, forecastMonth separates future dates, counts reported zeroes and groups observations by distinct date. UTC month end determines length. BigInt products protect projection rounding and threshold comparisons. At 3,000 charges, the maximum aggregate is 29,999,999,997,000 paise. Actual excess, equality and projected excess precede the optional threshold. With no observations, projection and warning are unavailable.
- February 2028 gives ₹1,000 ÷ 2 × 29 = ₹14,500, ₹500 daily, ₹11,000 remaining and ₹2,500 projected excess against ₹12,000. At ₹54,028 over 22 of 31 days, the average is ₹2,455.82 and the projection is ₹76,130.36 using the unrounded average. Against ₹80,000 this leaves ₹25,972 actual and ₹3,869.64 projected, with 95.16295% projected use and no excess.
- App passes the same forecast to both views. Chart inputs exclude future dates. Results filters and pages downstream. Incident counts include the whole selected month, including future-dated alerts.

**C5-B-001 P2 · Utilization display.** In `client/format.js`, percent uses toFixed(2). Reproducing ₹54,028 ÷ ₹80,000 × 100 in JavaScript gave 67.5349999999999966 at 18 significant digits and 67.53% on display. This is binary floating-point rounding, not intentional truncation. Recommend rounding the integer ratio half-up for display (67.54%), keeping exact threshold decisions and directional labels. Verify ties and one paisa either side of each configured limit on both pages.

## C. Data integrity

In `server/domain.js`, importCsv validates into temporary maps and an additions list before appending. Exact replays normally skip persistence. A changed cost, provider or service aborts the entire import. In `server/app.js`, createApp checks the requested version, then replaces one document conditional on its stored version. Concurrent mutations cannot both match. The loser gets 409 and must refresh. Budget and warning changes share one version increment and history event. The latest event per alert restores status. Resolution requires a trimmed note of 5–240 characters.

The six isolated MongoDB cases in `tests/api.test.js` check rollback, replay, stale and concurrent writes, transitions, leap-day backfill and warning persistence. Earlier independent results cover those tests. They do not prove restart durability. After a lost response, read the workspace before retrying. A write can succeed before the client receives confirmation.

The stored document excludes calculated assessments. At the application caps, conservative allowances of 512 bytes per charge, 2,048 per event (including multibyte notes), 128 per monthly budget and warning pair across 1,200 months, plus 4 KiB overhead total 9,885,696 bytes, below MongoDB's 16 MiB document limit. This is an estimate for validated data, not a BSON measurement.

**C5-C-001 P1 · Write lock at capacity.** In domain change the 4,000-event guard runs before replay detection and blocks every action, including resolution of open incidents. The 3,000-charge guard separately rejects additions. No automatic eviction was observed. Avoid deleting events to recover space because status depends on them. Recommend visible headroom, an operator backup procedure and permitting no-op replays. Test 3,000/3,001 records and 3,999/4,000 events on disposable fixtures, checking version and history after rejection.

See the [separate persistent MongoDB procedure](C5_PERSISTENCE.md). Restart verification is pending. The API JSON limit is 600 KB per request, independent of cumulative storage and the 500 KB client CSV cap.

## D. Browser acceptance — manual verification pending

No browser session or screenshots were available for this audit. These findings combine the supplied visual observations with source review. No UI changes were made.

| ID | Evidence and cause | Recommendation and acceptance check |
| --- | --- | --- |
| C5-UI-01 P1 | Trend in `client/charts.jsx` plots day one at 10/500 but .chart-axis spaces ₹0 and two dates equally. The first date lands near the middle. | Separate INR ticks from dates, reuse plot coordinates, integrate the range input and constrain the readout. Check first, middle and last dates by touch and keyboard. |
| C5-UI-02 P1 | Breakdown uses .legend in `client/style.css` with a 210px cap and automatic overflow. | Allow natural height for small lists. Check four complete names, shares and amounts, then a long list on mobile. |
| C5-UI-03 P1 | Below 1180px the flex nav scrolls horizontally. Stats collapse below 560px. | Use a compact drawer with active page, Escape, outside dismissal and restored focus. Check all five destinations and two-column cards only where values fit. |
| C5-UI-04 P1 | BudgetSummary uses auto-fit 200px tracks, allowing five plus one. App offers both a select and month input. | Check balanced 3×2 and 2×3 layouts and one month control supporting empty months. Compare actual and projected values against B. |
| C5-UI-05 P2 | App renders e.label directly. Domain change embeds an ungrouped amount. | Prefer structured events for icons, localized dates and ₹80,000. Verify old text renders verbatim without guessing values. |
| C5-UI-06 P2 | AnomalyRow and AnomalyExplanation share limited emphasis between status and explanation. | Distinguish positive change, status and reason. Check the eight boundary examples, date range and all three actions. |
| C5-UI-07 P2 | Results uses a shared scrollable table for long lists. | Check consistently formatted dates, aligned amounts, provider cues, visible headers and unchanged totals after filtering and paging. |
| C5-UI-08 P2 | App hardcodes MongoDB · Local UI regardless of mode. | Use neutral workspace wording unless mode is known. Check page-specific descriptions, focus, spacing, button sizes and feedback. |

### Manual matrix

1. Use a disposable demo and select December 2026. In responsive mode at 100% zoom test widths 360, 390, 420, 768, 1024, 1366, 1440 and 1920 CSS pixels. Record browser version, viewport height, width, page, result and screenshot for each failure. Capture desktop and mobile overview evidence.
2. Visit every page at each width. Check that `document.documentElement.scrollWidth <= document.documentElement.clientWidth`, with scrolling confined to tables. Try a 48-character resource and large INR amounts. Check labels, contrast (4.5:1 normal text, 3:1 large text and controls), readable badges, active navigation and touch targets.
3. Use Tab and Shift+Tab through navigation, filters, chart and dialogs. Check accessible names in the accessibility tree. Use Enter, Space, arrows, Home, End and Escape. Verify focus stays inside open dialogs and returns on close. Check modal scrolling at 200% zoom.
4. Compare chart output and text list to source dates. Try an absent day between two reports, an explicit zero, a zero-only month and an empty month. Tap both chart edges. Confirm missing days break the line. Toggle service buttons and compare with monthly totals.
5. Filter a 26-row month to 25, zero and back. Check counts, paging, totals and reset. Expand an anomaly and exercise status actions. Edit a budget and warning. Try invalid CSV followed by a valid retry. Check readable feedback and no clipping. Throttle the initial load, simulate offline, restore connectivity and reload. Record actual outcomes separately from expected behavior.

## I. Assessment and evidence

This checklist uses the documented Frigga Cloud Labs Software Developer Intern technical assessment of 16 December 2026 and the 22 December extension to 28 December 2026. See the C5 audit results below for outstanding acceptance checks.

| Requirement | Evidence and remaining verification |
| --- | --- |
| Practical MERN application | The [README](../README.md) explains the cloud spending problem and architecture. Follow its two-minute walkthrough from CSV import through investigation. |
| Reproducible setup and execution | Follow Run locally with Node.js 24, `npm ci` and `npm run demo`. A clean checkout still needs verification. |
| Tests, calculations and limitations | See README sections on detection, forecasts, verification and limitations. Run `npm test` and `npm run build` on the submission checkout. |
| Screenshot or short demonstration | [Dashboard screenshot](dashboard.png) predates the current UI. Verify the current dashboard and capture a replacement or record the walkthrough with synthetic data. |
| Three to five specific Code0 activities | The [README table](../README.md#ai-development-record) and [development log](CODE0_USAGE.md) explain four problems, contributions, corrections and results. |
| Public GitHub link and personal explanation | Verify the public checkout after publication is authorized. Demonstrate rollback, explain the seven preceding dates and reproduce the February forecast before sending the link. |

The independent C1, C2 and C3/C4 suites passed 19/19, 32/32 and 49/49 respectively. These are successive snapshots. The saved C3/C4 test, build and diff checks each exited 0. The build transformed 1,670 modules in 2.80 seconds. These results do not establish C5 browser or clean-install acceptance.

### C5-I-001 · P1 · Submission may omit required files

Git now lists `client/explorer.js`, `client/forecast.js`, `client/format.js`, `tests/explorer.test.js` and `tests/forecast.test.js` as staged additions. Related application, tests and documentation edits remain unstaged. This audit, verification directory and four additional CSV fixtures are untracked. Verify a complete source export and sanitized evidence links before release.

### C5-I-002 · P2 · Development evidence was hard to find

The README's AI development record previously summarized the work in one sentence. The new table pairs each correction with its independent outcome. Compare its four entries with the development log and verify the links in the submission checkout.

## C5 audit results, 25 December 2026

Hold publication. Local working tree based on 4268038. The benchmark used SHA-256 prefixes 48A33DF51B05 (domain), A9C032B63135 (app) and 977FED7AEB5E (forecast). The saved suite belongs to the earlier working copy. No product or test edits. New Node checks ran from standard input, exit 0. The runner file could not be created. Browser and independent checkout evidence remain open.

### Additional financial evidence

Independent raw CSV grouping by resource and preceding seven UTC dates gave these December results. Express returned matching sums and levels.

| Day and resource | Current INR | Prior sum INR | Severity |
| --- | ---: | ---: | --- |
| 17 media-bucket | 510 | 2809 | Low |
| 19 edge-gateway | 465 | 1848 | Medium |
| 21 orders-db | 1260 | 4153 | High |
| 22 api-prod-01 | 2510 | 5519 | Critical |
| 23 worker-east after spike | 1400 | 2104 | Critical |

At Dec 25 UTC the original 110 rows total INR 54,028 over 22 days. Average 2,455.82 displayed, projection 54,028 × 31 / 22 = 76,130.36. Budget 80,000 leaves 25,972 and both excesses zero. With spike expect 55,428 and five alerts. Budget 50,000 then means actual excess 5,428.

C5-B-001 P2 also affects server/domain.js classify. A rise from INR 200 to 335.07 returned 67.53% for 67.535%, with correct Medium severity. Verify both ties and service shares after the display fix.

- C5-B-002 P2. README says comparisons are unrounded. forecastMonth compares projected whole paise. January costs 1, 0, 0 paise over three dates project 31/3 paise against 10. Observed within, zero projected excess. Clarify the documented precision and lock this case before considering any policy change.

### C. Integrity reviewed, restart pending

[Persistent procedure](C5_PERSISTENCE.md). Saved MongoDB tests show concurrent writes at version 4 returned 200 and 409 with final version 5. Skipped transition 409, blank resolution 400, Express restart retained Resolved. Version plus ID guards replacement. After a lost response read back before retrying. A stale mutation conflicts, an exact import replay is inert below capacity, a fresh repeated budget can append another event.

Fresh checks accepted 2,999 then 3,000 records and refused 3,001. History reached 4,000 then rejected 4,001 without version change. Full history also blocks replay before deduplication. BSON field envelope with maximum strings, three-byte note characters, all 1,200 months, 3,000 records and 4,000 events measured 4,422,880 bytes below 16 MiB. This is a synthetic size bound. The HTTP body limit applies separately.

C5-C-001 confirmed separately. At 4,000 events, an identical December replay and Investigating for an open incident each returned 400 with version and history unchanged. Keep the capacity limit and preserve all events. Any additional recovery mechanism needs separate scope.

The six required widths in D remain pending. The additional widths are optional. UI recommendations are subject to the feature freeze. Prefer simple layout changes within existing controls.

### E. Synthetic measurements

Windows 10.0.26300, Ryzen 7 7840HS, 15 GiB reported, Node 22.12.0, npm 10.9.0. One process, ten resources per UTC day from Jan 1 2026, INR 500 except 1,800 every tenth day. Nested inputs, 10% alerts. January forecast over full input as of Dec 25. Three warm-ups then ten measured per size using performance.now. Median / nearest-rank p95 ms. Fixture setup, HTTP and startup excluded. Real Express GET with in-memory collection substitute, uncompressed UTF-8 bytes. No MongoDB latency measured.

| Rows | CSV | Fresh import | Detection | Forecast | GET bytes | BSON bytes |
| ---: | --- | --- | --- | --- | ---: | ---: |
| 100 | .0184/.0260 | .6517/2.7659 | .6649/1.5816 | .0229/.0360 | 26020 | 9750 |
| 1000 | .3319/.5038 | 5.3210/8.7903 | 11.3287/17.8480 | .1483/.3384 | 272981 | 97051 |
| 3000 | .5343/.9722 | 10.7992/12.3937 | 26.6493/29.5112 | .0806/.2214 | 821781 | 293051 |

CSV and import scale with input and existing rows. Detection uses linear maps and up to seven lookups per row plus O(a log a) alert sorting. Forecast scans rows with bounded calendar sets. Report adds linear history and serialization. Results sorts matches before slicing 25. History renders all events. Profile before optimizing. Ten samples give a noisy tail.

### F and G. Publication hold

Express binds loopback in start.js. Demo uses disposable MongoDB. Keep this single workspace private. CSV validates shape, dates, consistent metadata and costs. JSON checks returned 415 for text, 400 malformed, 409 for a valid 614400-byte stale body and 413 at 614401. Failed replacement returned generic 500 and retained state. The browser checks 500000 file bytes before JSON encoding. No dependency vulnerability clearance claimed.

C5-F-001 P2. .gitignore covers environment variants except the template, .sf, dependencies, build, coverage, logs and VS Code settings. Add targeted temporary, local database, key and credential exclusions before publication and inspect candidate metadata. No obvious private paths in the tracked list. Preliminary path screening of seven evidence files cannot certify redaction. Review sanitized copies only. dashboard.png shows synthetic data but obsolete 68% usage.

Lock v3 root dependencies and devDependencies match package.json. CI and README target Node 24. No isolated candidate was supplied and the index differs from the working tree. In a separate approved source export verify all imports and samples, run npm ci, npm test (49 minimum), npm run build, check loopback port 4000 is free then npm run demo. Expect 110 rows and four alerts. Allow MongoDB 7.0.24 binary download or use an installed matching binary. Stop only that demo. Record version and exit evidence. No installation or rebuild performed here.

### H. Workflow evidence

Fresh isolated Express checks used simulated storage. Saved C3/C4 adds real disposable MongoDB coverage. Browser steps and persistent restart remain open.

| Step | Observation |
| --- | --- |
| 1 | Empty API version 0. Full demo startup pending |
| 2 | December import 110 rows, version 1 |
| 3 | Invalid cost, date and precision each returned 400 on record 2 |
| 4 | Stored snapshot unchanged |
| 5 | Replay preserved entire GET |
| 6 | Spike added worker-east. Changed cost returned 409 |
| 7 | Dec 16–22 baseline 300.57, excess 1099.43, 365.78% Critical |
| 8 | Investigating recorded |
| 9 | Resolved with Fixed scaling |
| 10 | Reopened, ordered history retained |
| 11 | Created December 80000 |
| 12 | Edited to 50000 |
| 13 | Returned to 80000 with warning 80 then 70 then off. Version 10, ten events |
| 14 | Forecast checked in B. Visual parity pending |
| 15 | Mixed-case worker with GCP and Compute gave 23 |
| 16 | Unfiltered page two returned 25. Saved tests cover reset and unchanged totals |
| 17 | Repeat GET equal. Browser refresh pending |
| 18 | Persistent restart pending |

### I. Evidence status

The four previous activities remain intact. The fifth entry in the development log covers this audit. Hold submission until the corrected UI, clean source export, browser checks and persistent restart have evidence.
