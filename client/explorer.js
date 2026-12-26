export const pageSize = 25;

export function explore(rows, filters = {}, requested = 1) {
  const query = (filters.query ?? "").trim().toLowerCase();
  const matches = rows.filter(
    (r) =>
      ["resource", "service", "provider"].some((key) =>
        r[key].toLowerCase().includes(query),
      ) &&
      ["provider", "service", "level", "status"].every(
        (key) => !filters[key] || filters[key] === r[key],
      ),
  );
  matches.sort(
    (a, b) =>
      b.date.localeCompare(a.date) ||
      (b.increase ?? 0) - (a.increase ?? 0) ||
      a.resource.localeCompare(b.resource),
  );
  const count = matches.length;
  const pages = Math.max(1, Math.ceil(count / pageSize));
  const page = Math.min(pages, Math.max(1, requested));
  const start = (page - 1) * pageSize;
  return { count, pages, page, items: matches.slice(start, start + pageSize) };
}
