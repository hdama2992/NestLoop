import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

async function source(path) {
  return readFile(new URL(path, root), "utf8");
}

test("ships the agreed occupied-home MVP flows", async () => {
  const app = await source("app/NestLoopApp.tsx");

  assert.match(app, /Find a room/);
  assert.match(app, /Post a vacancy/);
  assert.match(app, /I’m interested/);
  assert.match(app, /Send interest/);
  assert.match(app, /Interested people/);
  assert.match(app, /WhatsApp handoff requested/);
  assert.match(app, /Mark as filled/);
  assert.match(app, /Bellandur pilot · 18\+/);
});

test("uses room-marketplace language instead of job language", async () => {
  const app = await source("app/NestLoopApp.tsx");
  const schema = await source("db/schema.ts");
  const migration = await source("drizzle/0000_loud_ink.sql");

  assert.doesNotMatch(app, />Apply\b/i);
  assert.doesNotMatch(app, /\bApplications?\b/);
  assert.doesNotMatch(app, /\bApplicants?\b/);
  assert.match(schema, /interestRequests/);
  assert.match(schema, /interest_request_id/);
  assert.match(migration, /CREATE TABLE `interest_requests`/);
  assert.match(migration, /CREATE TABLE `interest_messages`/);
});

test("includes installable app metadata", async () => {
  const manifest = await source("app/manifest.ts");
  const serviceWorker = await source("public/sw.js");

  assert.match(manifest, /display: "standalone"/);
  assert.match(manifest, /short_name: "NestLoop"/);
  assert.match(manifest, /icon-192\.png/);
  assert.match(manifest, /icon-512\.png/);
  assert.match(serviceWorker, /nestloop-shell-v1/);
});
