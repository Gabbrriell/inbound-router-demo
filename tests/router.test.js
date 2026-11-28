// Run with: node tests/router.test.js  (no dependencies)
const assert = require("node:assert/strict");
const CONFIG = require("../js/config.js");
const { createRouter, parseSize, normalizeDomain } = require("../js/router.js");
const { getSlots, tzOffsetMinutes } = require("../js/scheduler.js");

const lead = (overrides = {}) => Object.assign({
  first_name: "Test", last_name: "Lead", email: "test@kavkazfreight.ge", company: "Kavkaz Freight",
  company_size: "201-1000", country: "Georgia", role: "Sales / RevOps",
}, overrides);

const tests = [];
const test = (name, fn) => tests.push({ name, fn });

test("parses company size ranges", () => {
  assert.equal(parseSize("201-1000"), 201);
  assert.equal(parseSize("5000+"), 5000);
  assert.equal(parseSize(""), null);
});

test("normalizes email domains", () => {
  assert.equal(normalizeDomain("A@WWW.Example.com"), "example.com");
  assert.equal(normalizeDomain("not-an-email"), "");
});

test("personal email is disqualified", async () => {
  const r = await createRouter(CONFIG).route(lead({ email: "someone@gmail.com" }));
  assert.equal(r.outcome, "disqualified");
});

test("small company goes to nurture", async () => {
  const r = await createRouter(CONFIG).route(lead({ company_size: "1-10" }));
  assert.equal(r.outcome, "nurture");
});

test("existing account routes to its owner", async () => {
  const r = await createRouter(CONFIG).route(lead({ email: "x@acmelogistics.com" }));
  assert.equal(r.repId, "luka");
  assert.equal(r.reason, "Existing account owner");
});

test("round robin alternates within the pool", async () => {
  const router = createRouter(CONFIG);
  const a = await router.route(lead());
  const b = await router.route(lead());
  const c = await router.route(lead());
  assert.deepEqual([a.repId, b.repId, c.repId], ["nino", "oliver", "nino"]);
});

test("enterprise leads get high priority", async () => {
  const r = await createRouter(CONFIG).route(lead({ company_size: "5000+", country: "United States" }));
  assert.equal(r.repId, "grace");
  assert.equal(r.priority, "high");
});

test("country with no territory rule falls to overflow", async () => {
  const r = await createRouter(CONFIG).route(lead({ country: "Brazil" }));
  assert.equal(r.repId, "sam");
});

test("renamed form field shows up in the trace and the lead can't book", async () => {
  const payload = lead();
  payload.employees = payload.company_size;
  delete payload.company_size;
  const r = await createRouter(CONFIG).route(payload);
  assert.equal(r.outcome, "nurture");
  assert.equal(r.trace[0].status, "warn");
  assert.match(r.trace[0].detail, /company_size/);
});

test("disconnected rep is skipped", async () => {
  const router = createRouter(CONFIG, { isCalendarConnected: (id) => id !== "nino" });
  const r = await router.route(lead());
  assert.equal(r.repId, "oliver");
  assert.ok(r.trace.some((t) => t.status === "warn" && /Nino/.test(t.detail)));
});

test("CRM timeout falls back to round robin", async () => {
  const router = createRouter({ ...CONFIG, crmTimeoutMs: 50 }, { crmLookup: () => new Promise(() => {}) });
  const r = await router.route(lead({ email: "x@acmelogistics.com" }));
  assert.equal(r.outcome, "routed");
  assert.notEqual(r.repId, "luka");
});

test("slots fall inside the rep's working hours, in the rep's timezone, on weekdays", () => {
  const rep = CONFIG.reps.emma; // America/New_York
  const days = getSlots("emma", rep, CONFIG, new Date("2026-12-04T12:00:00Z")); // a Friday
  assert.equal(days.length, CONFIG.daysAhead);
  for (const day of days) {
    for (const slot of day.slots) {
      const local = new Date(slot.getTime() + tzOffsetMinutes(slot, rep.tz) * 60000);
      const hour = local.getUTCHours() + local.getUTCMinutes() / 60;
      assert.ok(hour >= 9 && hour < 17, `slot at ${hour} outside hours`);
      assert.ok(![0, 6].includes(local.getUTCDay()), "weekend slot");
    }
  }
});

(async () => {
  let failed = 0;
  for (const t of tests) {
    try {
      await t.fn();
      console.log(`  ok   ${t.name}`);
    } catch (err) {
      failed++;
      console.log(`  FAIL ${t.name}\n       ${err.message}`);
    }
  }
  console.log(`\n${tests.length - failed}/${tests.length} passed`);
  process.exit(failed ? 1 : 0);
})();
