import { test } from "node:test";
import assert from "node:assert/strict";
import {
  severity,
  detect,
  empty,
  importCsv,
  money,
  change,
  report,
} from "../server/domain.js";
import { readFileSync } from "node:fs";
const csv = readFileSync("sample-data/december.csv", "utf8");
test("half-up increase labels leave severity and numeric JSON unchanged", () => {
  for (const [cost, label] of [
    [33506, "67.53%"],
    [33507, "67.54%"],
    [33508, "67.54%"],
  ]) {
    const records = weekEnding("2026-12-08", "db", 20000, cost);
    const [alert] = JSON.parse(
      JSON.stringify(report({ ...empty(), records })),
    ).alerts;
    assert.equal(alert.level, "Medium");
    assert.equal(alert.increaseLabel, label);
    assert.equal(alert.increase, (cost - 20000) / 200);
  }
});
for (const [amount, expected, label] of [
  [11999, null, "19.99%"],
  [12000, "Low", "20.00%"],
  [14999, "Low", "49.99%"],
  [15000, "Medium", "50.00%"],
  [19999, "Medium", "99.99%"],
  [20000, "High", "100.00%"],
  [29999, "High", "199.99%"],
  [30000, "Critical", "200.00%"],
]) {
  test("threshold at " + amount + " paise", () => {
    assert.equal(severity(amount, 70000), expected);
    const records = weekEnding("2026-12-08", "db", 10000, amount);
    const { alerts, assessments, assessmentDetails } = report({
      ...empty(),
      records,
    });
    const id = "db@2026-12-08";
    const detail = assessmentDetails[id];
    assert.equal(assessments[id], expected ? "anomaly" : "normal");
    assert.equal(detail.increaseLabel, label);
    assert.equal(detail.increase, Number.parseFloat(label));
    assert.ok(detail.reason.includes(expected ?? "Normal"));
    assert.equal(alerts.length, expected ? 1 : 0);
    if (expected) {
      assert.equal(alerts[0].level, expected);
      assert.equal(alerts[0].increaseLabel, label);
      assert.equal(alerts[0].increase, detail.increase);
      assert.equal(alerts[0].reason, detail.reason);
    }
  });
}
test("zero baseline and gaps do not trigger", () => {
  assert.equal(severity(100, 0), null);
  const records = Array.from({ length: 8 }, (_, i) => ({
    date: "2026-12-0" + (i + 1),
    resource: "db",
    cost: i === 7 ? 400 : 100,
  }));
  assert.equal(detect(records.reverse()).length, 1);
  records.splice(2, 1);
  assert.equal(detect(records).length, 0);
});
function weekEnding(date, resource = "db", daily = 50000, current = 180000) {
  return Array.from({ length: 8 }, (_, i) => {
    const day = new Date(date);
    day.setUTCDate(day.getUTCDate() - 7 + i);
    return {
      resource,
      date: day.toISOString().slice(0, 10),
      cost: i === 7 ? current : daily,
    };
  });
}

for (const [date, start, end] of [
  ["2026-05-02", "2026-04-25", "2026-05-01"],
  ["2027-01-01", "2026-12-25", "2026-12-31"],
  ["2028-02-29", "2028-02-22", "2028-02-28"],
  ["2028-03-01", "2028-02-23", "2028-02-29"],
]) {
  test(
    "seven calendar days before " + date + " explain a 260% increase",
    () => {
      const records = weekEnding(date);
      const [alert] = detect(records);
      assert.equal(alert.baselineStart, start);
      assert.equal(alert.baselineEnd, end);
      assert.equal(alert.baselineSum, 350000);
      assert.equal(alert.baseline, 50000);
      assert.equal(alert.cost, 180000);
      assert.equal(alert.excess, 130000);
      assert.equal(alert.increase, 260);
      assert.equal(alert.level, "Critical");
      assert.match(alert.reason, /200%/);
      records.at(-1).cost = 200000;
      assert.equal(detect(records)[0].baselineSum, 350000);
    },
  );
}

