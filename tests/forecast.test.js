import { test } from "node:test";
import assert from "node:assert/strict";
import { forecastMonth } from "../client/forecast.js";
import { ratioPercent } from "../client/format.js";

test("December utilization uses exact paise for display alone", () => {
  const rows = Array.from({ length: 22 }, (_, i) => ({
    date: "2026-12-" + String(i + 1).padStart(2, "0"),
    cost: i ? 0 : 5402800,
  }));
  const f = forecastMonth(rows, "2026-12", "2026-12-25", 8000000, 68);
  assert.equal(f.utilization, 67.535);
  assert.equal(f.warning, "within");
  assert.equal(ratioPercent(f.total, 8000000), "67.54%");
  assert.equal(ratioPercent(f.total - 1, 8000000), "67.53%");
  assert.equal(ratioPercent(f.total + 1, 8000000), "67.54%");
});
import { explore } from "../client/explorer.js";

const charge = (date, cost) => ({
  date,
  cost,
  resource: "db",
  provider: "AWS",
  service: "SQL",
});
const month = "2028-02";
const after = "2028-03-01";
const sample = [charge("2028-02-02", 50000), charge("2028-02-01", 50000)];
const calculate = (rows, budget, threshold, today = after) =>
  forecastMonth(rows, month, today, budget, threshold);

for (const [period, length] of [
  ["2027-02", 28],
  ["2028-02", 29],
  ["2028-04", 30],
  ["2027-12", 31],
]) {
  test("UTC calendar and complete coverage for " + period, () => {
    const rows = Array.from({ length }, (_, i) =>
      charge(period + "-" + String(i + 1).padStart(2, "0"), 123),
    );
    const f = forecastMonth(rows, period, "2029-01-01");
    assert.equal(f.monthDays, length);
    assert.equal(f.days, length);
    assert.equal(f.complete, true);
    assert.equal(f.projected, 123 * length);
    assert.equal(f.missing.length, 0);
  });
}

test("February 2028 acceptance case uses observed dates and integer paise", () => {
  const f = calculate(sample, 1200000);
  assert.equal(f.total, 100000);
  assert.equal(f.days, 2);
  assert.equal(f.dailyAverage, 50000);
  assert.equal(f.projected, 1450000);
  assert.equal(f.remaining, 1100000);
  assert.equal(f.projectedExcess, 250000);
  assert.equal(f.actualExcess, 0);
  assert.equal(f.utilization, 100 / 12);
  assert.equal(f.warning, "projected");
  assert.equal(f.complete, false);
  assert.equal(f.latest, "2028-02-02");
  assert.equal(f.missing.length, 27);
});

test("no data and recorded zero have different forecasts", () => {
  const empty = calculate([], 10000, 1);
  assert.equal(empty.projected, null);
  assert.equal(empty.projectedExcess, null);
  assert.equal(empty.dailyAverage, null);
  assert.equal(empty.warning, null);
  const zero = calculate([charge("2028-02-02", 0)]);
  assert.equal(zero.projected, 0);
  assert.equal(zero.remaining, null);
  assert.equal(zero.utilization, null);
  assert.equal(zero.projectedExcess, null);
  assert.equal(zero.warning, null);
});

test("partial day, missing elapsed dates and future imports stay distinct", () => {
  const rows = [
    charge("2028-02-09", 300),
    charge("2028-01-31", 400),
    charge("2028-02-04", 100),
    charge("2028-02-01", 0),
    { ...charge("2028-02-04", 101), resource: "web" },
  ];
  const f = calculate(rows, undefined, undefined, "2028-02-04");
  assert.deepEqual(f.missing, ["2028-02-02", "2028-02-03"]);
  assert.equal(f.partialToday, true);
  assert.equal(f.futureTotal, 300);
  assert.equal(f.futureDays, 1);
  assert.equal(f.total, 201);
  assert.equal(f.days, 2);
  assert.equal(f.dailyAverage, 100.5);
  assert.equal(f.projected, 2915);
  assert.equal(f.latest, "2028-02-04");
  const future = calculate(rows, 2000, 10, "2027-12-31");
  assert.equal(future.days, 0);
  assert.equal(future.missing.length, 0);
  assert.equal(future.projected, null);
  assert.equal(future.futureTotal, 501);
  assert.equal(future.warning, null);
});

test("warning priority, equality, overrun and off by one paisa", () => {
  const full = (amount, threshold = 80) =>
    calculate(
      Array.from({ length: 29 }, (_, i) =>
        charge("2028-02-" + String(i + 1).padStart(2, "0"), i ? 0 : amount),
      ),
      10000,
      threshold,
    );
  assert.equal(full(7999).warning, "within");
  assert.equal(full(8000).warning, "threshold");
  assert.equal(full(8001).warning, "threshold");
  assert.equal(full(8001, null).warning, "within");
  assert.equal(full(10000).warning, "reached");
  const over = full(10001);
  assert.equal(over.warning, "exceeded");
  assert.equal(over.remaining, 0);
  assert.equal(over.actualExcess, 1);
  assert.equal(over.projectedExcess, 1);
  assert.equal(over.utilization, 100.01);
  assert.equal(calculate(sample, 120000, 50).warning, "projected");
  assert.equal(calculate(sample, 100000, 50).warning, "reached");
  assert.equal(calculate(sample, 99999, 50).warning, "exceeded");
});

test("large amounts, overflow protection and invalid reference dates", () => {
  const big = calculate([charge("2028-02-01", 29999999997000)], 9999999999);
  assert.equal(big.projected, 869999999913000);
  assert.throws(
    () => calculate([charge("2028-02-01", Number.MAX_SAFE_INTEGER)]),
    RangeError,
  );
  assert.throws(() => calculate([charge("2028-02-01", 1.5)]), RangeError);
  assert.throws(() => calculate(sample, 0), RangeError);
  assert.throws(() => calculate(sample, 1, 100), RangeError);
  assert.throws(() => calculate(sample, 1, null, "2028-02-30"), RangeError);
});

test("explorer pages and search do not change monthly finances", () => {
  const rows = Array.from({ length: 35 }, (_, i) => ({
    ...sample[i % 2],
    resource: "db-" + i,
  }));
  const before = calculate(rows, 200000);
  explore(rows, {}, 2);
  explore(rows, { query: "db-3" });
  assert.deepEqual(calculate(rows, 200000), before);
  assert.equal(before.total, 1750000);
});
