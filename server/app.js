import express from "express";
import {
  change,
  check,
  CsvImportError,
  empty,
  report,
  RequestError,
} from "./domain.js";
export async function createApp(db) {
  const collection = db.collection("workspaces");
  await collection.updateOne(
    { _id: "workspace" },
    { $setOnInsert: empty() },
    { upsert: true },
  );
  const read = () => collection.findOne({ _id: "workspace" });
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "600kb" }));
  app.get("/api/workspace", async (req, res) => res.json(report(await read())));
  app.post("/api/actions", async (req, res) => {
    check(req.is("application/json") && req.body, "Expected JSON.", 415);
    const state = await read();
    const version = state.version;
    const stale = "Workspace changed. Refresh and try again.";
    check(req.body.version === version, stale, 409);
    const message = change(state, req.body);
    if (state.version !== version) {
      const result = await collection.replaceOne(
        { _id: "workspace", version },
        state,
      );
      check(result.matchedCount, stale, 409);
    }
    res.json({ message, data: report(state) });
  });
  app.use(express.static("dist"));
  app.use((req, res) => res.status(404).json({ error: "Route not found." }));
  app.use((err, req, res, next) => {
    if (err instanceof CsvImportError) {
      const { code, record, field } = err;
      return res.status(err.status).json({
        error: err.message,
        code,
        record,
        field,
        details: { record, field, message: err.reason },
      });
    }
    if (err instanceof RequestError)
      return res.status(err.status).json({ error: err.message });
    if (err.type === "entity.parse.failed")
      return res.status(400).json({ error: "Invalid JSON." });
    if (Number.isInteger(err.status) && err.status >= 400 && err.status < 500)
      return res.status(err.status).json({ error: "Invalid request." });
    res.status(500).json({ error: "Storage unavailable. Try again." });
  });
  return app;
}
