import { test } from "node:test";
import assert from "node:assert/strict";
import { explore } from "../client/explorer.js";
import {
  calendarSeries,
  cash,
  percent,
  ratioPercent,
} from "../client/format.js";

test("service shares round absolute ties half up and preserve boundary direction", () => {
  assert.equal(ratioPercent(13507, 20000), "67.54%");
  assert.equal(ratioPercent(-13507, 20000), "-67.54%");
  assert.equal(ratioPercent(0, 20000), "0.00%");
  assert.equal(ratioPercent(0, 0), "Unavailable");
  assert.equal(ratioPercent(29999999997000, 1), "2999999999700000.00%");
  assert.equal(ratioPercent(79999, 100000, 80), "<80%");
  assert.equal(ratioPercent(80001, 100000, 80), ">80%");
  assert.equal(ratioPercent(99999, 100000), "<100%");
  assert.equal(ratioPercent(100001, 100000), ">100%");
});

const rows = Array.from({ length: 51 }, (_, i) => ({
  resource: "API-" + String(i).padStart(2, "0"),
  service: i % 2 ? "Database" : "Compute",
  provider: i % 3 ? "AWS" : "Azure",
  level: i < 8 ? "Critical" : "Low",
  status: i < 5 ? "Open" : "Resolved",
  cost: i * 100,
  date: "2028-02-01",
})).reverse();

test("combined case-insensitive search, filters and reset", () => {
  const filters = {
    query: " api-0 ",
    provider: "AWS",
    service: "Compute",
    level: "Critical",
    status: "Open",
  };
  assert.deepEqual(
    explore(rows, filters).items.map((r) => r.resource),
    ["API-02", "API-04"],
  );
  assert.equal(explore(rows, { query: "DaTaBaSe" }).count, 25);
  assert.equal(explore(rows, { query: "absent" }).count, 0);
  assert.equal(explore(rows).count, 51);
});

test("pagination follows filtering, clamps pages, and leaves source totals alone", () => {
  const before = structuredClone(rows);
  assert.equal(explore(rows.slice(0, 25)).pages, 1);
  assert.equal(explore(rows.slice(0, 26)).pages, 2);
  assert.equal(explore(rows, {}, 2).items[0].resource, "API-25");
  assert.equal(explore(rows, {}, 4).items.length, 1);
  assert.equal(explore(rows, { status: "Open" }, 3).page, 1);
  assert.equal(explore([], {}, 2).page, 1);
  assert.deepEqual(rows, before);
  assert.equal(calendarSeries(rows, "2028-02", 29)[0].cost, 127500);
});

test("calendar data distinguishes gaps, dates outside the month and recorded zero", () => {
  const series = calendarSeries(
    [
      { date: "2028-02-01", cost: 0 },
      { date: "2028-02-29", cost: 25 },
      { date: "2028-03-01", cost: 100 },
    ],
    "2028-02",
    29,
  );
  assert.equal(series[0].cost, 0);
  assert.equal(series[1].cost, null);
  assert.equal(series[28].cost, 25);
});

test("format paise, unknown values and boundary percentages", () => {
  assert.equal(cash(123456789), "₹12,34,567.89");
  assert.equal(cash(1), "₹0.01");
  assert.equal(cash(0), "₹0");
  assert.equal(cash(null), "Unavailable");
  assert.equal(percent(null), "Unavailable");
  assert.equal(percent(99.999), "<100%");
  assert.equal(percent(100.001), ">100%");
  assert.equal(percent(79.999, 80), "<80%");
});
