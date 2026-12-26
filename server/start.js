import { MongoClient } from "mongodb";
import { MongoMemoryServer } from "mongodb-memory-server-core";
import { readFile } from "node:fs/promises";
import { createApp } from "./app.js";
import { change, empty } from "./domain.js";
const demo = process.argv.includes("--demo");
const temporary = demo
  ? await MongoMemoryServer.create({
      instance: {
        args: process.platform === "win32" ? [] : ["--nounixsocket"],
      },
      binary: { version: "7.0.24" },
    })
  : null;
const uri = temporary?.getUri() || process.env.MONGODB_URI;
if (!uri) throw Error("Set MONGODB_URI in .env or run npm run demo.");
const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
try {
  await client.connect();
  const db = client.db("cloudpulse");
  if (demo) {
    const state = empty();
    change(state, {
      action: "import",
      csv: await readFile("sample-data/december.csv", "utf8"),
    });
    change(state, { action: "budget", month: "2026-12", amount: "80000" });
    await db.collection("workspaces").insertOne(state);
  }
  const app = await createApp(db);
  const port = Number(process.env.PORT || 4000);
  const server = app.listen(port, "127.0.0.1", () =>
    console.log(
      "CloudPulse http://127.0.0.1:" + port + (demo ? " (temporary demo)" : ""),
    ),
  );
  const shutdown = () =>
    server.close(async () => {
      await client.close();
      await temporary?.stop();
    });
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
} catch {
  console.error("Startup failed. Check MongoDB connectivity and permissions.");
  await client.close();
  await temporary?.stop();
  process.exitCode = 1;
}
