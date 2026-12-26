const rupees = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
const shortDate = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

export function cash(paise) {
  if (paise == null) return "Unavailable";
  if (!Number.isSafeInteger(paise))
    throw new RangeError("Expected whole paise");
  const value = Math.abs(paise);
  const fraction = value % 100;
  const whole = rupees.format(Math.floor(value / 100));
  return (
    (paise < 0 ? "−₹" : "₹") +
    whole +
    (fraction ? "." + String(fraction).padStart(2, "0") : "")
  );
}

export const dateLabel = (date) => shortDate.format(new Date(date));

// Only the final string leaves this calculation. Inputs are signed whole units.
export function ratioPercent(part, total, boundary = 100) {
  if (part == null || total == null || total === 0) return "Unavailable";
  if (!Number.isSafeInteger(part) || !Number.isSafeInteger(total) || total < 0)
    throw new RangeError("Expected whole units and a positive denominator.");
  const denominator = BigInt(total);
  const scaled = BigInt(Math.abs(part)) * 10000n;
  const quotient = scaled / denominator;
  const remainder = scaled % denominator;
  const rounded = quotient + (2n * remainder >= denominator ? 1n : 0n);
  const signed = part < 0 ? -rounded : rounded;
  if (boundary != null && signed === BigInt(boundary) * 100n) {
    const difference = BigInt(part) * 100n - BigInt(boundary) * denominator;
    if (difference !== 0n)
      return (difference < 0n ? "<" : ">") + boundary + "%";
  }
  return (
    (signed < 0n ? "-" : "") +
    rounded / 100n +
    "." +
    String(rounded % 100n).padStart(2, "0") +
    "%"
  );
}

// Compatibility for callers that already have a percentage in decimal units.
const decimalPercent = new Intl.NumberFormat("en-US", {
  useGrouping: false,
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
export function percent(value, boundary = 100) {
  if (value == null) return "Unavailable";
  const display = decimalPercent.format(value);
  if (value < boundary && Number(display) === boundary)
    return "<" + boundary + "%";
  if (value > boundary && Number(display) === boundary)
    return ">" + boundary + "%";
  return display + "%";
}

export function calendarSeries(rows, month, length) {
  const values = Array(length).fill(null);
  for (const r of rows) {
    if (r.date.slice(0, 7) !== month) continue;
    const index = Number(r.date.slice(8)) - 1;
    values[index] = (values[index] ?? 0) + r.cost;
  }
  return values.map((cost, i) => ({
    date: month + "-" + String(i + 1).padStart(2, "0"),
    cost,
  }));
}
