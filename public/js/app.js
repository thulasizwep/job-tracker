// ============================================================
// Main application logic
// ============================================================
import { auth } from "./auth.js";
import { attachUser, detachUser, saveApp, deleteApp, saveSettings, wipeAllApps } from "./db.js";
import {
  $, $$, esc, today, parseISO, dayDiff, addDays, weekStart,
  fmtShort, str, newId, plural, median, toast,
  toCSV, parseCSV
} from "./ui.js";
import { DEFAULT_SETTINGS } from "./config.js";

/* ---------- Constants ---------- */
const MONTHS_LONG = ["January","February","March","April","May","June","July","August","September","October","November","December"];
const STATUSES = [
  { k:"saved", l:"Saved" }, { k:"applied", l:"Applied" }, { k:"screen", l:"Screening" },
  { k:"interview", l:"Interview" }, { k:"offer", l:"Offer" },
  { k:"rejected", l:"Rejected" }, { k:"withdrawn", l:"Withdrawn" }
];
const SOURCES = ["LinkedIn","Company site","Referral","Recruiter","Job board","Other"];
const RESP = ["screen","interview","offer","rejected"];

/* ---------- State ---------- */
const state = {
  apps: [],
  settings: { ...DEFAULT_SETTINGS },
  loaded: false,
  editingId: null,
  uid: null
};

/* ---------- Normalisation ---------- */
function cleanSettings(s) {
  s = s || {};
  const n = (v, lo, hi, d) => {
    v = Math.round(Number(v));
    return isFinite(v) && v >= lo && v <= hi ? v : d;
  };
  return {
    weeklyApps:        n(s.weeklyApps, 1, 100, DEFAULT_SETTINGS.weeklyApps),
    monthlyInterviews: n(s.monthlyInterviews, 1, 50, DEFAULT_SETTINGS.monthlyInterviews),
    followDays:        n(s.followDays, 3, 60, DEFAULT_SETTINGS.followDays)
  };
}

function normalizeApp(r) {
  if (!r || typeof r !== "object") return null;
  const company = str(r.company, 120);
  const role = str(r.role, 160);
  if (!company || !role) return null;
  const status = STATUSES.some(s => s.k === r.status) ? r.status : "applied";
  const appliedOn = parseISO(r.appliedOn) ? r.appliedOn : today();
  let hist = Array.isArray(r.history) ? r.history.map(h => {
    h = h || {};
    return { s: STATUSES.some(x => x.k === h.s) ? h.s : null, d: parseISO(h.d) ? h.d : null };
  }).filter(h => h.s && h.d).slice(0, 40) : [];
  if (!hist.length) hist = [{ s: status, d: appliedOn }];
  return {
    id: /^a_[A-Za-z0-9_-]{3,60}$/.test(r.id || "") ? r.id : newId(),
    company, role,
    source: SOURCES.includes(r.source) ? r.source : "Other",
    status, appliedOn,
    link: /^https:\/\//i.test(r.link || "") ? str(r.link, 500) : "",
    notes: str(r.notes, 600),
    lastFollowUp: parseISO(r.lastFollowUp) ? r.lastFollowUp : "",
    updatedAt: str(r.updatedAt, 40) || new Date().toISOString(),
    history: hist
  };
}

/* ---------- Stats ---------- */
const appliedList = apps => apps.filter(a => a.status !== "saved");
const firstResponse = a => (a.history.find(e => RESP.includes(e.s)) || {}).d || null;
const reached = (a, keys) => a.history.some(e => keys.includes(e.s));
const lastTouch = a => (a.lastFollowUp && a.lastFollowUp > a.appliedOn) ? a.lastFollowUp : a.appliedOn;

