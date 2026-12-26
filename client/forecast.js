function paise(value) {
  if (!Number.isSafeInteger(value) || value < 0)
    throw new RangeError(
      "Expected non-negative whole paise within the safe range.",
    );
  return value;
}

// today is an explicit UTC date. Keep future charges visible but outside actuals.
export function forecastMonth(records, month, today, budget, threshold) {
  if (
    !/^20\d{2}-(0[1-9]|1[0-2])$/.test(month) ||
    !/^\d{4}-\d{2}-\d{2}$/.test(today) ||
    !Number.isFinite(Date.parse(today)) ||
    new Date(today).toISOString().slice(0, 10) !== today
  )
    throw new RangeError("Invalid month or UTC date.");
  if (budget != null && !paise(budget))
    throw new RangeError("Budget must be positive.");
  if (
    threshold != null &&
    (!Number.isInteger(threshold) || threshold < 1 || threshold > 99)
  )
    throw new RangeError("Warning must be a whole percentage from 1 to 99.");

  const monthDays = new Date(
    Date.UTC(+month.slice(0, 4), +month.slice(5), 0),
  ).getUTCDate();
  const observed = new Set();
  const future = new Set();
  let total = 0;
  let futureTotal = 0;
  let latest = null;
  for (const { date, cost } of records) {
    if (date.slice(0, 7) !== month) continue;
    if (date > today) {
      future.add(date);
      futureTotal = paise(futureTotal + paise(cost));
    } else {
      observed.add(date);
      total = paise(total + paise(cost));
      if (!latest || date > latest) latest = date;
    }
  }

  const missing = [];
  for (let day = 1; day <= monthDays; day++) {
    const date = month + "-" + String(day).padStart(2, "0");
    if (date >= today) break;
    if (!observed.has(date)) missing.push(date);
  }
  const days = observed.size;
  const partialToday = observed.has(today);
  // Integer division rounds once, including ties and large products.
  const projected = days
    ? paise(
        Number(
          (BigInt(total) * BigInt(monthDays) + BigInt(Math.floor(days / 2))) /
            BigInt(days),
        ),
      )
    : null;
  let warning = null;
  if (budget != null && days) {
    if (total > budget) warning = "exceeded";
    else if (total === budget) warning = "reached";
    else if (projected > budget) warning = "projected";
    else if (
      threshold != null &&
      100n * BigInt(total) >= BigInt(threshold) * BigInt(budget)
    )
      warning = "threshold";
    else warning = "within";
  }
  return {
    total,
    days,
    monthDays,
    latest,
    missing,
    futureTotal,
    futureDays: future.size,
    partialToday,
    complete: days === monthDays && !partialToday,
    dailyAverage: days ? total / days : null,
    projected,
    utilization: budget == null ? null : Number(100n * BigInt(total)) / budget,
    remaining: budget == null ? null : Math.max(budget - total, 0),
    actualExcess: budget == null ? null : Math.max(total - budget, 0),
    projectedExcess:
      budget == null || projected == null
        ? null
        : Math.max(projected - budget, 0),
    warning,
  };
}
