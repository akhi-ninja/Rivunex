import { test, after } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { JSDOM } from "jsdom";
import { createPlannerServer } from "./serve.mjs";

const server = createPlannerServer().listen(0, "127.0.0.1");
await once(server, "listening");
after(() => server.close());
const base = "http://127.0.0.1:" + server.address().port;
const get = (path, options) => fetch(base + path, options);

test("the initial HTML and JSON agree before JavaScript runs", async () => {
  const { sessions } = await (await get("/api/schedule?format=json")).json();
  const doc = new JSDOM(await (await get("/")).text()).window.document;
  assert.equal(sessions.length, 6);
  assert.deepEqual([...doc.querySelectorAll("article .talk")].map(el => el.textContent),
    sessions.map(s => s.title));
  assert.equal(doc.querySelector(".export").hidden, true);
  assert.match((await get("/style.css")).headers.get("content-type"), /text\/css/);
});

test("hydration reuses articles, filters tracks and restores only known saved IDs", async t => {
  const html = await (await get("/")).text();
  const client = await (await get("/client.js")).text();
  const { window } = new JSDOM(html, { url: base, runScripts: "outside-only" });
  t.after(() => window.close());
  const doc = window.document;
  const first = doc.querySelector("article");
  const visible = () => doc.querySelectorAll("article:not([hidden])").length;
  const key = "rivunex.summit.2027";
  window.localStorage.setItem(key, '["deploy","gone","deploy"]');
  window.eval(client);
  assert.equal(doc.querySelector("article"), first);
  const [, core, , , saved] = doc.querySelectorAll("nav button");
  assert.equal(saved.textContent, "Saved (1)");
  core.click();
  assert.equal(visible(), 2);
  first.querySelector(".save").click();
  assert.deepEqual(JSON.parse(window.localStorage.getItem(key)), ["deploy", "signals"]);
  saved.click();
  assert.equal(visible(), 2);
  const link = doc.querySelector(".export");
  const response = await fetch(link.href);
  assert.match(response.headers.get("content-type"), /text\/calendar/);
  const calendar = await response.text();
  assert.equal(calendar.match(/BEGIN:VEVENT/g).length, 2);
  assert.match(calendar, /UID:signals-/);
  assert.match(calendar, /DTSTART:20270514T191500Z\r\n/);
  for (const button of doc.querySelectorAll("article:not([hidden]) .save")) button.click();
  assert.equal(visible(), 0);
  assert.equal(link.hidden, true);
  assert.match(doc.querySelector(".status").textContent, /No saved sessions/);
});

test("calendar rejects missing, duplicate and unknown sessions", async () => {
  for (const ids of ["", "signals,signals", "deploy,unknown"]) {
    assert.equal((await get("/api/schedule?format=ics&ids=" + ids)).status, 400);
  }
});