function compute(apps, set) {
  const t = today();
  const applied = appliedList(apps);
  const ws = weekStart(t);
  const weeks = [];
  for (let i = 11; i >= 0; i--) weeks.push({ start: addDays(ws, -7 * i), n: 0 });
  applied.forEach(a => {
    const s = weekStart(a.appliedOn);
    const w = weeks.find(x => x.start === s);
    if (w) w.n++;
  });
  const monthKey = t.slice(0, 7);
  const interviewsMonth = apps.filter(a =>
    a.history.some(h => h.s === "interview" && h.d.slice(0, 7) === monthKey)).length;
  let streak = 0;
  for (let i = weeks.length - 1; i >= 0; i--) {
    if (weeks[i].n >= set.weeklyApps) streak++;
    else break;
  }
  const responded = applied.filter(a => firstResponse(a));
  const waits = responded.map(a => dayDiff(firstResponse(a), a.appliedOn)).filter(n => n >= 0);
  const screen = applied.filter(a => reached(a, ["screen", "interview", "offer"])).length;
  const interview = applied.filter(a => reached(a, ["interview", "offer"])).length;
  const offer = applied.filter(a => reached(a, ["offer"])).length;
  const src = {};
  applied.forEach(a => {
    const s = src[a.source] || (src[a.source] = { name: a.source, n: 0, r: 0 });
    s.n++;
    if (firstResponse(a)) s.r++;
  });
  const sources = Object.values(src).sort((a, b) => (b.r / b.n) - (a.r / a.n) || b.n - a.n);
  const quiet = applied.filter(a => a.status === "applied" && dayDiff(t, lastTouch(a)) >= 21).length;
  const cnt = { wait: 0, proc: 0, offer: 0, rej: 0, wd: 0 };
  applied.forEach(a => {
    if (a.status === "applied") cnt.wait++;
    else if (a.status === "screen" || a.status === "interview") cnt.proc++;
    else if (a.status === "offer") cnt.offer++;
    else if (a.status === "rejected") cnt.rej++;
    else if (a.status === "withdrawn") cnt.wd++;
  });
  return {
    t, applied, weeks, weekN: weeks[weeks.length - 1].n, interviewsMonth, streak,
    responded: responded.length,
    rate: applied.length ? responded.length / applied.length : 0,
    waitMedian: median(waits),
    screen, interview, offer, sources, quiet, cnt
  };
}

/* ---------- Rendering ---------- */
function renderAll() {
  $("#todayLabel").textContent = new Date().toLocaleDateString(undefined,
    { weekday:"long", day:"numeric", month:"long", year:"numeric" });

  if (!state.loaded) {
    $("#headline").innerHTML = '<p class="hint">Loading your applications…</p>';
    ["goalMeters","weekChart","funnel","stackLegend","sources"].forEach(id => {
      const el = $("#" + id); if (el) el.innerHTML = "";
    });
    $("#reminders").innerHTML = "";
    $("#insights").innerHTML = "";
    $("#stack").innerHTML = "";
    renderList();
    return;
  }
  const D = compute(state.apps, state.settings);
  renderHeadline(D);
  renderGoals(D);
  renderReminders(D);
  $("#weekChart").innerHTML = weeklySVG(D.weeks, state.settings.weeklyApps);
  renderFunnel(D);
  renderSources(D);
  renderInsights(D);
  renderList();
}

function renderHeadline(D) {
  const rate = D.applied.length ? Math.round(D.rate * 100) + "%" : "–";
  $("#headline").innerHTML =
    `<div class="fig"><b>${D.applied.length}</b><span>applications sent</span></div>` +
    `<div class="fig"><b>${rate}</b><span>heard back</span></div>` +
    `<div class="fig"><b>${D.interview}</b><span>reached interview</span></div>` +
    `<div class="fig"><b>${D.offer}</b><span>${D.offer === 1 ? "offer" : "offers"}</span></div>`;
}

function meter(label, val, goal) {
  const pct = Math.min(100, Math.round(val / goal * 100));
  const done = val >= goal;
  return `<div class="meter-row">
    <div class="l"><span>${label}</span><span class="num">${val} of ${goal}</span></div>
    <div class="meter${done ? " done" : ""}" role="progressbar" aria-valuemin="0" aria-valuemax="${goal}" aria-valuenow="${Math.min(val, goal)}" aria-label="${esc(label)}">
      <i style="width:${pct}%"></i>
    </div>
  </div>`;
}

