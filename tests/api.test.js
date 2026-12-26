import { test } from "node:test";
import assert from "node:assert/strict";
import { MongoClient } from "mongodb";
import { MongoMemoryServer } from "mongodb-memory-server-core";
import { readFileSync } from "node:fs";
import { createApp } from "../server/app.js";
test("workspace API with isolated MongoDB", async (t) => {
  const mongo = await MongoMemoryServer.create({
    instance: { args: process.platform === "win32" ? [] : ["--nounixsocket"] },
    binary: { version: "7.0.24" },
  });
  const client = new MongoClient(mongo.getUri());
  const db = client.db("test");
  let server;
  t.after(async () => {
    server?.close();
    await client.close();
    await mongo.stop();
  });
  async function start() {
    const app = await createApp(db);
    server = app.listen(0, "127.0.0.1");
    await new Promise((resolve) => server.once("listening", resolve));
    return "http://127.0.0.1:" + server.address().port + "/api/";
  }
  let url = await start();
  const get = () => fetch(url + "workspace").then((r) => r.json());
  const post = (body) =>
    fetch(url + "actions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  const csv = readFileSync("sample-data/december.csv", "utf8");
  await t.test(
    "CSV rejection returns safe metadata without changing MongoDB",
    async () => {
      const before = await get();
      const valid = csv.split(/\r?\n/).slice(0, 2).join("\n");
      const invalid =
        valid + "\n2026-12-02,private-resource,AWS,Compute,private-value";
      const response = await post({
        version: 0,
        action: "import",
        csv: invalid,
      });
      assert.equal(response.status, 400);
      const body = await response.json();
      assert.match(body.error, /Record 2.*cost/i);
      assert.equal(body.code, "CSV_VALIDATION");
      assert.equal(body.record, 2);
      assert.equal(body.field, "cost");
      assert.match(body.details.message, /INR/);
      assert.doesNotMatch(JSON.stringify(body), /private-|stack|MongoError/);
      assert.deepEqual(await get(), before);

      const malformed = await post({
        version: 0,
        action: "import",
        csv: '"private-value',
      });
      assert.equal(malformed.status, 400);
      const fileError = await malformed.json();
      assert.equal(fileError.record, null);
      assert.equal(fileError.field, null);
      assert.doesNotMatch(JSON.stringify(fileError), /private-value/);
      assert.deepEqual(await get(), before);

      const budget = await post({
        version: 0,
        action: "budget",
        month: "2026-12",
        amount: "1.005",
      });
      assert.equal(budget.status, 400);
      assert.deepEqual(Object.keys(await budget.json()), ["error"]);
    },
  );
  await t.test("import, replay and rollback", async () => {
    assert.equal(
      (await post({ version: 0, action: "import", csv })).status,
      200,
    );
    const saved = await get();
    assert.equal(saved.version, 1);
    assert.equal(Object.keys(saved.assessments).length, saved.records.length);
    assert.equal(
      new Set(saved.alerts.map((a) => a.id)).size,
      saved.alerts.length,
    );
    for (const alert of saved.alerts)
      assert.equal(saved.assessments[alert.id], "anomaly");
    assert.equal(
      (await post({ version: 1, action: "import", csv })).status,
      200,
    );
    assert.deepEqual(await get(), saved);
    const conflict =
      csv +
      "2026-12-23,worker-east,GCP,Compute,21\n2026-12-01,worker-east,GCP,Compute,0\n";
    const response = await post({
      version: 1,
      action: "import",
      csv: conflict,
    });
    assert.equal(response.status, 409);
    const body = await response.json();
    assert.equal(body.code, "CSV_CONFLICT");
    assert.equal(body.record, 112);
    assert.equal(body.field, "cost");
    assert.doesNotMatch(JSON.stringify(body), /worker-east|2026-12-01/);
    assert.equal(saved.records.length, 110);
    assert.deepEqual(await get(), saved);
    const stale = await post({ version: 0, action: "import", csv });
    assert.equal(stale.status, 409);
    assert.deepEqual(Object.keys(await stale.json()), ["error"]);
    assert.deepEqual(await get(), saved);
  });
  await t.test(
    "transitions require ordered states and resolution notes",
    async () => {
      const original = (await get()).alerts[0];
      const { id } = original;
      const checkStatus = async (status) => {
        const alert = (await get()).alerts.find((a) => a.id === id);
        assert.deepEqual(alert, { ...original, status });
      };
      const transition = (version, status, note) =>
        post({ action: "transition", version, id, status, note }).then(
          (r) => r.status,
        );
      assert.equal(await transition(1, "Resolved", "fixed"), 409);
      assert.equal(await transition(1, "Investigating"), 200);
      await checkStatus("Investigating");
      assert.equal(await transition(2, "Resolved", " "), 400);
      assert.equal(await transition(2, "Resolved", "Fixed scaling"), 200);
      server.close();
      url = await start();
      await checkStatus("Resolved");
      assert.equal(await transition(3, "Open"), 200);
      await checkStatus("Open");
    },
  );
  await t.test(
    "simultaneous budget updates permit exactly one write",
    async () => {
      const responses = await Promise.all(
        ["100", "200"].map((amount) =>
          post({ version: 4, action: "budget", month: "2026-12", amount }),
        ),
      );
      assert.deepEqual(responses.map((r) => r.status).sort(), [200, 409]);
      assert.equal((await get()).version, 5);
    },
  );
  await t.test(
    "late leap-day charge completes one explained anomaly",
    async () => {
      const header = "date,resource,provider,service,cost";
      const rows = ["2028-03-01,c2-db,AWS,Database,1800"];
      for (let day = 23; day <= 28; day++)
        rows.push(`2028-02-${day},c2-db,AWS,Database,500`);
      const submit = async (version, charges) => {
        const response = await post({
          action: "import",
          version,
          csv: [header, ...charges].join("\n"),
        });
        assert.equal(response.status, 200);
        return (await response.json()).data;
      };
      const id = "c2-db@2028-03-01";
      const partial = await submit(5, rows);
      assert.equal(partial.assessments[id], "missing_days");
      assert.match(partial.assessmentDetails[id].reason, /2028-02-29/);
      assert.ok(!partial.alerts.some((a) => a.id === id));
      const leapDay = "2028-02-29,c2-db,AWS,Database,500";
      const full = await submit(partial.version, [leapDay]);
      assert.equal(full.assessments[id], "anomaly");
      const matches = full.alerts.filter((a) => a.id === id);
      assert.equal(matches.length, 1);
      const [alert] = matches;
      assert.equal(alert.baselineStart, "2028-02-23");
      assert.equal(alert.baselineEnd, "2028-02-29");
      assert.equal(alert.baselineSum, 350000);
      assert.equal(alert.baseline, 50000);
      assert.equal(alert.cost, 180000);
      assert.equal(alert.excess, 130000);
      assert.equal(alert.increaseLabel, "260.00%");
      assert.equal(
        full.assessmentDetails[id].increaseLabel,
        alert.increaseLabel,
      );
      assert.equal(full.assessmentDetails[id].reason, alert.reason);
      assert.equal(alert.level, "Critical");
      assert.match(alert.reason, /200%/);
      assert.deepEqual(await submit(full.version, [...rows, leapDay]), full);
      assert.deepEqual(await get(), full);
    },
  );
  await t.test(
    "budget and warning persist in the same versioned write",
    async () => {
      const before = await get();
      const { version } = before;
      const month = "2028-02";
      const body = { action: "budget", month, amount: "12000", version };
      assert.equal((await post({ ...body, warningPercent: "80" })).status, 400);
      assert.deepEqual(await get(), before);
      assert.equal((await post({ ...body, warningPercent: 80 })).status, 200);
      server.close();
      url = await start();
      const saved = await get();
      assert.equal(saved.budgets[month], 1200000);
      assert.equal(saved.budgetWarnings[month], 80);
      assert.equal(saved.version, version + 1);
      assert.equal(saved.history.length, before.history.length + 1);
      assert.equal((await post({ ...body, warningPercent: null })).status, 409);
      assert.deepEqual(await get(), saved);
      assert.equal(
        (await post({ ...body, version: saved.version, amount: "100" })).status,
        200,
      );
      const edited = await get();
      assert.equal(edited.budgetWarnings[month], 80);
      assert.equal(edited.budgets[month], 10000);
      const off = await post({
        ...body,
        version: edited.version,
        warningPercent: null,
      });
      assert.equal(off.status, 200);
      const final = await get();
      assert.equal(final.budgetWarnings?.[month], undefined);
      assert.equal(final.history.length, before.history.length + 3);
      assert.equal(final.version, version + 3);
    },
  );
  await t.test(
    "full history permits exact replay but rejects mutations",
    async () => {
      const store = db.collection("workspaces");
      await store.updateOne(
        { _id: "workspace" },
        { $set: { history: Array(4000).fill({ label: "Test" }) } },
      );
      const before = await get();
      const send = (csv) =>
        post({ action: "import", csv, version: before.version });
      assert.equal((await send(csv)).status, 200);
      assert.equal(
        (await send(csv + "\n2026-12-31,extra,AWS,Compute,1")).status,
        409,
      );
      assert.equal(
        (
          await post({
            action: "budget",
            month: "2026-12",
            amount: "10",
            version: before.version,
          })
        ).status,
        409,
      );
      assert.deepEqual(await get(), before);
    },
  );
});
