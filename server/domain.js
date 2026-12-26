import { CsvError, parse } from "csv-parse/sync";
import { ratioPercent } from "../client/format.js";

export class RequestError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

export function check(condition, message, status = 400) {
  if (!condition) throw new RequestError(message, status);
}
export const empty = () => ({
  _id: "workspace",
  version: 0,
  records: [],
  budgets: {},
  history: [],
});
export function money(s) {
  check(
    typeof s === "string" && /^\d{1,8}(\.\d{1,2})?$/.test(s),
    "Enter a non-negative INR amount with up to eight digits and two decimals.",
  );
  return Math.round(Number(s) * 100);
}
const bands = [
  { min: 200, level: "Critical" },
  { min: 100, level: "High" },
  { min: 50, level: "Medium" },
  { min: 20, level: "Low" },
];

function classify(current, sum) {
  if (!sum) return null;
  // Compare against the exact seven-day sum, even for fractional-paisa means.
  const index = bands.findIndex(
    ({ min }) => 700 * current >= (100 + min) * sum,
  );
  const band = bands[index];
  const upper = index < 0 ? bands.at(-1).min : bands[index - 1]?.min;
  const excessNumerator = 7 * current - sum;
  const percent = (100 * excessNumerator) / sum;
  const increaseLabel = ratioPercent(excessNumerator, sum, upper ?? null);
  if (!band)
    return {
      level: null,
      increase: percent,
      increaseLabel,
      reason: `Normal consumption. The change is below ${upper}%.`,
    };
  const { level, min } = band;
  return {
    level,
    baselineSum: sum,
    baseline: Math.round(sum / 7),
    excess: Math.round(excessNumerator / 7),
    increase: percent,
    increaseLabel,
    reason: upper
      ? `${level} applies to increases of at least ${min}% and below ${upper}%.`
      : `${level} applies to increases of at least ${min}%.`,
  };
}

export function severity(current, sum) {
  return classify(current, sum)?.level ?? null;
}

function assess(records) {
  const charges = new Map();
  const firstDate = new Map();
  for (const r of records) {
    charges.set(r.resource + "@" + r.date, r);
    if (!firstDate.has(r.resource) || r.date < firstDate.get(r.resource))
      firstDate.set(r.resource, r.date);
  }

  const assessments = {};
  const assessmentDetails = {};
  const alerts = [];
  for (const [id, r] of charges) {
    const today = Date.parse(r.date);
    const prior = (days) =>
      new Date(today - 86400000 * days).toISOString().slice(0, 10);
    let sum = 0;
    // Looking back from yesterday encounters any internal gap before prehistory.
    for (let d = 1; d <= 7; d++) {
      const date = prior(d);
      const charge = charges.get(r.resource + "@" + date);
      if (!charge) {
        const tooEarly = date < firstDate.get(r.resource);
        assessments[id] = tooEarly ? "insufficient_history" : "missing_days";
        assessmentDetails[id] = {
          reason: tooEarly
            ? "This resource does not yet have seven preceding days of history."
            : `No charge was recorded for this resource on ${date}.`,
        };
        break;
      }
      sum += charge.cost;
    }
    if (assessments[id]) continue;
    const classification = classify(r.cost, sum);
    if (!classification) {
      assessments[id] = "zero_baseline";
      assessmentDetails[id] = {
        reason:
          "The seven-day average is zero, so percentage change is undefined.",
      };
      continue;
    }
    const { increase, increaseLabel, reason, level } = classification;
    assessmentDetails[id] = { increase, increaseLabel, reason };
    assessments[id] = level ? "anomaly" : "normal";
    if (!level) continue;
    alerts.push({
      ...r,
      id,
      baselineStart: prior(7),
      baselineEnd: prior(1),
      ...classification,
      status: "Open",
    });
  }
  alerts.sort(
    (a, b) =>
      b.date.localeCompare(a.date) ||
      b.increase - a.increase ||
      a.id.localeCompare(b.id),
  );
  return { alerts, assessments, assessmentDetails };
}

export function detect(records) {
  return assess(records).alerts;
}
const columns = ["date", "resource", "provider", "service", "cost"];

export class CsvImportError extends RequestError {
  constructor(reason, record = null, field = null, status = 400) {
    const column = field ? " (" + field + ")" : "";
    const location = record === null ? "" : `Record ${record}${column} — `;
    super(location + reason, status);
    this.code = status === 409 ? "CSV_CONFLICT" : "CSV_VALIDATION";
    this.record = record;
    this.field = field;
    this.reason = reason;
  }
}