function renderGoals(D) {
  const s = state.settings;
  const t = parseISO(D.t);
  let h = meter("Applications this week", D.weekN, s.weeklyApps)
        + meter("Interviews in " + MONTHS_LONG[t.getMonth()], D.interviewsMonth, s.monthlyInterviews);
  h += `<p class="hint" style="margin-bottom:12px">${D.streak > 0 ? plural(D.streak, "week") + " in a row meeting the weekly goal." : "Meet the weekly goal to start a streak."}</p>`;
  $("#goalMeters").innerHTML = h;
}

function renderReminders(D) {
  const s = state.settings;
  const items = [];
  const loggedToday = D.applied.some(a => a.appliedOn === D.t);
  if (D.weekN >= s.weeklyApps) {
    items.push(`<li class="good"><span class="t">Weekly goal met<small>${D.weekN} applications this week. Anything more is a bonus.</small></span></li>`);
  } else if (!loggedToday) {
    items.push(`<li class="info"><span class="t">Nothing logged today<small>${plural(s.weeklyApps - D.weekN, "application")} to go for this week's goal.</small></span>
      <button class="btn btn-small" type="button" data-action="goto-add">Log one</button></li>`);
  }
  const due = D.applied
    .filter(a => a.status === "applied" && dayDiff(D.t, lastTouch(a)) >= s.followDays)
    .sort((a, b) => lastTouch(a) < lastTouch(b) ? -1 : 1);
  due.slice(0, 5).forEach(a => {
    const n = dayDiff(D.t, lastTouch(a));
    items.push(`<li><span class="t">Follow up with ${esc(a.company)}<small>${esc(a.role)} · no news for ${plural(n, "day")}</small></span>
      <button class="btn btn-ghost btn-small" type="button" data-action="followed" data-id="${esc(a.id)}">Followed up</button></li>`);
  });
  if (due.length > 5) {
    items.push(`<li class="info"><span class="t">${due.length - 5} more applications are waiting for a follow-up</span></li>`);
  }
  const ms = [200, 100, 50, 25, 10, 1].find(m => D.applied.length >= m);
  if (ms) items.push(`<li class="good"><span class="t">Milestone: ${ms}${ms === 1 ? " application" : " applications"} sent</span></li>`);
  $("#reminders").innerHTML = items.join("") || '<li class="info"><span class="t">Nothing needs attention right now.</span></li>';
}

function weeklySVG(weeks, goal) {
  const W = 640, H = 230, L = 30, R = 52, T = 16, B = 30;
  const iw = W - L - R, ih = H - T - B;
  const max = Math.max(goal, 1, ...weeks.map(w => w.n));
  const top = Math.max(4, Math.ceil(max / 2) * 2);
  const y = v => T + ih - ih * v / top;
  const bw = iw / weeks.length;
  let s = "";
  const total = weeks.reduce((a, w) => a + w.n, 0);
  s += `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Applications per week over the last 12 weeks, ${total} in total, goal ${goal} per week">`;
  [0, top / 2, top].forEach(v => {
    s += `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/>
          <text class="tick" x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`;
  });
  weeks.forEach((w, i) => {
    const x = L + i * bw + bw * 0.18, wd = bw * 0.64, cx = x + wd / 2;
    if (w.n > 0) {
      s += `<rect class="bar${w.n >= goal ? " met" : ""}" x="${x.toFixed(1)}" y="${y(w.n).toFixed(1)}" width="${wd.toFixed(1)}" height="${(ih * w.n / top).toFixed(1)}" rx="2"/>
            <text class="val" x="${cx.toFixed(1)}" y="${(y(w.n) - 4).toFixed(1)}" text-anchor="middle">${w.n}</text>`;
    }
    if ((weeks.length - 1 - i) % 3 === 0) {
      s += `<text class="tick" x="${cx.toFixed(1)}" y="${H - 10}" text-anchor="middle">${esc(fmtShort(w.start))}</text>`;
    }
  });
  s += `<line class="goal" x1="${L}" x2="${W - R}" y1="${y(goal)}" y2="${y(goal)}"/>
        <text class="goal-t" x="${W - R + 6}" y="${y(goal) + 4}">goal ${goal}</text>`;
  return s + "</svg>";
}

