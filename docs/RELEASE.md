# CloudPulse release checks — 26 December 2026

The final review used Linux, Node 24.24.0, Chromium and MongoDB 7.0.24 via MONGOMS_SYSTEM_BINARY. Original Windows evidence is retained as UTF-8 text with local paths removed. Earlier audit notes describe the pre-release build.

- 58 tests passed, including a full-history replay against MongoDB and five API response checks. A failed response preserves the form and prompts a refresh if the server outcome is uncertain.
- At 4,000 events an exact import replay remains a no-op. New events including incident transitions are blocked. Ask the operator to back up and verify the database and arrange migration before resuming writes. There is no automatic deletion or rotation.
- The ₹54,028 / ₹80,000 tie displays as 67.54%. Threshold comparisons use whole units. Budget warnings and forecasts share monthly inputs. The mobile menu collapses, calendar labels align with the chart, and the desktop legend fits the four demo services.
- Chromium navigated all five views at 360, 390, 768, 1024, 1366 and 1440 CSS pixels without page overflow. The mobile menu was opened by touch emulation. Wide tables scroll locally. Desktop checks included keyboard chart input, pagination, search, anomaly expansion, investigation, resolution, reopening, editing a budget, reload, rejection of the second CSV cost and a successful retry.
- An isolated persistent database retained the full workspace across an app restart, then a database and app restart. The comparison covered 111 charges, five alerts, five history entries, a resolved incident, an ₹80,000 budget and an 80% warning. Reopening advanced the version to six. A stale edit returned HTTP 409 without mutation.
- The benchmark measures median wall times of nine in-process runs after warmup. Response bytes reflect serialized reports. It excludes MongoDB, HTTP and rendering time.

No live cloud billing, remote deployment, physical phone test, full accessibility audit or public GitHub publication was verified.

## Dependency update

Pinned csv-parse 7.0.3, mongodb 7.9.0 and mongodb-memory-server-core 12.1.0. npm audit reported zero known vulnerabilities at verification. Rechecked clean installation, 58 tests, production build and demo API with 110 records. Browser and restart checks above preceded this dependency update.
