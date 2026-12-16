// ============================================================
// UI helpers — escape, toast, date utilities, CSV parsing
// ============================================================

export function $(sel, root = document) { return root.querySelector(sel); }
export function $$(sel, root = document) { return Array.from(root.querySelectorAll(sel)); }

export function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g,
    c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[c]));
}

export function pad(n) { return String(n).padStart(2, "0"); }
export function fmtISO(d) { return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
export function today() { return fmtISO(new Date()); }

export function parseISO(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || "");
  if (!m) return null;
  const d = new Date(+m[1], +m[2] - 1, +m[3]);
  return isNaN(d) ? null : d;
}

export function dayDiff(a, b) { return Math.round((parseISO(a) - parseISO(b)) / 864e5); }
export function addDays(iso, n) { const d = parseISO(iso); d.setDate(d.getDate() + n); return fmtISO(d); }

export function weekStart(iso) {
  const d = parseISO(iso);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return fmtISO(d);
}

export function fmtShort(iso) {
  const d = parseISO(iso);
  if (!d) return "";
  const M = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];
  return d.getDate() + " " + M[d.getMonth()];
}

export function str(v, n) { return typeof v === "string" ? v.trim().slice(0, n) : ""; }
export function newId() { return "a_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
export function plural(n, w) { return n + " " + w + (n === 1 ? "" : "s"); }

export function median(arr) {
  if (!arr.length) return null;
  const s = arr.slice().sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/* ---------- Toast ---------- */
let toastTimer = null;
export function toast(msg) {
  const el = $("#toast");
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 4800);
}

/* ---------- CSV ---------- */
export function csvCell(v) {
  let s = String(v == null ? "" : v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

export function toCSV(apps) {
  const head = ["company","role","source","status","applied_on","last_follow_up","link","notes"];
  return [head.join(",")]
    .concat(apps.map(a => [a.company,a.role,a.source,a.status,a.appliedOn,a.lastFollowUp,a.link,a.notes]
      .map(csvCell).join(",")))
    .join("\n") + "\n";
}

export function parseCSV(text) {
  const rows = []; let row = []; let cur = ""; let q = false;
  text = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; }
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(cur); cur = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cur); cur = "";
      if (row.some(x => x !== "")) rows.push(row);
      row = [];
    } else cur += c;
  }
  row.push(cur);
  if (row.some(x => x !== "")) rows.push(row);
  return rows;
}