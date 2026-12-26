import React, { useState } from "react";
import { cash, dateLabel, ratioPercent } from "./format.js";

export function group(rows, key) {
  const totals = new Map();
  for (const r of rows) totals.set(r[key], (totals.get(r[key]) || 0) + r.cost);
  return [...totals];
}

export function Trend({ points, today }) {
  const [selected, select] = useState(null);
  const peak = Math.max(...points.map((p) => p.cost ?? 0));
  const max = Math.max(100, Math.ceil(peak / 100) * 100);
  const x = (i) => 10 + (480 * i) / (points.length - 1);
  const y = (v) => 140 - (130 * v) / max;
  const describe = (i) => {
    const p = points[i];
    return (
      dateLabel(p.date) +
      " · " +
      (p.date > today
        ? "Future date"
        : p.cost == null
          ? "No report"
          : cash(p.cost))
    );
  };
  const latest = points.findLastIndex((p) => p.cost !== null);
  if (latest < 0)
    return (
      <section>
        <h3>Daily spend</h3>
        <p>No billing dates yet.</p>
      </section>
    );
  const index = Math.min(selected ?? latest, points.length - 1);
  const path = points
    .map(({ cost }, i) => {
      if (cost === null) return "";
      const command = points[i - 1]?.cost == null ? "M" : "L";
      return command + x(i) + " " + y(cost);
    })
    .join(" ");
  function inspect(e) {
    const box = e.currentTarget.getBoundingClientRect();
    const position = (((e.clientX - box.left) / box.width) * 500 - 10) / 480;
    select(
      Math.max(
        0,
        Math.min(points.length - 1, Math.round(position * (points.length - 1))),
      ),
    );
  }
  return (
    <section
      className="daily-chart"
      onKeyDown={(e) => {
        if (e.key === "Escape") select(null);
      }}
    >
      <div className="row">
        <h3>Daily spend</h3>
        <output className="chart-value">{describe(index)}</output>
      </div>
      <div className="chart-scale">{cash(max)}</div>
      <svg
        className="trend"
        role="img"
        aria-label="Daily spend by calendar day. Gaps indicate missing reports."
        viewBox="0 0 500 150"
        preserveAspectRatio="none"
        onPointerMove={inspect}
        onPointerDown={inspect}
        onPointerLeave={(e) => {
          if (e.pointerType === "mouse") select(null);
        }}
      >
        {[10, 75, 140].map((line) => (
          <path
            key={line}
            d={"M10 " + line + "H490"}
            stroke="#dfe4ef"
            strokeDasharray="4 4"
          />
        ))}
        <path
          d={path}
          fill="none"
          stroke="#6245dc"
          strokeWidth="2.5"
          vectorEffect="non-scaling-stroke"
        />
        <path
          d={"M" + x(index) + " 5V145"}
          stroke="#7566bf"
          strokeDasharray="3 3"
        />
        {points.map(
          ({ date, cost }, i) =>
            cost !== null && (
              <circle
                key={date}
                cx={x(i)}
                cy={y(cost)}
                r={i === index ? 6 : 3.5}
                fill="#6245dc"
                stroke="white"
                strokeWidth="1.5"
              >
                <title>{describe(i)}</title>
              </circle>
            ),
        )}
      </svg>
      <div className="chart-origin">{cash(0)}</div>
      <div className="chart-axis">
        {[0, Math.floor((points.length - 1) / 2), points.length - 1].map(
          (i) => (
            <span key={i} style={{ left: x(i) / 5 + "%" }}>
              {dateLabel(points[i].date)}
            </span>
          ),
        )}
      </div>
      <input
        type="range"
        min="1"
        max={points.length}
        value={index + 1}
        aria-label="Inspect daily spend"
        aria-valuetext={describe(index)}
        onChange={(e) => select(Number(e.target.value) - 1)}
      />
      <details>
        <summary>Daily amounts and missing dates</summary>
        <ul>
          {points.map((p, i) => (
            <li key={p.date}>{describe(i)}</li>
          ))}
        </ul>
      </details>
    </section>
  );
}

export function Breakdown({ rows, total }) {
  const [selected, select] = useState(null);
  const groups = group(rows, "service").sort((a, b) => b[1] - a[1]);
  const colors = ["#684cef", "#158579", "#d98a21", "#397bc5", "#bd417a"];
  const active = groups.find(([name]) => name === selected);
  let offset = 0;
  const slices = groups.map(([name, value], i) => {
    const start = offset;
    offset += total ? (100 * value) / total : 0;
    const color =
      active && name !== selected ? "#e7e9f0" : colors[i % colors.length];
    return color + " " + start + "% " + offset + "%";
  });
  return (
    <section
      onKeyDown={(e) => {
        if (e.key === "Escape") select(null);
      }}
    >
      <h3>Spend by service</h3>
      <p className="chart-value" aria-live="polite">
        {active ? active[0] + " · " + cash(active[1]) : cash(total) + " total"}
      </p>
      <div className="split">
        <div
          className="ring"
          aria-hidden="true"
          style={{
            background: total
              ? "conic-gradient(" + slices.join(",") + ")"
              : "#e7e9f0",
          }}
        >
          <div>
            <strong>{groups.length}</strong>Services
          </div>
        </div>
        <div className={groups.length > 4 ? "legend many" : "legend"}>
          {groups.map(([name, value], i) => (
            <button
              key={name}
              aria-pressed={selected === name}
              onClick={() => select(selected === name ? null : name)}
            >
              <i style={{ background: colors[i % colors.length] }} />
              <span>
                {name}
                <small>{cash(value)}</small>
              </span>
              <b>{total ? ratioPercent(value, total) : "—"}</b>
            </button>
          ))}
        </div>
      </div>
      {!total && <p>Zero spend recorded. Service shares are unavailable.</p>}
    </section>
  );
}
