// Fake scheduler. Slots come from the rep's working hours in their timezone,
// the page then shows them in the visitor's timezone.
// No real calendar, busy slots are picked with a hash so they stay the same on reload.
(function (root) {
  function tzOffsetMinutes(date, timeZone) {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone, hourCycle: "h23",
      year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit",
    }).formatToParts(date);
    const m = {};
    parts.forEach((p) => { m[p.type] = p.value; });
    const asUtc = Date.UTC(+m.year, +m.month - 1, +m.day, +m.hour, +m.minute, +m.second);
    return Math.round((asUtc - date.getTime()) / 60000);
  }

  // Wall-clock time in a timezone -> real Date
  function zonedTimeToDate(y, mo, d, h, mi, timeZone) {
    const guess = Date.UTC(y, mo, d, h, mi);
    const off1 = tzOffsetMinutes(new Date(guess), timeZone);
    let ts = guess - off1 * 60000;
    const off2 = tzOffsetMinutes(new Date(ts), timeZone);
    if (off2 !== off1) ts = guess - off2 * 60000;
    return new Date(ts);
  }

  function localYMD(date, timeZone) {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone, year: "numeric", month: "2-digit", day: "2-digit",
    }).formatToParts(date);
    const m = {};
    parts.forEach((p) => { m[p.type] = p.value; });
    return { y: +m.year, m: +m.month - 1, d: +m.day };
  }

  function hash(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function getSlots(repId, rep, config, now = new Date()) {
    const { start, end } = config.workingHours;
    const today = localYMD(now, rep.tz);
    const earliest = now.getTime() + config.minNoticeMinutes * 60000;
    const days = [];

    for (let offset = 0; days.length < config.daysAhead && offset < 21; offset++) {
      const day = new Date(Date.UTC(today.y, today.m, today.d + offset));
      const weekday = day.getUTCDay();
      if (weekday === 0 || weekday === 6) continue; // rep's weekend
      const y = day.getUTCFullYear(), mo = day.getUTCMonth(), d = day.getUTCDate();
      const slots = [];
      for (let mins = start * 60; mins + config.slotMinutes <= end * 60; mins += config.slotMinutes) {
        const when = zonedTimeToDate(y, mo, d, Math.floor(mins / 60), mins % 60, rep.tz);
        if (when.getTime() < earliest) continue;
        const busy = hash(`${repId}|${y}-${mo}-${d}|${mins}`) % 3 === 0;
        if (!busy) slots.push(when);
      }
      if (slots.length) days.push({ repDate: `${y}-${String(mo + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`, slots });
    }
    return days;
  }

  const api = { getSlots, tzOffsetMinutes, zonedTimeToDate, localYMD };
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  } else {
    root.MockScheduler = api;
  }
})(this);