function renderFunnel(D) {
  const n = D.applied.length;
  if (!n) {
    $("#funnel").innerHTML = '<p class="hint">Applications you send will show up here.</p>';
    $("#stack").innerHTML = "";
    $("#stackLegend").innerHTML = "";
    return;
  }
  const rows = [["Applied", n], ["Heard back", D.responded], ["Interview", D.interview], ["Offer", D.offer]];
  $("#funnel").innerHTML = rows.map(r =>
    `<div class="frow"><span>${r[0]}</span>
      <div class="ft"><div class="ff" style="width:${(r[1] / n * 100).toFixed(1)}%"></div></div>
      <span class="fn">${r[1]} · ${Math.round(r[1] / n * 100)}%</span></div>`
  ).join("");
  const c = D.cnt;
  const segs = [
    ["wait", "Waiting", c.wait], ["proc", "In process", c.proc],
    ["offer", "Offer", c.offer], ["rej", "Rejected", c.rej], ["wd", "Withdrawn", c.wd]
  ];
  $("#stack").innerHTML = segs.filter(s => s[2] > 0)
    .map(s => `<span class="sw-${s[0]}" style="width:${(s[2] / n * 100).toFixed(2)}%"></span>`).join("");
  $("#stackLegend").innerHTML = segs.map(s =>
    `<span><i class="sw-${s[0]}"></i>${s[1]} <span class="num">${s[2]}</span></span>`
  ).join("");
}

function renderSources(D) {
  if (!D.sources.length) {
    $("#sources").innerHTML = '<p class="hint">Source results appear once you have logged applications.</p>';
    return;
  }
  $("#sources").innerHTML = '<table><thead><tr><th>Source</th><th class="r">Sent</th><th class="r">Replies</th><th>Reply rate</th></tr></thead><tbody>'
    + D.sources.map(s => {
      const r = Math.round(s.r / s.n * 100);
      return `<tr><td>${esc(s.name)}</td><td class="r num">${s.n}</td><td class="r num">${s.r}</td>
        <td class="num"><span class="mini" style="width:${Math.max(2, r * 0.6)}px"></span>${r}%${s.n < 3 ? ' <span class="hint">(few)</span>' : ""}</td></tr>`;
    }).join("") + "</tbody></table>";
}

function renderInsights(D) {
  const n = D.applied.length;
  if (n < 3) {
    $("#insights").innerHTML = '<li><span class="tag">Start</span><span>Log a few more applications and patterns will show up here.</span></li>';
    return;
  }
  const out = [];
  out.push(["Replies", Math.round(D.rate * 100) + "% of your " + n + " applications have had a response"
    + (D.waitMedian != null ? ", usually within " + plural(Math.round(D.waitMedian), "day") + "." : ".")]);
  const w = D.weeks;
  const last4 = w.slice(8).reduce((a, x) => a + x.n, 0) / 4;
  const prev4 = w.slice(4, 8).reduce((a, x) => a + x.n, 0) / 4;
  const f = v => (Math.round(v * 10) / 10).toString();
  if (last4 || prev4) {
    const dir = last4 > prev4 ? "up from" : last4 < prev4 ? "down from" : "the same as";
    out.push(["Pace", "You are sending " + f(last4) + " a week over the last four weeks, " + dir + " " + f(prev4)
      + (last4 === prev4 ? "." : " in the four before.")]);
  }
  const best = D.sources.filter(s => s.n >= 3)[0];
  if (best && best.r / best.n > D.rate) {
    out.push(["Source", best.name + " gets a reply on " + Math.round(best.r / best.n * 100)
      + "% of applications (" + best.n + " sent), against " + Math.round(D.rate * 100) + "% overall."]);
  }
  if (D.responded >= 3 && D.screen > 0) {
    out.push(["Funnel", D.interview + " of the " + D.screen + " that moved past a first reply reached an interview."]);
  }
  const met = D.weeks.slice(4).filter(x => x.n >= state.settings.weeklyApps).length;
  out.push(["Goal", "You met the weekly goal in " + met + " of the last 8 weeks."]);
  if (D.quiet > 0) {
    out.push(["Quiet", plural(D.quiet, "application") + " " + (D.quiet === 1 ? "has" : "have")
      + " had no news for 3 weeks or more. Follow up once, then close them out."]);
  }
  $("#insights").innerHTML = out.map(o => `<li><span class="tag">${o[0]}</span><span>${esc(o[1])}</span></li>`).join("");
}

