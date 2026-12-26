// Synthetic CPU measurements only. No network, database, or browser time.
import { empty, importCsv, report } from "../server/domain.js";
import { forecastMonth } from "../client/forecast.js";
function median(fn) {
  fn();
  const samples = Array.from({ length: 9 }, () => {
    const start = performance.now();
    fn();
    return performance.now() - start;
  });
  return +samples.sort((a, b) => a - b)[4].toFixed(3);
}
for (const rows of [100, 1000, 3000]) {
  const csv = [
    "date,resource,provider,service,cost",
    ...Array.from({ length: rows }, (_, i) => {
      const day = (i % 30) + 1;
      return (
        "2026-04-" +
        String(day).padStart(2, "0") +
        ",vm-" +
        Math.floor(i / 30) +
        ",AWS,Compute," +
        (day === 30 ? 350 : 100)
      );
    }),
  ].join("\n");
  const data = empty();
  importCsv(data, csv);
  console.log({
    rows,
    importMs: median(() => importCsv(empty(), csv)),
    reportMs: median(() => report(data)),
    forecastMs: median(() =>
      forecastMonth(data.records, "2026-04", "2026-05-01"),
    ),
    responseBytes: Buffer.byteLength(JSON.stringify(report(data))),
  });
}
