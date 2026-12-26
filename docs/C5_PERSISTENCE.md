# C5 persistent storage check

See [release results](RELEASE.md). To repeat the checks, follow this procedure. Run only on a dedicated disposable local MongoDB test instance. Have the operator confirm isolation of the cloudpulse database and an unused loopback port before any writes. Use the operator's existing test setup without recording configuration or connection details. Stop if isolation is uncertain or existing data appears.

1. Use the candidate build with the test instance selected by the operator. Start the application in persistent mode with node server/start.js. Confirm an empty workspace at GET /api/workspace, version 0. Record candidate identity, runtime and database versions.
2. Import december.csv and spike.csv once each. Set the December 2026 budget to INR 80,000 with warning 80 in one action. Investigate worker-east on December 23 and resolve with the synthetic note “Fixed scaling”. Expect 111 records, five alert IDs, version 5, five events, 8,000,000 paise, warning 80 and Resolved. Save a sanitized snapshot including timestamps and order.
3. Hard refresh. Compare the entire response. Stop only this application and start it against the same test instance. Compare again. Separately, only the operator of a dedicated test database may restart that database and repeat the comparison. Record each result separately, including failures.
4. Reopen once, expect version 6, one new event and Open. Verify a stale version 5 edit returns 409 with no mutation. Compare after reload. Stop only the audit app. Leave storage intact.
5. Separately check a temporary demo restart restores the seed (110 records and two events). Neither that reset nor the saved Express-only restart proves database restart durability.
