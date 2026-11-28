// Routing logic. Takes the form data, decides if the lead gets a meeting and with who.
// Every step goes into `trace` so you can see why a lead ended up where it did.
(function (root) {
  function parseSize(value) {
    if (value === undefined || value === null || value === "") return null;
    const match = String(value).match(/\d+/);
    return match ? parseInt(match[0], 10) : null;
  }

  function segmentFor(size, config) {
    const seg = config.segments.find((s) => size >= s.min && size <= s.max);
    return seg ? seg.name : null;
  }

  function regionFor(country, config) {
    if (!country) return null;
    for (const [region, countries] of Object.entries(config.regions)) {
      if (countries.includes(country)) return region;
    }
    return null;
  }

  function normalizeDomain(email) {
    const at = String(email || "").trim().toLowerCase().split("@");
    if (at.length !== 2 || !at[1].includes(".")) return "";
    return at[1].replace(/^www\./, "");
  }

  function withTimeout(promise, ms) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`timed out after ${ms}ms`)), ms);
      Promise.resolve(promise).then(
        (v) => { clearTimeout(timer); resolve(v); },
        (e) => { clearTimeout(timer); reject(e); }
      );
    });
  }

  function memoryStore() {
    const data = {};
    return { get: (k) => data[k], set: (k, v) => { data[k] = v; } };
  }

  function createRouter(config, deps = {}) {
    const crmLookup = deps.crmLookup || (async (domain) => config.crmAccounts[domain] || null);
    const rrStore = deps.rrStore || memoryStore();
    const isCalendarConnected = deps.isCalendarConnected || (() => true);

    async function route(payload) {
      const trace = [];
      const log = (status, step, detail) => trace.push({ status, step, detail });
      const field = (key) => payload[config.fieldMap[key]];
      const done = (result) => Object.assign({ trace }, result);

      // 1. Field mapping
      const missing = Object.entries(config.fieldMap)
        .filter(([, name]) => payload[name] === undefined)
        .map(([key, name]) => `${name} (${key})`);
      if (missing.length) {
        log("warn", "Field mapping",
          `Router expected ${missing.join(", ")} but the form sent: ${Object.keys(payload).join(", ")}. ` +
          `Check the form's field API names against the router's field mapping.`);
      } else {
        log("ok", "Field mapping", "All mapped fields found in the submission.");
      }

      // 2. Qualification
      const email = String(field("email") || "").trim().toLowerCase();
      const domain = normalizeDomain(email);
      if (!domain) {
        log("fail", "Qualification", `"${email}" isn't a valid email, so the lead can't be matched or routed.`);
        return done({ outcome: "disqualified", reason: "Invalid email" });
      }
      if (config.personalDomains.includes(domain)) {
        log("fail", "Qualification", `${domain} is a personal email domain. Sent to nurture, no meeting offered.`);
        return done({ outcome: "disqualified", reason: "Personal email" });
      }
      const role = field("role");
      if (config.disqualifiedRoles.includes(role)) {
        log("fail", "Qualification", `Role "${role}" is excluded from booking.`);
        return done({ outcome: "disqualified", reason: `Role: ${role}` });
      }
      const size = parseSize(field("companySize"));
      if (size === null) {
        log("warn", "Qualification",
          "Company size is missing, so the lead can't be qualified or segmented. " +
          "It falls to nurture instead of booking. (If this happens a lot, check the field mapping first.)");
        return done({ outcome: "nurture", reason: "Missing company size" });
      }
      if (size < config.minCompanySize) {
        log("fail", "Qualification", `Company size ${field("companySize")} is under the ${config.minCompanySize}+ threshold. Sent to nurture.`);
        return done({ outcome: "nurture", reason: "Company too small" });
      }
      log("ok", "Qualification", `Business domain (${domain}), size ${field("companySize")}, role "${role || "n/a"}". Qualified.`);

      // 3. Territory + segment
      const country = field("country");
      const region = regionFor(country, config);
      const segment = segmentFor(size, config);
      if (!region) {
        log("warn", "Territory", `No territory rule covers "${country || "(blank)"}". Using the overflow queue.`);
      } else {
        log("ok", "Territory", `${country} -> ${region}, ${size}+ employees -> ${segment}.`);
      }
      const priority = segment === "Enterprise" ? "high" : "normal";

      // 4. Existing account match (account ownership beats round robin)
      try {
        const account = await withTimeout(crmLookup(domain), config.crmTimeoutMs);
        if (account) {
          const owner = config.reps[account.owner];
          if (owner && isCalendarConnected(account.owner, { isOwner: true })) {
            log("ok", "Account match", `${domain} matches existing account "${account.account}". Routed to the account owner, ${owner.name}.`);
            return done({ outcome: "routed", repId: account.owner, rep: owner, region, segment, priority, reason: "Existing account owner", account: account.account });
          }
          log("warn", "Account match",
            `${domain} matches "${account.account}", but the owner's calendar isn't connected. ` +
            `Falling back to round robin so the lead still gets a meeting.`);
        } else {
          log("ok", "Account match", `No existing account for ${domain}. New logo, using round robin.`);
        }
      } catch (err) {
        log("warn", "Account match", `CRM lookup failed (${err.message}). Falling back to round robin.`);
      }

      // 5. Round robin, skipping reps who can't take meetings
      const tryQueue = (key) => {
        const pool = config.queues[key] || [];
        const start = rrStore.get(key) || 0;
        for (let i = 0; i < pool.length; i++) {
          const idx = (start + i) % pool.length;
          const repId = pool[idx];
          if (!isCalendarConnected(repId, { turn: i === 0, queue: key })) {
            log("warn", "Round robin", `${config.reps[repId].name} was next in ${key} but their calendar is disconnected. Skipped.`);
            continue;
          }
          rrStore.set(key, (idx + 1) % pool.length);
          return repId;
        }
        return null;
      };

      const queueKey = region && segment ? `${region}-${segment}` : "OVERFLOW";
      let repId = tryQueue(queueKey);
      if (repId) {
        log("ok", "Round robin", `Assigned to ${config.reps[repId].name} from the ${queueKey} pool.`);
        return done({ outcome: "routed", repId, rep: config.reps[repId], region, segment, priority, reason: `Round robin (${queueKey})` });
      }
      if (queueKey !== "OVERFLOW") {
        log("warn", "Round robin", `Nobody available in ${queueKey}. Trying the overflow queue.`);
        repId = tryQueue("OVERFLOW");
        if (repId) {
          log("ok", "Round robin", `Assigned to ${config.reps[repId].name} from overflow.`);
          return done({ outcome: "routed", repId, rep: config.reps[repId], region, segment, priority, reason: "Overflow queue" });
        }
      }
      log("fail", "Round robin", "No rep available anywhere. Lead qualified but can't book, someone should get alerted.");
      return done({ outcome: "no_rep", reason: "No available rep", region, segment });
    }

    return { route };
  }

  const api = { createRouter, parseSize, segmentFor, regionFor, normalizeDomain, withTimeout, memoryStore };
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  } else {
    root.InboundRouter = api;
  }
})(this);
