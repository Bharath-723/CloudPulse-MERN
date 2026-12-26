import { request } from "./api.js";
import React, { useEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  Cloud,
  Activity,
  LayoutDashboard,
  ChartNoAxesCombined,
  TriangleAlert,
  Wallet,
  History,
  Upload,
  ArrowUpRight,
  CalendarDays,
  IndianRupee,
  TrendingUp,
  X,
  Database,
  Menu,
  ChevronRight,
} from "lucide-react";
import { Trend, Breakdown } from "./charts";
import { calendarSeries, cash, dateLabel, ratioPercent } from "./format.js";
import { forecastMonth } from "./forecast.js";
import { explore } from "./explorer.js";
import "./style.css";
const pages = {
  Overview: LayoutDashboard,
  "Cost explorer": ChartNoAxesCombined,
  Anomalies: TriangleAlert,
  Budgets: Wallet,
  "Activity log": History,
};
const next = {
  Open: "Investigating",
  Investigating: "Resolved",
  Resolved: "Open",
};
const labels = {
  Open: "Investigate",
  Investigating: "Resolve",
  Resolved: "Reopen",
};
function Table({ heads, children }) {
  return (
    <div
      className="scroll"
      tabIndex={0}
      role="region"
      aria-label="Scrollable results"
    >
      <table>
        <thead>
          <tr>
            {heads.map((h) => (
              <th
                scope="col"
                className={h === "Amount" ? "amount" : undefined}
                key={h}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
const fullDate = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeZone: "UTC",
});

function AnomalyExplanation({ alert: a }) {
  return (
    <div>
      <strong>
        {cash(a.excess)} above average · {a.increaseLabel} increase
      </strong>
      <p>
        Daily cost <b>{cash(a.cost)}</b> compared with a seven-day average of{" "}
        <b>{cash(a.baseline)}</b>.
      </p>
      <small>
        Baseline period · {fullDate.format(new Date(a.baselineStart))}
        {" – "}
        {fullDate.format(new Date(a.baselineEnd))} UTC
      </small>
      <p>
        <b>Severity rule</b> · {a.reason}
      </p>
    </div>
  );
}

function AnomalyRow({ alert: a, open }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <>
      <tr>
        <td>
          <b>{a.resource}</b>
          <small>
            {a.provider} · {a.service}
          </small>
          {a.reason && (
            <button
              type="button"
              className="explain-toggle"
              aria-expanded={expanded}
              aria-label={`Explain increase for ${a.resource} on ${a.date}`}
              onClick={() => setExpanded(!expanded)}
            >
              <ChevronRight size={14} aria-hidden="true" /> Explain increase
            </button>
          )}
        </td>
        <td>{dateLabel(a.date)}</td>
        <td>{cash(a.cost)}</td>
        <td>{cash(a.baseline)}</td>
        <td className="red">+{a.increaseLabel ?? `${a.increase}%`}</td>
        <td>
          <mark className={a.level}>{a.level}</mark>
        </td>
        <td>{a.status}</td>
        <td>
          <button onClick={() => open(a)}>
            {labels[a.status]} <ChevronRight />
          </button>
        </td>
      </tr>
      {expanded && a.reason && (
        <tr className="anomaly-explanation">
          <td colSpan={8}>
            <AnomalyExplanation alert={a} />
          </td>
        </tr>
      )}
    </>
  );
}

function Results({ rows, anomalies, overview, open, viewAll, today }) {
  const [filters, setFilters] = useState({});
  const [requested, setPage] = useState(1);
  const { page, count, items, pages } = overview
    ? { items: rows.slice(0, 5), count: rows.length, pages: 1 }
    : explore(rows, filters, requested);
  const fields = [
    ["provider", "Providers"],
    ["service", "Services"],
    ...(anomalies
      ? [
          ["level", "Severities"],
          ["status", "Statuses"],
        ]
      : []),
  ];
  function update(changes) {
    setFilters(changes);
    setPage(1);
  }
  return (
    <section className="list">
      <div className="row">
        <h3>
          {overview
            ? "Active anomalies"
            : anomalies
              ? "Anomaly history"
              : "Daily charges"}
        </h3>
        {overview ? (
          <button onClick={viewAll}>
            View all <ArrowUpRight />
          </button>
        ) : (
          <span aria-live="polite">
            {count} of {rows.length} results
          </span>
        )}
      </div>
      {!overview && (
        <div className="filters">
          <input
            type="search"
            aria-label="Search resource, provider or service"
            placeholder="Search resource or service"
            value={filters.query ?? ""}
            onChange={(e) => update({ ...filters, query: e.target.value })}
          />
          {fields.map(([key, label]) => (
            <select
              key={key}
              aria-label={label}
              value={filters[key] ?? ""}
              onChange={(e) => update({ ...filters, [key]: e.target.value })}
            >
              <option value="">All {label.toLowerCase()}</option>
              {[...new Set(rows.map((r) => r[key]))].sort().map((v) => (
                <option key={v} value={v}>
                  {v}
                </option>
              ))}
            </select>
          ))}
          <button
            disabled={!Object.values(filters).some(Boolean)}
            onClick={() => update({})}
          >
            Clear filters
          </button>
        </div>
      )}
      {count ? (
        <Table
          heads={
            anomalies
              ? [
                  "Resource",
                  "Date",
                  "Daily cost",
                  "7-day avg",
                  "Increase",
                  "Severity",
                  "Status",
                  "Action",
                ]
              : ["Date", "Resource", "Provider", "Service", "Amount"]
          }
        >
          {items.map((r) =>
            anomalies ? (
              <AnomalyRow key={r.id} alert={r} open={open} />
            ) : (
              <tr key={r.resource + "@" + r.date}>
                <td>
                  <time dateTime={r.date} title={r.date}>
                    {dateLabel(r.date)}
                  </time>
                  {r.date > today && <small>Future</small>}
                </td>
                <td className="resource">{r.resource}</td>
                <td>{r.provider}</td>
                <td className="resource">{r.service}</td>
                <td className="amount">{cash(r.cost)}</td>
              </tr>
            ),
          )}
        </Table>
      ) : (
        <p>
          {rows.length
            ? "No matches. Try clearing the filters."
            : anomalies
              ? "No matching anomalies this month."
              : "No billing records this month."}
        </p>
      )}
      {pages > 1 && (
        <div className="row pagination">
          <button disabled={page === 1} onClick={() => setPage(page - 1)}>
            Previous
          </button>
          <span aria-live="polite">
            Page {page} of {pages}
          </span>
          <button disabled={page === pages} onClick={() => setPage(page + 1)}>
            Next
          </button>
        </div>
      )}
    </section>
  );
}

function Modal({ title, close, submit, busy, error, children, button }) {
  const ref = useRef();
  useEffect(() => {
    const dialog = ref.current;
    const trigger = document.activeElement;
    dialog.showModal();
    return () => {
      dialog.close();
      trigger?.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby="modal-heading"
      onCancel={(e) => (busy ? e.preventDefault() : close())}
    >
      <form onSubmit={submit}>
        <div className="row">
          <h3 id="modal-heading">{title}</h3>
          <button
            type="button"
            aria-label="Close"
            disabled={busy}
            onClick={close}
          >
            <X />
          </button>
        </div>
        {children}
        {error && <p role="alert">{error}</p>}
        <button className="primary" disabled={busy}>
          <span aria-live="polite">
            {busy
              ? button === "Import charges"
                ? "Validating CSV…"
                : "Saving…"
              : button}
          </span>
        </button>
      </form>
    </dialog>
  );
}
function BudgetSummary({ forecast: f, budget, threshold, usage, edit }) {
  const labels = {
    exceeded: "Budget exceeded",
    reached: "Budget reached",
    projected: "Projected to exceed budget",
    threshold: "Early warning reached",
    within: "Within budget",
  };
  const metrics = [
    ["Observed spending", cash(f.total)],
    ["Remaining budget", cash(f.remaining)],
    ["Actual excess", cash(f.actualExcess)],
    [
      "Daily average",
      f.days ? cash(Math.round(f.dailyAverage)) : "Unavailable",
    ],
    [f.complete ? "Month-end total" : "Month-end estimate", cash(f.projected)],
    ["Projected excess", cash(f.projectedExcess)],
  ];
  return (
    <section className="budget">
      <div className="row">
        <div>
          <h3>{budget ? cash(budget) + " monthly budget" : "No budget set"}</h3>
          <p>
            {threshold
              ? "Early warning at " + threshold + "% used"
              : "Early warning off"}
          </p>
        </div>
        <button className="primary" onClick={edit}>
          {budget ? "Edit budget" : "Set budget"}
        </button>
      </div>
      {budget && (
        <>
          <progress
            aria-label="Budget used"
            max="100"
            value={Math.min(f.utilization, 100)}
          />
          <p className="budget-state" data-state={f.warning}>
            {usage} used · {labels[f.warning] ?? "Awaiting billing data"}
          </p>
        </>
      )}
      {budget && f.projected != null && !f.complete && (
        <p>
          Projected usage {ratioPercent(f.projected, budget)} ·{" "}
          {cash(Math.max(0, budget - f.projected))} projected remaining
        </p>
      )}
      <dl className="budget-values">
        {metrics.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <h3>How this is calculated</h3>
      <p>
        {f.days} of {f.monthDays} calendar days reported.
        {f.latest && " Latest observed date " + f.latest + " (UTC)."}
      </p>
      <p>
        {f.days
          ? cash(f.total) +
            " ÷ " +
            f.days +
            " observed days × " +
            f.monthDays +
            " calendar days = " +
            cash(f.projected) +
            (f.complete ? " for the full month." : " estimated.")
          : "A forecast needs at least one observed billing day."}
      </p>
      {f.partialToday && (
        <p>Today's charges are included and may still be incomplete.</p>
      )}
      {f.missing.length > 0 && (
        <details>
          <summary>{f.missing.length} elapsed dates without charges</summary>
          <p>{f.missing.join(", ")}</p>
        </details>
      )}
      <p>
        Missing dates are excluded from the average. Recorded zeros count.
        Partial reports can skew estimates even when every date is present.
      </p>
    </section>
  );
}

function useUtcDate() {
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  useEffect(() => {
    const timer = setInterval(
      () => setDate(new Date().toISOString().slice(0, 10)),
      60000,
    );
    return () => clearInterval(timer);
  }, []);
  return date;
}

const descriptions = {
  Overview: "Monitor cloud spending and investigate unusual charges.",
  "Cost explorer":
    "Search daily charges by resource, provider or service. Amounts are in INR.",
  Anomalies:
    "Compare spending with the previous seven days and track investigations.",
  Budgets:
    "Set a monthly limit and compare observed spending with the month-end forecast.",
  "Activity log":
    "Review imports, budget changes and incident notes across all months.",
};
const eventTime = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "medium",
  timeZone: "UTC",
});

function App() {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButton = useRef(null);
  function closeMenu() {
    setMenuOpen(false);
    menuButton.current?.focus();
  }
  const today = useUtcDate();
  const [data, setData] = useState(null),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false);
  const [page, navigate] = useState("Overview"),
    [selected, setMonth] = useState(""),
    [modal, show] = useState(null);
  useEffect(() => {
    request()
      .then(setData)
      .catch((e) => setError(e.message));
  }, []);
  if (!data)
    return (
      <main className="workspace-state">
        <Cloud size={32} />
        <h1>CloudPulse</h1>
        {error ? (
          <>
            <p role="alert">Unable to load the workspace. {error}</p>
            <button className="primary" onClick={() => location.reload()}>
              Retry
            </button>
          </>
        ) : (
          <p aria-live="polite">Loading charges and budgets…</p>
        )}
      </main>
    );
  const months = [
    ...new Set([
      ...data.records.map((r) => r.date.slice(0, 7)),
      ...Object.keys(data.budgets),
      ...(selected ? [selected] : []),
    ]),
  ]
    .sort()
    .reverse();
  const month = selected || months[0] || today.slice(0, 7);
  const rows = data.records
    .filter((r) => r.date.startsWith(month))
    .sort((a, b) => b.date.localeCompare(a.date));
  const alerts = data.alerts.filter((a) => a.date.startsWith(month));
  const active = alerts.filter((a) => a.status !== "Resolved");
  const budget = data.budgets[month];
  const threshold = data.budgetWarnings?.[month];
  const forecast = forecastMonth(rows, month, today, budget, threshold);
  const { total, days, monthDays, projected, utilization } = forecast;
  const observed = rows.filter((r) => r.date <= today);
  const usage = ratioPercent(
    total,
    budget,
    utilization > 99.5 ? 100 : (threshold ?? 100),
  );
  const overview = page === "Overview";
  const go = (p) => {
    if (menuOpen) closeMenu();
    navigate(p);
    setNotice("");
  };
  function open(item) {
    show(item);
    setError("");
    setNotice("");
  }
  async function save(e) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setBusy(true);
    setError("");
    try {
      let body;
      if (modal === "import") {
        const file = form.get("file");
        if (file.size > 500000) throw Error("File exceeds 500 KB.");
        body = { action: "import", csv: await file.text() };
      } else if (modal === "budget") {
        const warning = form.get("warning");
        body = {
          action: "budget",
          month,
          amount: form.get("amount"),
          warningPercent: warning === "" ? null : Number(warning),
        };
      } else
        body = {
          action: "transition",
          id: modal.id,
          status: next[modal.status],
          note: form.get("note"),
        };
      const result = await request({ ...body, version: data.version });
      setData(result.data);
      setNotice(result.message);
      if (modal === "import") {
        setMonth(
          result.data.records
            .map((r) => r.date.slice(0, 7))
            .sort()
            .at(-1),
        );
        navigate("Overview");
      }
      show(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  const stats = [
    [
      "Observed spend",
      days ? cash(total) : "No data",
      IndianRupee,
      days + " of " + monthDays + " days reported",
    ],
    [
      "Monthly budget",
      budget ? cash(budget) : "Unset",
      Wallet,
      budget ? usage + " used" : "Set a budget",
    ],
    [
      forecast.complete ? "Month-end spend" : "Projected spend",
      cash(projected),
      TrendingUp,
      projected == null
        ? "Awaiting billing data"
        : forecast.projectedExcess > 0
          ? cash(forecast.projectedExcess) + " over budget"
          : forecast.complete
            ? "Full month reported"
            : "Estimate from observed days",
    ],
    [
      "Active anomalies",
      active.length,
      TriangleAlert,
      active.filter((a) => a.level === "Critical").length + " critical",
    ],
  ];

  return (
    <>
      <aside
        onKeyDown={(e) => {
          if (menuOpen && e.key === "Escape") closeMenu();
        }}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget)) setMenuOpen(false);
        }}
      >
        <div className="brand">
          <span>
            <Cloud size={29} />
            <Activity size={15} />
          </span>
          CloudPulse
          <button
            className="menu-toggle"
            ref={menuButton}
            aria-expanded={menuOpen}
            aria-controls="workspace-nav"
            onClick={() => setMenuOpen(!menuOpen)}
          >
            {menuOpen ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}{" "}
            Menu
          </button>
        </div>
        <small>WORKSPACE</small>
        <nav
          id="workspace-nav"
          aria-label="Workspace"
          className={menuOpen ? "open" : ""}
        >
          {Object.entries(pages).map(([name, Icon]) => (
            <button
              key={name}
              aria-current={name === page ? "page" : undefined}
              className={name === page ? "selected" : ""}
              onClick={() => go(name)}
            >
              <Icon />
              {name}
              {name === "Anomalies" && !!active.length && (
                <em>{active.length}</em>
              )}
            </button>
          ))}
        </nav>
        <footer>
          <Database />
          MongoDB workspace
        </footer>
      </aside>
      <main>
        <header>
          <div>
            <h1>{page}</h1>
            <p>{descriptions[page]}</p>
          </div>
          <div className="tools">
            {page !== "Activity log" && page !== "Budgets" && (
              <label>
                <CalendarDays />
                <select
                  aria-label="Billing month"
                  value={month}
                  onChange={(e) => setMonth(e.target.value)}
                >
                  {(months.length ? months : [month]).map((m) => (
                    <option key={m} value={m}>
                      {new Date(m + "-01").toLocaleString("en-US", {
                        month: "short",
                        year: "numeric",
                        timeZone: "UTC",
                      })}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <button className="primary" onClick={() => open("import")}>
              <Upload />
              Import CSV
            </button>
          </div>
        </header>
        {notice && <p role="status">{notice}</p>}
        {forecast.futureDays > 0 &&
          page !== "Activity log" &&
          page !== "Budgets" && (
            <p className="coverage-note">
              {cash(forecast.futureTotal)} across {forecast.futureDays} future
              billing
              {forecast.futureDays === 1 ? " date is" : " dates are"} excluded
              from spend, charts and forecasts until those dates arrive in UTC.
            </p>
          )}
        {overview && (
          <>
            <div className="stats">
              {stats.map(([name, value, Icon, hint], i) => (
                <button
                  key={name}
                  onClick={() =>
                    i === 1
                      ? open("budget")
                      : go(
                          i === 3
                            ? "Anomalies"
                            : i === 2
                              ? "Budgets"
                              : "Cost explorer",
                        )
                  }
                >
                  <span>
                    <i>
                      <Icon />
                    </i>
                    {name}
                  </span>
                  <strong>{value}</strong>
                  <span>
                    {hint}
                    {i === 1 && <ChevronRight />}
                  </span>
                </button>
              ))}
            </div>
            {days ? (
              <div className="charts">
                <Trend
                  key={month}
                  points={calendarSeries(observed, month, monthDays)}
                  today={today}
                />
                <Breakdown
                  key={"services-" + month}
                  rows={observed}
                  total={total}
                />
              </div>
            ) : (
              <section>
                <h3>
                  {data.records.length
                    ? "No observed charges this month"
                    : "Import your first billing report"}
                </h3>
                <p>
                  Choose a billing CSV to view daily spend, services and
                  anomalies. For a sample, use sample-data/december.csv.
                </p>
              </section>
            )}
          </>
        )}
        {(overview || page === "Anomalies" || page === "Cost explorer") && (
          <Results
            key={page + month}
            today={today}
            rows={overview ? active : page === "Anomalies" ? alerts : rows}
            anomalies={page !== "Cost explorer"}
            overview={overview}
            open={open}
            viewAll={() => go("Anomalies")}
          />
        )}
        {page === "Budgets" && (
          <>
            <label className="month-choice">
              Manage billing month
              <input
                type="month"
                min="2000-01"
                max="2099-12"
                value={month}
                onChange={(e) => {
                  if (/^20\d\d-(0[1-9]|1[012])$/.test(e.target.value))
                    setMonth(e.target.value);
                }}
              />
            </label>
            <BudgetSummary
              forecast={forecast}
              budget={budget}
              usage={usage}
              threshold={threshold}
              edit={() => open("budget")}
            />
          </>
        )}
        {page === "Activity log" && (
          <section>
            <h3>Workspace history</h3>
            {!data.history.length && <p>No events yet.</p>}
            {data.history
              .slice()
              .reverse()
              .map((e, i) => (
                <article className="event" key={data.history.length - i}>
                  <div>
                    <strong>
                      {e.status && e.id
                        ? e.id
                        : e.amount != null
                          ? "Budget for " +
                            e.month +
                            " set to " +
                            cash(e.amount) +
                            (e.warning
                              ? " · warning at " + e.warning + "%"
                              : " · warning off")
                          : e.label}
                    </strong>
                    {e.status && <span>{e.status}</span>}
                    {e.note && <p>{e.note}</p>}
                  </div>
                  <time dateTime={e.time}>
                    {eventTime.format(new Date(e.time))} UTC
                  </time>
                </article>
              ))}
          </section>
        )}
        {modal && (
          <Modal
            title={
              modal === "import"
                ? "Import billing data"
                : modal === "budget"
                  ? "Budget · " + month
                  : modal.resource
            }
            close={() => show(null)}
            submit={save}
            busy={busy}
            error={error}
            button={
              modal === "import"
                ? "Import charges"
                : modal === "budget"
                  ? "Save budget"
                  : labels[modal.status]
            }
          >
            {modal === "import" ? (
              <>
                <p>
                  CSV up to 500 KB. Enter INR costs and ISO dates. Identical
                  rows are skipped. Conflicts cancel the import.
                </p>
                <code>date,resource,provider,service,cost</code>
                <label htmlFor="csv-input">Billing report (.csv)</label>
                <input
                  id="csv-input"
                  disabled={busy}
                  type="file"
                  name="file"
                  required
                  accept=".csv"
                  onChange={() => setError("")}
                />
              </>
            ) : modal === "budget" ? (
              <>
                <label>
                  Monthly budget (INR)
                  <input
                    name="amount"
                    type="number"
                    min=".01"
                    max="99999999.99"
                    step=".01"
                    inputMode="decimal"
                    defaultValue={budget ? budget / 100 : ""}
                    required
                  />
                </label>
                <label>
                  Early warning at % used (optional)
                  <input
                    name="warning"
                    type="number"
                    min="1"
                    max="99"
                    step="1"
                    inputMode="numeric"
                    placeholder="Off"
                    defaultValue={threshold ?? ""}
                    aria-describedby="warning-help"
                  />
                </label>
                <p id="warning-help">
                  Enter a whole percentage from 1 to 99. Clear this field to
                  switch off the warning for this month.
                </p>
              </>
            ) : (
              <>
                {modal.reason ? (
                  <>
                    <b>
                      {fullDate.format(new Date(modal.date))} · {modal.level}
                    </b>
                    <AnomalyExplanation alert={modal} />
                  </>
                ) : (
                  <p>
                    {modal.date} · {cash(modal.cost)} vs {cash(modal.baseline)}{" "}
                    historical average
                  </p>
                )}
                <div>
                  {modal.status} → {next[modal.status]}
                </div>
                <textarea
                  aria-label={
                    modal.status === "Investigating"
                      ? "Resolution note"
                      : "Incident note"
                  }
                  name="note"
                  maxLength="240"
                  required={modal.status === "Investigating"}
                  placeholder={
                    modal.status === "Investigating"
                      ? "Resolution note (required)"
                      : "Optional note"
                  }
                />
              </>
            )}
          </Modal>
        )}
      </main>
    </>
  );
}
createRoot(document.getElementById("root")).render(<App />);
