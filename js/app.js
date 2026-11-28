// Connects the form to the router + scheduler, draws the trace panel, handles the toggles.
(function () {
  const CONFIG = window.ROUTER_CONFIG;
  const { createRouter } = window.InboundRouter;
  const { getSlots } = window.MockScheduler;

  const $ = (sel) => document.querySelector(sel);
  const form = $("#demo-form");
  const result = $("#result");
  const traceEl = $("#trace");
  const payloadEl = $("#payload");
  const flags = { earlyInit: false, brokenMapping: false, repDisconnected: false, crmTimeout: false };
  const metrics = { submits: 0, routed: 0, booked: 0 };
  let submittedAt = 0;

  // Country dropdown: every country that has a territory rule, plus a couple that don't
  const countrySelect = $("#country");
  const countries = Object.values(CONFIG.regions).flat().concat(["Brazil", "Other"]).sort((a, b) =>
    a === "Other" ? 1 : b === "Other" ? -1 : a.localeCompare(b));
  countrySelect.innerHTML = `<option value="">Select...</option>` +
    countries.map((c) => `<option>${c}</option>`).join("");

  // Round robin pointer: per-browser storage is fine for a demo, memory if storage is blocked
  const mem = {};
  const rrStore = {
    get(k) { try { const v = localStorage.getItem("rr:" + k); return v === null ? mem[k] : +v; } catch { return mem[k]; } },
    set(k, v) { mem[k] = v; try { localStorage.setItem("rr:" + k, v); } catch { /* storage blocked */ } },
  };

  const router = createRouter(CONFIG, {
    rrStore,
    crmLookup: (domain) => new Promise((resolve) => {
      if (flags.crmTimeout) return; // never answers, router times out
      setTimeout(() => resolve(CONFIG.crmAccounts[domain] || null), 250);
    }),
    isCalendarConnected: (repId, ctx = {}) => {
      if (!flags.repDisconnected) return true;
      if (ctx.isOwner) return false;
      return !(ctx.turn && ctx.queue !== "OVERFLOW");
    },
  });

  // Toggles
  document.querySelectorAll("[data-flag]").forEach((box) => {
    box.addEventListener("change", () => { flags[box.dataset.flag] = box.checked; });
  });

  // Sample leads
  const samples = {
    "emea-mm": { first_name: "Mariam", last_name: "Lomidze", email: "mariam@kavkazfreight.ge", company: "Kavkaz Freight", company_size: "201-1000", country: "Georgia", role: "Sales / RevOps" },
    existing: { first_name: "Giorgi", last_name: "Abashidze", email: "giorgi@acmelogistics.com", company: "Acme Logistics", company_size: "1001-5000", country: "Germany", role: "Finance" },
    "na-ent": { first_name: "Dana", last_name: "Brooks", email: "dana.brooks@summitretail.com", company: "Summit Retail", company_size: "5000+", country: "United States", role: "Founder / Executive" },
    gmail: { first_name: "Alex", last_name: "Smith", email: "alex.smith@gmail.com", company: "Freelance", company_size: "11-50", country: "United Kingdom", role: "Marketing / Marketing Ops" },
    tiny: { first_name: "Nika", last_name: "Gelashvili", email: "nika@tinystudio.co", company: "Tiny Studio", company_size: "1-10", country: "Netherlands", role: "Founder / Executive" },
    unmapped: { first_name: "Lucas", last_name: "Silva", email: "lucas@vidaverde.com.br", company: "Vida Verde", company_size: "51-200", country: "Brazil", role: "Sales / RevOps" },
  };
  document.querySelectorAll("[data-sample]").forEach((btn) => {
    btn.addEventListener("click", () => {
      resetView();
      const s = samples[btn.dataset.sample];
      Object.entries(s).forEach(([name, value]) => { form.elements[name].value = value; });
      form.querySelector("button[type=submit]").focus();
    });
  });

  // Submit
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const errorEl = $("#form-error");
    const missing = [...form.elements].filter((el) => el.required && !String(el.value).trim());
    if (missing.length) {
      errorEl.textContent = "Please fill in all fields.";
      errorEl.hidden = false;
      return;
    }
    errorEl.hidden = true;

    metrics.submits++;
    submittedAt = performance.now();
    const payload = Object.fromEntries(new FormData(form).entries());

    if (flags.brokenMapping) {
      // Someone renamed the field in the form builder; the router config still says company_size
      payload.employees = payload.company_size;
      delete payload.company_size;
    }
    payloadEl.textContent = JSON.stringify(payload, null, 2);
    $("#payload-title").textContent = "Submitted payload";

    if (flags.earlyInit) {
      renderTrace([
        { status: "fail", step: "Init", detail: "Router script ran on page load, before the form was rendered (common with forms injected by Marketo/HubSpot embeds or SPA frameworks). It never attached its submit listener." },
        { status: "fail", step: "Submit", detail: "Form submitted normally to the marketing automation tool. No routing, no calendar. The visitor sees a generic thank-you page." },
        { status: "warn", step: "Fix", detail: "Initialize inside the form tool's ready callback (e.g. MktoForms2.whenReady or HubSpot onFormReady), or re-run init after the SPA renders the form." },
      ]);
      showResult(`<div class="state"><h3>Thanks! We'll be in touch.</h3><p class="muted">This is what the visitor sees when the router never hooked into the form. The lead is in the CRM, but nobody gets a meeting until someone follows up manually.</p><button class="btn" data-action="back">Back to form</button></div>`);
      updateMetrics();
      return;
    }

    showResult(`<div class="state"><div class="spinner"></div><p class="muted">Finding the right person for you...</p></div>`);
    const decision = await router.route(payload);
    renderTrace(decision.trace);

    if (decision.outcome === "routed") {
      metrics.routed++;
      renderScheduler(decision, payload);
    } else if (decision.outcome === "no_rep") {
      showResult(`<div class="state"><h3>Thanks, we'll reach out shortly.</h3><p class="muted">Qualified lead, but no rep was available. In real life this should fire an alert to the sales manager.</p><button class="btn" data-action="back">Back to form</button></div>`);
    } else {
      showResult(`<div class="state"><h3>Thanks for your interest!</h3><p class="muted">We've sent some resources to your inbox. (Not offered a meeting: ${escapeHtml(decision.reason)}.)</p><button class="btn" data-action="back">Back to form</button></div>`);
    }
    updateMetrics();
  });

  function renderScheduler(decision, payload) {
    const days = getSlots(decision.repId, decision.rep, CONFIG);
    const visitorTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const initials = decision.rep.name.split(" ").map((p) => p[0]).join("");

    // Group by the visitor's local day, since that's how they think about it
    const groups = new Map();
    days.forEach((d) => d.slots.forEach((slot) => {
      const key = slot.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(slot);
    }));
    const dayKeys = [...groups.keys()].slice(0, CONFIG.daysAhead);

    showResult(`
      <div class="scheduler">
        <div class="rep">
          <div class="avatar">${initials}</div>
          <div>
            <strong>Hi ${escapeHtml(payload.first_name)}, you're booking with ${escapeHtml(decision.rep.name)}</strong>
            <div class="muted">${escapeHtml(decision.rep.title)}${decision.priority === "high" ? ` <span class="pill">Priority</span>` : ""}</div>
          </div>
        </div>
        <div class="tabs">${dayKeys.map((k, i) => `<button class="tab${i === 0 ? " active" : ""}" data-day="${i}">${k}</button>`).join("")}</div>
        ${dayKeys.map((k, i) => `
          <div class="slots" data-panel="${i}" ${i === 0 ? "" : "hidden"}>
            ${groups.get(k).map((s) => `<button class="slot" data-ts="${s.getTime()}">${s.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</button>`).join("")}
          </div>`).join("")}
        <p class="tz muted">Times shown in your timezone (${visitorTz}). ${escapeHtml(decision.rep.name.split(" ")[0])} works ${CONFIG.workingHours.start}:00-${CONFIG.workingHours.end}:00 ${decision.rep.tz}.</p>
      </div>`);

    result.querySelectorAll(".tab").forEach((tab) => tab.addEventListener("click", () => {
      result.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t === tab));
      result.querySelectorAll(".slots").forEach((p) => { p.hidden = p.dataset.panel !== tab.dataset.day; });
    }));
    result.querySelectorAll(".slot").forEach((btn) => btn.addEventListener("click", () => {
      confirmBooking(decision, payload, new Date(+btn.dataset.ts));
    }));
  }

  function confirmBooking(decision, payload, when) {
    metrics.booked++;
    updateMetrics();
    const secs = ((performance.now() - submittedAt) / 1000).toFixed(1);
    const crmWrite = {
      lead: { email: payload.email, company: payload.company, owner: decision.rep.name, status: "Meeting Booked" },
      event: { subject: `Ledgerline demo: ${payload.company}`, start: when.toISOString(), durationMin: CONFIG.slotMinutes, assignedTo: decision.rep.name },
      attribution: { source: "Inbound demo form", routedBy: decision.reason, territory: decision.region || "Overflow", segment: decision.segment, speedToLeadSeconds: +secs },
    };
    traceEl.insertAdjacentHTML("beforeend", traceItem({ status: "ok", step: "Booked", detail: `Meeting booked ${secs}s after the form was submitted. CRM write below.` }));
    payloadEl.textContent = JSON.stringify(crmWrite, null, 2);
    $("#payload-title").textContent = "CRM write on booking";

    showResult(`
      <div class="state booked">
        <div class="check">&#10003;</div>
        <h3>You're booked!</h3>
        <p><strong>${when.toLocaleString([], { weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" })}</strong><br>with ${escapeHtml(decision.rep.name)}</p>
        <p class="muted">A calendar invite would go to ${escapeHtml(payload.email)} now. Form to booked meeting: ${secs}s.</p>
        <button class="btn" data-action="back">Book another</button>
      </div>`);
  }

  // Helpers
  function showResult(html) {
    form.hidden = true;
    result.hidden = false;
    result.innerHTML = html;
    const back = result.querySelector("[data-action=back]");
    if (back) back.addEventListener("click", resetView);
  }

  function resetView() {
    result.hidden = true;
    result.innerHTML = "";
    form.hidden = false;
  }

  function traceItem(t) {
    const icon = { ok: "&#10003;", warn: "!", fail: "&#10005;" }[t.status];
    return `<li class="t-${t.status}"><span class="ic">${icon}</span><div><strong>${escapeHtml(t.step)}</strong><p>${escapeHtml(t.detail)}</p></div></li>`;
  }

  function renderTrace(items) {
    traceEl.innerHTML = items.map(traceItem).join("");
  }

  function updateMetrics() {
    $("#m-submits").textContent = metrics.submits;
    $("#m-routed").textContent = metrics.routed;
    $("#m-booked").textContent = metrics.booked;
    $("#m-conv").textContent = metrics.submits ? Math.round((metrics.booked / metrics.submits) * 100) + "%" : "0%";
  }

  function escapeHtml(s) {
    return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  $("#reset").addEventListener("click", () => {
    metrics.submits = metrics.routed = metrics.booked = 0;
    updateMetrics();
    form.reset();
    resetView();
    document.querySelectorAll("[data-flag]").forEach((b) => { b.checked = false; flags[b.dataset.flag] = false; });
    try { Object.keys(localStorage).filter((k) => k.startsWith("rr:")).forEach((k) => localStorage.removeItem(k)); } catch { /* ignore */ }
    Object.keys(mem).forEach((k) => delete mem[k]);
    traceEl.innerHTML = `<li class="empty">Submit the form to see the routing decision.</li>`;
    payloadEl.textContent = "{}";
    $("#payload-title").textContent = "Submitted payload";
  });
})();