/* ---------- Application list ---------- */
function renderList() {
  const ul = $("#appList");
  if (!state.loaded) { ul.innerHTML = '<li class="empty">Loading…</li>'; return; }
  const q = ($("#q").value || "").trim().toLowerCase();
  const fs = $("#fs").value || "all";
  let apps = state.apps.slice().sort((a, b) =>
    a.appliedOn < b.appliedOn ? 1 : a.appliedOn > b.appliedOn ? -1 : (a.updatedAt < b.updatedAt ? 1 : -1));
  apps = apps.filter(a => (fs === "all" || a.status === fs) && (!q || (a.company + " " + a.role).toLowerCase().includes(q)));
  if (!apps.length) {
    ul.innerHTML = `<li class="empty">${state.apps.length ? "No applications match that filter." : "No applications yet. Add your first one above."}</li>`;
    return;
  }
  const t = today();
  ul.innerHTML = apps.map(a => {
    const ago = dayDiff(t, a.appliedOn);
    const when = ago <= 0 ? "today" : ago === 1 ? "yesterday" : ago + " days ago";
    const opts = STATUSES.map(s => `<option value="${s.k}"${s.k === a.status ? " selected" : ""}>${s.l}</option>`).join("");
    const link = a.link ? ` · <a href="${esc(a.link)}" target="_blank" rel="noopener noreferrer">Posting</a>` : "";
    const pill = ["offer", "rejected", "interview", "screen"].includes(a.status)
      ? `<span class="pill ${a.status}">${STATUSES.find(s => s.k === a.status).l}</span>` : "";
    return `<li class="row">
      <div class="row-main">
        <span class="co">${esc(a.company)}</span>${pill}
        <div class="role">${esc(a.role)}</div>
        <div class="meta">${esc(a.source)} · ${a.status === "saved" ? "Saved" : "Applied"} ${esc(fmtShort(a.appliedOn))} (${when})${link}</div>
        ${a.notes ? `<div class="notes">${esc(a.notes)}</div>` : ""}
      </div>
      <div class="row-side">
        <select id="st-${esc(a.id)}" data-action="status" data-id="${esc(a.id)}" aria-label="Status for ${esc(a.company)}">${opts}</select>
        <button class="btn btn-ghost btn-small" type="button" data-action="edit" data-id="${esc(a.id)}">Edit</button>
        <button class="btn btn-ghost btn-small" type="button" data-action="delete" data-id="${esc(a.id)}">Delete</button>
      </div>
    </li>`;
  }).join("");
}

/* ---------- Static setup ---------- */
function buildStatic() {
  $("#f-source").innerHTML = SOURCES.map(s => `<option>${s}</option>`).join("");
  $("#f-status").innerHTML = STATUSES.map(s =>
    `<option value="${s.k}"${s.k === "applied" ? " selected" : ""}>${s.l}</option>`).join("");
  $("#fs").innerHTML = '<option value="all">All statuses</option>' +
    STATUSES.map(s => `<option value="${s.k}">${s.l}</option>`).join("");
  syncGoalInputs();
  refreshDate();
}

function syncGoalInputs() {
  const map = { goalApps: "weeklyApps", goalInt: "monthlyInterviews", goalFollow: "followDays" };
  Object.entries(map).forEach(([id, key]) => {
    const el = $("#" + id);
    if (el && document.activeElement !== el) el.value = state.settings[key];
  });
}

function refreshDate() {
  const el = $("#f-date");
  if (el && !el.dataset.touched && state.editingId === null) el.value = today();
}

function resetForm() {
  $("#appForm").reset();
  state.editingId = null;
  const d = $("#f-date");
  delete d.dataset.touched;
  d.value = today();
  $("#formTitle").textContent = "Log an application";
  $("#formSubmit").textContent = "Save application";
  $("#formCancel").hidden = true;
}