test("incomplete windows, zero sums, normal spend and anomalies are distinct", () => {
  const date = "2026-12-08";
  const records = weekEnding(date, "db", 0);
  const checkOutcome = (expected, reason) => {
    const { assessments, assessmentDetails } = report({ ...empty(), records });
    const id = "db@" + date;
    assert.equal(assessments[id], expected);
    assert.match(assessmentDetails[id].reason, reason);
    if (expected !== "anomaly" && expected !== "normal")
      assert.equal(assessmentDetails[id].increaseLabel, undefined);
  };
  checkOutcome("zero_baseline", /zero/i);
  records[0].cost = 70000;
  checkOutcome("anomaly", /Critical/);
  records[7].cost = 11999;
  checkOutcome("normal", /below 20%/);
  records.shift();
  checkOutcome("insufficient_history", /seven preceding/i);
  records.splice(2, 1);
  checkOutcome("missing_days", /2026-12-04/);
  assert.deepEqual(detect(records), []);
});

test("one paisa in the weekly sum cannot round up to the next severity", () => {
  for (const [current, upper, level] of [
    [1200000000, 20, null],
    [1500000000, 50, "Low"],
    [2000000000, 100, "Medium"],
    [3000000000, 200, "High"],
  ]) {
    const records = weekEnding("2026-12-08", "db", 1000000000, current);
    records[0].cost++;
    const { alerts, assessmentDetails } = report({ ...empty(), records });
    const detail = assessmentDetails["db@2026-12-08"];
    assert.ok(detail.increase < upper);
    assert.equal(detail.increaseLabel, `<${upper}%`);
    assert.equal(alerts[0]?.level ?? null, level);
    if (level) assert.equal(alerts[0].increaseLabel, detail.increaseLabel);
  }
});

test("a fractional average never moves a charge into a higher band", () => {
  const records = weekEnding("2026-12-08", "db", 10000, 15000);
  records[0].cost++;
  const [alert] = detect(records);
  assert.equal(alert.baselineSum, 70001);
  assert.equal(alert.baseline, 10000);
  assert.equal(alert.excess, 5000);
  assert.equal(alert.level, "Low");
  assert.equal(alert.increaseLabel, "<50%");
  assert.match(alert.reason, /20%.*50%/);
  records[7].cost = 12000;
  assert.deepEqual(detect(records), []);
});

test("resources remain isolated and tied alerts have stable unique IDs", () => {
  const date = "2026-12-08";
  const records = [
    ...weekEnding(date, "z"),
    ...weekEnding(date, "a", 25000, 90000),
    ...weekEnding(date, "normal", 180000),
    { resource: "z", date: "2026-11-30", cost: 999999 },
  ];
  const expected = detect(records);
  assert.deepEqual(
    expected.map((a) => a.id),
    ["a@" + date, "z@" + date],
  );
  assert.deepEqual(
    expected.map((a) => a.baseline),
    [25000, 50000],
  );
  assert.deepEqual(detect([...records.reverse(), ...records]), expected);
});

test("late CSV backfill and replay produce the same alert as ordered input", () => {
  const rows = weekEnding("2026-12-08").map((r) =>
    [r.date, r.resource, "AWS", "Compute", r.cost / 100].join(","),
  );
  const load = (state, data) => importCsv(state, [header, ...data].join("\n"));
  const ordered = empty();
  const late = empty();
  load(ordered, rows);
  load(
    late,
    [7, 0, 4, 2, 6, 1, 5].map((i) => rows[i]),
  );
  assert.equal(report(late).assessments["db@2026-12-08"], "missing_days");
  assert.equal(report(late).alerts.length, 0);
  assert.equal(load(late, [rows[3]]), 1);
  assert.equal(load(late, rows), 0);
  assert.deepEqual(report(late).alerts, report(ordered).alerts);
  assert.equal(report(late).alerts.length, 1);
});

test("money precision and invalid values", () => {
  assert.equal(money("10.01"), 1001);
  for (const value of ["1.005", "-1", "Infinity", "1e5", ""])
    assert.throws(() => money(value));
});

const header = "date,resource,provider,service,cost";
const first = "2026-12-01,api-prod-01,AWS,Compute,10.01";

test("invalid second cost identifies the field and rolls back the whole import", () => {
  const state = empty();
  importCsv(state, header + "\n2026-11-30,db,GCP,Storage,0");
  const before = structuredClone(state);
  for (const cost of ["-1", "abc", "1.005", "", "1e5", "123456789"]) {
    const input = [
      header,
      first,
      "",
      "2026-12-02,private-name,AWS,Compute," + cost,
    ];
    assert.throws(
      () => change(state, { action: "import", csv: input.join("\n") }),
      (err) => {
        assert.equal(err.status, 400);
        assert.equal(err.code, "CSV_VALIDATION");
        assert.equal(err.record, 2);
        assert.equal(err.field, "cost");
        assert.match(err.message, /Record 2.*cost/i);
        assert.doesNotMatch(err.message, /private-name/);
        if (cost) assert.ok(!err.message.includes(cost));
        return true;
      },
    );
    assert.deepEqual(state, before);
  }
});

