# Code0 development log

The [README summary](../README.md#ai-development-record) covers four development activities. The [assessment checklist](C5_AUDIT.md) separates the earlier independent runs from outstanding C5 checks.

## C1 — CSV validation and atomic imports

23 December 2026 · Work ID `6b2a97c89fdaa47ee65477f5`

The user asked CodeZero to identify invalid CSV records and fields without exposing input values, preserve atomic imports and keep budget validation compatible.

### Defect and correction

Two calls in `server/domain.js` passed a nonempty message as the condition to `check()`. Both conditions evaluated to true. Invalid charges were rejected, but the generic money error lost the record number. CodeZero replaced both calls with CSV-specific validation errors and retained the shared money validator and integer paise conversion.

`server/app.js` now returns a safe error string plus structured record, field and code information. `client/main.jsx` uses those fields in the existing import dialog. The importer stages records until validation succeeds and retains the version check before a database write. CodeZero added regression coverage in `tests/domain.test.js` and `tests/api.test.js` and documented the response in `README.md`.

### CodeZero verification

- `npm test` reported 14 passed and 1 failed. All 14 domain tests passed. The isolated MongoDB fixture could not create its temporary directory (`EPERM`), so its API assertions did not run.
- All 11 checks against the running demo API passed. A valid first row followed by an invalid cost returned HTTP 400 with `CSV_VALIDATION`, record 2 and field `cost`. The response omitted the submitted value. A duplicate returned 200 and a conflicting charge returned 409. The complete workspace stayed unchanged after each check, with 110 records, version 2 and two history entries.
- The domain tests covered valid budget conversion and invalid amounts. The demo rejected zero, negative and over-precision budgets. The client request helper handled structured and legacy messages. No interactive browser check was recorded.
- `git diff --check` passed with line-ending warnings. CodeZero's build reached 1,667 transformed modules before Windows denied write access to `dist`.

### Earlier local verification

The user reported a successful Vite production build in the local VS Code PowerShell terminal. Vite transformed 1,667 modules in 2.73 seconds. The user also confirmed the demo started at `http://127.0.0.1:4000`.

The user supplied the terminal output of a local Windows PowerShell `npm test` run. Node reported **19 passed out of 19** in 1,290.3822 ms, with 0 failures, cancellations, skips or pending tests. The total includes 14 domain tests, the isolated MongoDB parent test and its four passing subtests. The subtests verified safe CSV rejection without database changes, import replay and rollback, ordered incident transitions and resolution notes, and exactly one successful concurrent budget write.

### Independent local verification on 23 December 2026

The user ran both checks in an unrestricted local terminal. CodeZero reviewed the saved output without rerunning the commands.

| Check | Recorded result | Evidence |
| --- | --- | --- |
| `npm test` | 19 of 19 passed in 1,800.6718 ms. Zero failed, cancelled, skipped or pending. | [Node test output](verification/c1-tests.txt) |
| `npm run build` | Vite 7.3.8 transformed 1,667 modules and built the production client in 2.92 s. | [Vite build output](verification/c1-build.txt) |

All four isolated MongoDB subtests passed, including the check that a rejected CSV leaves the database unchanged. The two logs cover the suite and production build only. The demo API checks are recorded separately above.

**C1 complete.** CodeZero lists all five tasks as done, including verification task `3d731003`.

---

## C2 — Seven-day anomaly explanations

23 December 2026 · Work ID `6b2b87611b66acaa64d0c3bc`

### Implementation

In `server/domain.js`, CodeZero retained the resource and UTC date index and exact comparison against the preceding seven calendar days. For current cost C and historical sum S in paise, a threshold T is met when `700 × C ≥ (100 + T) × S`. The current day is excluded. Percentage change uses `100 × (7C − S) / S` only for a complete, positive baseline.

The report provides a reason for each outcome. A resource whose history starts inside the window has insufficient history. A gap after observations began identifies the most recent missing date. Seven zero charges yield a zero baseline. None of those cases receives a percentage or normal classification. A complete positive window yields normal spend or an anomaly.

Whole-percent rounding could put the displayed increase in the next severity band. The report now retains the numeric deviation and supplies a two-decimal label. For example, a Low increase that rounds up to 50% displays as `<50%`. Both anomaly tables and incident details in `client/main.jsx` use the same label. The expandable explanation shows the dates, average, current amount, excess and severity rule. Styling in `client/style.css` keeps it separate from incident actions.

### CodeZero verification

- Added coverage in `tests/domain.test.js` and `tests/api.test.js` for boundary labels, calendar changes, incomplete history, resource isolation, late charges, duplicate imports and incident status.
- Before the final display corrections, 25 domain tests passed. The isolated MongoDB fixture failed during temporary directory creation with `EPERM` before its API subtests ran.
- After the corrections, 29 isolated checks of the edited detector and report functions passed. These covered all eight ₹100-baseline examples, four cases just below thresholds, five outcome reasons and twelve calendar/status combinations. Seven ₹500 charges followed by ₹1,800 yielded ₹1,300 excess, 260.00% and Critical. The isolated checks did not exercise MongoDB or the React interface.
- Windows process setup failed before `npm.cmd test` and `npm.cmd run build` could start for the corrected version. The C1 logs cover an earlier version.
- `git diff --check` passed. Git reported LF-to-CRLF conversion warnings only.

### Independent verification reviewed on 24 December 2026

CodeZero reviewed the user's saved local output. No commands were rerun for closure.

| Check | Independent result | Evidence |
| --- | --- | --- |
| `npm test` | 32 passed, 0 failed, 0 cancelled, 0 skipped, 0 todo in 7,891.7964 ms | [Node test output](verification/c2-tests.txt) |
| `npm run build` | Vite 7.3.8 transformed 1,667 modules and completed the production build in 3.45 s | [Vite build output](verification/c2-build.txt) |

The total includes 26 domain tests, the isolated MongoDB parent test and its five subtests. The suite covered all four severity thresholds and the values one paisa below each, fractional averages, leap-day backfill, duplicate imports, CSV rollback and incident transitions.

**C2 complete.** The saved results resolve the earlier test and build blockers. Interactive browser checks for keyboard expansion, label consistency, narrow-screen wrapping and incident controls remain unverified by these logs.

---

## C3 and C4 — Dashboard and budget forecasting

24 December 2026 · Work ID `6b2d56d218b0984e77163f4c`

### C3 dashboard work

CodeZero refined the existing React dashboard and styles, including navigation, metric cards, modal focus, CSV feedback and small-screen layouts. The daily series now preserves recorded zeros and breaks across missing dates. Pointer, touch and keyboard controls share a date and INR readout. A text list exposes each day. The service legend highlights a category. Anomaly details retain the C2 label and incident actions.

Cost explorer and Anomalies filter independently from the full monthly records. Tests cover case-insensitive combined filters, resetting, empty results, stable ordering and the 25/26-row page boundary. Cards and charts use the unfiltered data.

### C4 calculation and storage work

CodeZero moved shared calculations to `client/forecast.js`. S is observed spend in paise, D is distinct observed dates, M is the UTC month length and B is the budget. The daily average is S / D. Month end is round(S × M / D), using an integer intermediate to avoid early rounding. Utilization is 100 × S / B. Remaining, actual excess and projected excess are the positive parts of B − S, S − B and projection − B.

Missing elapsed days do not count as zero. Today's charges may be partial. Future charges are shown separately and excluded from actuals and forecasts until their UTC date. A reported zero counts, while an empty month has no forecast. Partial reporting and nonrepresentative days can bias extrapolation. The February 2028 test confirmed ₹500 daily, ₹14,500 projected, ₹11,000 remaining and ₹2,500 projected excess from ₹1,000 over two dates and a ₹12,000 budget.

The existing budget action now supports an optional monthly integer warning from 1 to 99. Omission preserves the setting and null disables it. Validation precedes mutation. The amount and warning share one version check and history event. Actual overspend and an exactly reached limit take priority over projected excess, followed by the optional threshold and within-budget state.

### CodeZero verification

- `npm.cmd test` reported 43 results, 42 passed, 1 failed and none skipped. The 28 domain, 4 explorer/formatting and 10 forecast tests passed. MongoDB setup failed with `EPERM` creating its temporary directory. The API subtests, including warning persistence and stale writes, did not run. The previous 32 C2 passes are independent evidence for that earlier version.
- `npm.cmd run build` transformed 1,670 modules in Vite 7.3.8. Windows denied removal of the existing generated CSS file in `dist/assets`. The production build failed. The elevated process launcher could not start either command.
- `git diff --check` exited 0 with line-ending warnings. A separate trailing-whitespace check found no issues in the five new JavaScript files.
- Static review covered the responsive CSS, chart keyboard controls and dialog sizing. No interactive browser measurements or screenshots were taken.

### Independent C3/C4 verification reviewed on 25 December 2026

CodeZero reviewed the three saved local logs without rerunning the commands.

| Check | Independent result | Saved exit code |
| --- | --- | --- |
| [Node tests](verification/c34-tests.txt) | 49 passed, 0 failed, 0 skipped, 0 cancelled, 0 todo in 2,909.2041 ms | 0 |
| [Production build](verification/c34-build.txt) | Vite 7.3.8 transformed 1,670 modules and built the client in 2.80 seconds | 0 |
| [Git whitespace check](verification/c34-diff.txt) | No whitespace errors. Git warned about LF-to-CRLF conversion. | 0 |

The 49 results include 42 domain, explorer and forecast tests, the isolated MongoDB parent test and its six API subtests. These include budget warning persistence, stale updates, incident transitions, CSV rollback and leap-day backfill. The npm upgrade notice and Git line-ending warnings were informational. The saved Git check covers the diff at the time of the run. It does not establish that untracked files will be included in a fresh checkout.

**C3/C4 automated verification complete.** The independent evidence resolves the earlier environment blockers. The logs do not establish browser acceptance.

### Browser checks pending at C4

Use a disposable workspace for browser checks. Test 1440, 1366, 1024, 768, 390 and 360 pixel widths for page overflow, large INR values, long names, table scrolling, keyboard focus, touch charts and usable dialogs. Check import rejection and retry, incident state changes, month changes, warning persistence and removal, and matching financial totals after filtering.

## C5 - Independent audit on 25 December 2026

The earlier suite left display ties and capacity behavior unresolved. CodeZero independently grouped the CSV charges, reproduced 67.53% in two display paths, checked full history rejection and measured three synthetic datasets. See the [audit results](C5_AUDIT.md) for the exact inputs, timings and remaining manual checks. Code0 subsequently implemented the percentage rounding fix. See [release checks](RELEASE.md) for the final changes assisted by ChatGPT Codex.