/* ---------- Mutations ---------- */
async function persist(a) {
  a.updatedAt = new Date().toISOString();
  const i = state.apps.findIndex(x => x.id === a.id);
  if (i >= 0) state.apps[i] = a; else state.apps.push(a);
  renderAll();
  try { await saveApp(a); }
  catch (e) { toast("Could not save to cloud. Check your connection."); console.error(e); }
}

async function setStatus(id, s) {
  const a = state.apps.find(x => x.id === id);
  if (!a || a.status === s) return;
  const prev = a.status;
  const t = today();
  if (prev === "saved" && s !== "saved") a.appliedOn = t;
  a.status = s;
  a.history = a.history.concat([{ s, d: t }]);
  await persist(a);
}

async function saveForm(e) {
  e.preventDefault();
  const dEl = $("#f-date");
  const date = dEl.dataset.touched && parseISO(dEl.value) ? dEl.value : today();
  const status = $("#f-status").value;
  const existing = state.editingId ? state.apps.find(a => a.id === state.editingId) : null;
  const a = normalizeApp({
    id: existing ? existing.id : newId(),
    company: $("#f-company").value, role: $("#f-role").value,
    source: $("#f-source").value, status,
    appliedOn: existing && !dEl.dataset.touched ? existing.appliedOn : date,
    link: $("#f-link").value, notes: $("#f-notes").value,
    lastFollowUp: existing ? existing.lastFollowUp : "",
    history: existing ? existing.history : null
  });
  if (!a) { toast("Company and role are both required."); return; }
  if ($("#f-link").value && !a.link) toast("Only https links are kept, so the link was left out.");
  if (existing && existing.status !== a.status) {
    a.history = existing.history.concat([{ s: a.status, d: today() }]);
  }
  await persist(a);
  resetForm();
  toast(existing ? "Changes saved." : "Application saved.");
}

async function quickAdd() {
  const el = $("#quick");
  const v = el.value.trim();
  if (!v) return;
  const m = /^(.+?)\s*(?:,|\s[-–—]\s)\s*(.+)$/.exec(v);
  if (!m) { toast("Type the company and role separated by a comma."); return; }
  const a = normalizeApp({
    id: newId(), company: m[1], role: m[2],
    source: "Other", status: "applied", appliedOn: today(), link: "", notes: ""
  });
  if (!a) { toast("Company and role are both required."); return; }
  await persist(a);
  el.value = "";
  toast("Logged " + a.company + ".");
  el.focus();
}

function startEdit(id) {
  const a = state.apps.find(x => x.id === id);
  if (!a) return;
  state.editingId = id;
  $("#f-company").value = a.company;
  $("#f-role").value = a.role;
  $("#f-source").value = a.source;
  $("#f-status").value = a.status;
  $("#f-date").value = a.appliedOn;
  delete $("#f-date").dataset.touched;
  $("#f-link").value = a.link;
  $("#f-notes").value = a.notes;
  $("#formTitle").textContent = "Edit " + a.company;
  $("#formSubmit").textContent = "Save changes";
  $("#formCancel").hidden = false;
  $("#appForm").scrollIntoView({ behavior: "smooth", block: "start" });
  $("#f-company").focus();
}

async function saveGoals() {
  const s = cleanSettings({
    weeklyApps: $("#goalApps").value,
    monthlyInterviews: $("#goalInt").value,
    followDays: $("#goalFollow").value
  });
  state.settings = s;
  renderAll();
  try { await saveSettings(s); } catch (e) { toast("Could not save goals."); }
}

/* ---------- Export / import ---------- */
function showFallback(text) {
  $("#fallback").hidden = false;
  $("#fallbackText").value = text;
  $("#fallbackText").select();
}

function downloadBlob(name, text) {
  try {
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast("Export ready.");
  } catch (e) { showFallback(text); }
}

function doExport(kind) {
  if (!state.apps.length) { toast("Nothing to export yet. Add an application first."); return; }
  if (kind === "csv") downloadBlob("job-applications-" + today() + ".csv", toCSV(state.apps));
  else downloadBlob("job-applications-" + today() + ".json",
    JSON.stringify({ version: 1, exportedOn: today(), settings: state.settings, applications: state.apps }, null, 2));
}