export function importCsv(state, csv) {
  if (typeof csv !== "string") throw new CsvImportError("Choose a CSV file.");
  let rows;
  try {
    rows = parse(csv, {
      trim: true,
      bom: true,
      skip_empty_lines: true,
      // Check widths below so short rows can identify the missing column.
      relax_column_count: true,
    });
  } catch (err) {
    if (!(err instanceof CsvError)) throw err;
    throw new CsvImportError("Malformed CSV. Check the quotation marks.");
  }
  const header = rows.shift();
  if (
    header?.length !== columns.length ||
    columns.some((name, index) => header[index] !== name)
  )
    throw new CsvImportError("Expected CSV header " + columns.join(",") + ".");
  if (!rows.length)
    throw new CsvImportError("Include at least one data record.");
  const existing = new Map(
    state.records.map((r) => [r.resource + "@" + r.date, r]),
  );
  const resources = new Map(state.records.map((r) => [r.resource, r]));
  const added = [];
  for (const [i, row] of rows.entries()) {
    function fail(field, reason, status) {
      throw new CsvImportError(reason, i + 1, field, status);
    }
    if (row.length > columns.length) fail(null, "Expected five columns.");
    for (const [index, field] of columns.entries()) {
      if (!row[index]?.trim()) fail(field, "This field is required.");
    }
    const [date, resource, provider, service, value] = row;
    if (
      !/^20\d\d-\d\d-\d\d$/.test(date) ||
      !Number.isFinite(Date.parse(date)) ||
      !new Date(date).toISOString().startsWith(date)
    )
      fail(
        "date",
        "Use a valid calendar date from 2000 to 2099 in YYYY-MM-DD format.",
      );
    if (!/^[\w.-]{1,48}$/.test(resource))
      fail(
        "resource",
        "Use 1–48 letters, digits, underscores, dots or hyphens.",
      );
    if (!["AWS", "Azure", "GCP"].includes(provider))
      fail("provider", "Choose AWS, Azure or GCP.");
    if (!/^[\w .-]{1,40}$/.test(service))
      fail(
        "service",
        "Use 1–40 letters, digits, spaces, underscores, dots or hyphens.",
      );
    const meta = resources.get(resource);
    if (meta && meta.provider !== provider)
      fail("provider", "Use the same provider for this resource.", 409);
    if (meta && meta.service !== service)
      fail("service", "Use the same service for this resource.", 409);
    let cost;
    try {
      cost = money(value);
    } catch (err) {
      if (!(err instanceof RequestError)) throw err;
      fail("cost", err.message);
    }
    const key = resource + "@" + date;
    const old = existing.get(key);
    if (old && old.cost !== cost)
      fail(
        "cost",
        "A different charge already exists for this resource and date.",
        409,
      );
    if (old) continue;
    const record = { date, resource, provider, service, cost };
    added.push(record);
    resources.set(resource, record);
    existing.set(key, record);
  }
  if (state.records.length + added.length > 3000)
    throw new CsvImportError("Workspace limit is 3,000 daily records.");
  state.records.push(...added);
  return added.length;
}
export function report(state) {
  const { alerts, assessments, assessmentDetails } = assess(state.records);
  const latest = new Map(state.history.map((e) => [e.id, e]));
  for (const a of alerts) a.status = latest.get(a.id)?.status ?? "Open";
  return { ...state, alerts, assessments, assessmentDetails };
}
export function change(state, body) {
  if (state.history.length >= 4000) {
    // Replays require no history entry. Validate on a copy before rejecting new rows.
    if (
      body.action === "import" &&
      !importCsv({ ...state, records: state.records.slice() }, body.csv)
    )
      return "All rows already imported";
    throw new RequestError(
      "Activity history is full. Back up the workspace and contact the operator before adding events.",
      409,
    );
  }
  const { action, month, id, status } = body;
  let event;
  if (action === "import") {
    const count = importCsv(state, body.csv);
    if (!count) return "All rows already imported";
    event = {
      label: "Imported " + count + " daily charge" + (count === 1 ? "" : "s"),
    };
  } else if (action === "budget") {
    check(
      typeof month === "string" && /^20\d\d-(0[1-9]|1[012])$/.test(month),
      "Invalid month.",
    );
    const amount = money(body.amount);
    check(amount > 0, "Budget must be positive.");
    const changeWarning = Object.hasOwn(body, "warningPercent");
    const warning = body.warningPercent;
    if (changeWarning)
      check(
        warning === null ||
          (Number.isInteger(warning) && warning >= 1 && warning <= 99),
        "Use a whole warning percentage from 1 to 99 or disable the warning.",
      );

    state.budgets[month] = amount;
    let label = "Budget for " + month + " set to ₹" + amount / 100;
    if (changeWarning) {
      if (warning === null) {
        if (state.budgetWarnings) delete state.budgetWarnings[month];
        label += " · warning off";
      } else {
        state.budgetWarnings ??= {};
        state.budgetWarnings[month] = warning;
        label += " · warning at " + warning + "%";
      }
    }
    event = {
      label,
      month,
      amount,
      warning: state.budgetWarnings?.[month] ?? null,
    };
  } else {
    check(action === "transition", "Unknown action.");
    const alert = report(state).alerts.find((a) => a.id === id);
    check(alert, "Alert not found.", 404);
    const next = {
      Open: "Investigating",
      Investigating: "Resolved",
      Resolved: "Open",
    };
    check(status === next[alert.status], "Invalid status change.", 409);
    const note = typeof body.note === "string" ? body.note.trim() : "";
    check(
      note.length <= 240 && (status !== "Resolved" || note.length >= 5),
      "Add a resolution note of 5–240 characters.",
    );
    event = { id, status, note, label: id + " → " + status };
  }
  state.history.push({ ...event, time: new Date().toISOString() });
  state.version++;
  return event.label;
}
