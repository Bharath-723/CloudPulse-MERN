import { test } from "node:test";
import assert from "node:assert/strict";
import { request } from "../client/api.js";
for (const [status, body] of [
  [502, "<html>internal details</html>"],
  [200, ""],
  [200, "{}"],
  [500, '{"error":"secret"}'],
]) {
  test("safe response handling " + status + " " + body.length, async (t) => {
    t.mock.method(
      globalThis,
      "fetch",
      async () => new Response(body, { status }),
    );
    await assert.rejects(
      request(),
      /^Error: Unexpected server response\. Refresh to confirm the workspace state before retrying\.$/,
    );
  });
}
test("CSV correction survives the HTTP adapter", async (t) => {
  t.mock.method(globalThis, "fetch", async () =>
    Response.json(
      {
        code: "CSV_VALIDATION",
        record: 2,
        field: "cost",
        details: { message: "Invalid amount" },
      },
      { status: 400 },
    ),
  );
  await assert.rejects(
    request({ action: "import" }),
    /Record 2 — cost — Invalid amount/,
  );
});