async function importFile(file) {
  if (!file) return;
  if (file.size > 3e6) { toast("That file is over 3 MB."); return; }
  const text = await file.text();
  const items = []; let skipped = 0; let settings = null;
  try {
    if (/^\s*[\[{]/.test(text)) {
      const j = JSON.parse(text);
      const arr = Array.isArray(j) ? j : j.applications;
      if (j.settings && !Array.isArray(j)) settings = j.settings;
      (Array.isArray(arr) ? arr : []).forEach(r => {
        const a = normalizeApp(r);
        if (a) items.push(a); else skipped++;
      });
    } else {
      const rows = parseCSV(text);
      if (rows.length < 2) throw new Error("empty");
      const head = rows[0].map(h => h.trim().toLowerCase().replace(/[\s-]+/g, "_"));
      const col = names => {
        for (const n of names) { const i = head.indexOf(n); if (i >= 0) return i; }
        return -1;
      };
      const ix = {
        company: col(["company", "employer"]),
        role: col(["role", "title", "position", "job_title"]),
        source: col(["source"]),
        status: col(["status", "stage"]),
        date: col(["applied_on", "date", "applied", "date_applied"]),
        link: col(["link", "url", "posting"]),
        notes: col(["notes", "note"])
      };
      rows.slice(1).forEach(r => {
        const g = k => ix[k] >= 0 && r[ix[k]] != null
          ? r[ix[k]].replace(/^'(?=[=+\-@])/, "").trim() : "";
        const st = g("status").toLowerCase();
        const sk = STATUSES.find(s => s.k === st || s.l.toLowerCase() === st);
        const src = SOURCES.find(s => s.toLowerCase() === g("source").toLowerCase());
        const a = normalizeApp({
          company: g("company"), role: g("role"),
          source: src || "Other", status: sk ? sk.k : "applied",
          appliedOn: g("date"), link: g("link"), notes: g("notes")
        });
        if (a) items.push(a); else skipped++;
      });
    }
  } catch (e) {
    toast("Could not read that file. Use a JSON backup or a CSV with a header row.");
    return;
  }
  if (items.length > 300) { skipped += items.length - 300; items = items.slice(0, 300); }
  if (!items.length) { toast("No usable applications found in that file."); return; }
  for (const a of items) {
    const i = state.apps.findIndex(x => x.id === a.id);
    if (i >= 0) state.apps[i] = a; else state.apps.push(a);
    try { await saveApp(a); } catch (e) { /* continue */ }
  }
  if (settings) { state.settings = cleanSettings(settings); try { await saveSettings(state.settings); } catch (e) {} }
  renderAll();
  toast("Imported " + plural(items.length, "application") + (skipped ? " (" + skipped + " skipped)" : "") + ".");
  $("#importFile").value = "";
}

async function eraseAll(btn) {
  if (!btn.dataset.armed) {
    btn.dataset.armed = "1";
    btn.textContent = "Click again to delete everything";
    setTimeout(() => {
      delete btn.dataset.armed;
      btn.textContent = "Delete all applications";
    }, 4000);
    return;
  }
  const snapshot = state.apps.slice();
  state.apps = [];
  renderAll();
  delete btn.dataset.armed;
  btn.textContent = "Delete all applications";
  try { await wipeAllApps(snapshot); } catch (e) { toast("Some items could not be deleted. Check your connection."); }
  toast("All applications deleted.");
}

/* ---------- Routing ---------- */
function route() {
  const h = (location.hash || "#dashboard").slice(1);
  const tab = ["dashboard", "applications", "data"].includes(h) ? h : "dashboard";
  $$("[data-view]").forEach(s => { s.hidden = s.dataset.view !== tab; });
  $$(".tabs a").forEach(a => {
    if (a.dataset.tab === tab) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
  if (tab === "applications") refreshDate();
}

/* ---------- Events ---------- */
function wireEvents() {
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-action]");
    if (!b || b.tagName === "SELECT") return;
    const act = b.dataset.action, id = b.dataset.id;
    if (act === "goto-add") { location.hash = "#applications"; setTimeout(() => $("#quick").focus(), 60); }
    else if (act === "followed") {
      const a = state.apps.find(x => x.id === id);
      if (a) { a.lastFollowUp = today(); persist(a); toast("Marked as followed up."); }
    }
    else if (act === "edit") startEdit(id);
    else if (act === "delete") {
      if (!b.dataset.armed) {
        b.dataset.armed = "1"; b.textContent = "Confirm delete"; b.classList.add("btn-danger");
        setTimeout(() => {
          if (b.isConnected) { delete b.dataset.armed; b.textContent = "Delete"; b.classList.remove("btn-danger"); }
        }, 3000);
      } else {
        state.apps = state.apps.filter(a => a.id !== id);
        if (state.editingId === id) resetForm();
        renderAll();
        deleteApp(id).catch(() => toast("Could not delete. Check your connection."));
        toast("Application deleted.");
      }
    }
    else if (act === "export-csv") doExport("csv");
    else if (act === "export-json") doExport("json");
    else if (act === "copy-fallback") {
      const ta = $("#fallbackText"); ta.select();
      try {
        navigator.clipboard.writeText(ta.value).then(
          () => toast("Copied."),
          () => toast("Press Ctrl+C or long-press to copy.")
        );
      } catch (x) { toast("Press Ctrl+C or long-press to copy."); }
    }
    else if (act === "erase") eraseAll(b);
  });

  document.addEventListener("change", (e) => {
    const t = e.target;
    if (t.matches('select[data-action="status"]')) setStatus(t.dataset.id, t.value);
    else if (t.id === "goalApps" || t.id === "goalInt" || t.id === "goalFollow") saveGoals();
    else if (t.id === "importFile") importFile(t.files && t.files[0]);
    else if (t.id === "fs") renderList();
  });

  document.addEventListener("input", (e) => {
    if (e.target.id === "q") renderList();
    if (e.target.id === "f-date") e.target.dataset.touched = "1";
  });

  $("#appForm").addEventListener("submit", saveForm);
  $("#formCancel").addEventListener("click", resetForm);
  $("#quickBtn").addEventListener("click", quickAdd);
  $("#quick").addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); quickAdd(); }
  });
  window.addEventListener("hashchange", route);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) { refreshDate(); if (state.loaded) renderAll(); }
  });
}