test("missing and invalid cells identify the exact CSV field", () => {
  const fields = header.split(",");
  const invalid = ["2026-02-30", "bad/name", "Other", "bad/service", "1.001"];
  for (const [i, field] of fields.entries()) {
    for (const value of ["", invalid[i]]) {
      const row = first.split(",");
      row[i] = value;
      assert.throws(() => importCsv(empty(), header + "\n" + row.join(",")), {
        status: 400,
        record: 1,
        field,
      });
    }
  }
  assert.throws(
    () => importCsv(empty(), header + "\n2026-12-02,db,AWS,Compute"),
    {
      status: 400,
      record: 1,
      field: "cost",
    },
  );
});

test("file and row errors avoid invented field names and parser details", () => {
  for (const input of [
    header,
    "bad-header\n" + first,
    header + '\n"private-value',
  ]) {
    assert.throws(() => importCsv(empty(), input), {
      status: 400,
      code: "CSV_VALIDATION",
      record: null,
      field: null,
    });
  }
  assert.throws(() => importCsv(empty(), header + "\n" + first + ",extra"), {
    status: 400,
    record: 1,
    field: null,
  });
});

test("conflicts within one file identify the changed field and save nothing", () => {
  for (const [field, row] of [
    ["provider", first.replace("AWS", "Azure")],
    ["service", first.replace("Compute", "Storage")],
    ["cost", first.replace("10.01", "10.02")],
  ]) {
    const state = empty();
    assert.throws(() => importCsv(state, [header, first, row].join("\n")), {
      status: 409,
      code: "CSV_CONFLICT",
      record: 2,
      field,
    });
    assert.deepEqual(state, empty());
  }
});

test("budget validation keeps positive amounts in paise and rejects invalid amounts", () => {
  const state = empty();
  const budget = (amount) =>
    change(state, { action: "budget", month: "2026-12", amount });
  for (const value of ["0", "-1", "1.005"])
    assert.throws(() => budget(value), { status: 400 });
  assert.deepEqual(state, empty());
  budget("10.01");
  assert.equal(state.budgets["2026-12"], 1001);
});

test("invalid warning settings leave amount, history and version unchanged", () => {
  const state = empty();
  const body = { action: "budget", month: "2028-02", amount: "123.45" };
  change(state, { ...body, warningPercent: 80 });
  const before = structuredClone(state);
  for (const warningPercent of [
    0,
    100,
    -1,
    2.5,
    "80",
    true,
    {},
    [],
    undefined,
    NaN,
  ]) {
    assert.throws(
      () => change(state, { ...body, amount: "10", warningPercent }),
      { status: 400 },
    );
    assert.deepEqual(state, before);
  }
});

test("budget warnings are optional and isolated by month", () => {
  const state = empty();
  const body = { action: "budget", month: "2028-02", amount: "123.45" };
  change(state, body);
  assert.equal(state.budgetWarnings?.[body.month], undefined);
  change(state, { ...body, warningPercent: 1 });
  change(state, { ...body, month: "2028-03", warningPercent: 99 });
  change(state, { ...body, amount: "42.01" });
  assert.equal(state.budgets[body.month], 4201);
  assert.deepEqual(state.budgetWarnings, { "2028-02": 1, "2028-03": 99 });
  change(state, { ...body, warningPercent: null });
  assert.deepEqual(state.budgetWarnings, { "2028-03": 99 });
  assert.equal(state.version, 5);
  assert.equal(state.history.length, 5);
});

test("sample report is deterministic and reimport is a no-op", () => {
  const state = empty();
  assert.equal(importCsv(state, csv), 110);
  assert.equal(importCsv(state, csv), 0);
  assert.equal(
    state.records.reduce((s, r) => s + r.cost, 0),
    5402800,
  );
  assert.deepEqual(
    report(state).alerts.map((a) => a.level),
    ["Critical", "High", "Medium", "Low"],
  );
});
test("invalid calendar dates and conflicting metadata", () => {
  for (const input of [
    csv.replace("2026-12-01", "2026-02-30"),
    csv.replace("AWS", "Azure"),
    csv.replace("cost", "amount"),
  ]) {
    const state = empty();
    assert.throws(() => importCsv(state, input));
    assert.equal(state.records.length, 0);
  }
});