/* ---------- Boot ---------- */
function setSync(s) {
  const el = $("#sync");
  el.dataset.s = s;
  el.textContent = {
    loading: "Connecting…",
    cloud:   "Synced to your account",
    stale:   "Offline — showing saved copy",
    error:   "Sync problem"
  }[s] || "";
}

function boot() {
  console.log("[app] boot start");
  buildStatic();
  wireEvents();
  route();
  console.log("[app] static built, waiting for sign-in");

  window.addEventListener("user-signed-in", (e) => {
    console.log("[app] user-signed-in:", e.detail.uid);
    state.uid = e.detail.uid;
    state.loaded = false;
    setSync("loading");
    renderAll();

    try {
      attachUser(state.uid, {
        onApps(apps, meta) {
          console.log("[app] onApps:", apps.length, "apps, fromCache:", meta.fromCache);
          state.apps = apps.map(normalizeApp).filter(Boolean);
          state.loaded = true;
          setSync(meta.fromCache ? "stale" : "cloud");
          renderAll();
        },
        onSettings(settings) {
          console.log("[app] onSettings:", settings);
          state.settings = cleanSettings(settings);
          syncGoalInputs();
          renderAll();
        },
        onError(err) {
          console.error("[app] Firestore error:", err.code, err.message);
          setSync("error");
          toast("Could not load your data. " + (err.code || err.message));
        }
      });
    } catch (err) {
      console.error("[app] attachUser threw:", err);
      setSync("error");
      toast("Could not connect to database. Check console.");
    }
  });

  window.addEventListener("user-signed-out", () => {
    console.log("[app] user-signed-out");
    detachUser();
    state.apps = [];
    state.settings = { ...DEFAULT_SETTINGS };
    state.loaded = false;
    state.uid = null;
    renderAll();
  });
}
boot();