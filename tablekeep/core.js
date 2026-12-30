/* Tablekeep core: field types, formulas, filters, CSV and backups.
   Pure functions only (no page, no network) so test.js can run them in Node. */
(function (root) {
  "use strict";

  const uid = p => p + Array.from({ length: 12 }, () => "abcdefghijkmnpqrstuvwxyz23456789"[Math.random() * 32 | 0]).join("");
  const clone = v => v === undefined ? undefined : JSON.parse(JSON.stringify(v));
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const pad = n => String(n).padStart(2, "0");
  const ymd = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());

  const TYPES = {
    text: "Text", long: "Long text", number: "Number", currency: "Currency", percent: "Percent",
    date: "Date", check: "Checkbox", single: "Single select", multi: "Multiple select", rating: "Rating",
    url: "Link (URL)", email: "Email", phone: "Phone", link: "Linked records",
    formula: "Formula", rollup: "Rollup", created: "Created time", modified: "Last changed"
  };
  const COMPUTED = new Set(["formula", "rollup", "created", "modified", "backlink"]);
  const NUMERIC = new Set(["number", "currency", "percent", "rating"]);
  const HUES = ["#ffd9d6", "#ffe4b8", "#fff3a6", "#d9f2c4", "#c5efe4", "#cfe6ff", "#ddd9ff", "#f7d3f2", "#e3e1dc", "#ffcfb0"];

  /* ---------- text to value ---------- */
  function parseDate(s) {
    s = String(s).trim();
    let m = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ].*)?$/.exec(s), y, mo, d;
    if (m) [, y, mo, d] = m;
    else if ((m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})(?:[ ,].*)?$/.exec(s))) {
      [, mo, d, y] = m;
      if (y.length === 2) y = "20" + y;
    } else {
      if (!/[a-z]/i.test(s) || !/\d/.test(s)) return null;
      const t = new Date(s);
      return isNaN(t) ? null : ymd(t);
    }
    const t = new Date(+y, mo - 1, +d);
    return t.getMonth() === mo - 1 && t.getDate() === +d ? ymd(t) : null;
  }

  function parseNumber(s) {
    let t = String(s).trim();
    const neg = /^\(.*\)$/.test(t);
    t = t.replace(/[\s,$€£%()]/g, "");
    if (!t || !/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(t)) return null;
    return neg ? -t : +t;
  }

  /* Turn typed or pasted text into a stored value. New select options are
     added to field.options, so pass a copy of the field when that matters. */
  function fromText(field, text) {
    const s = String(text == null ? "" : text).trim();
    if (!s) return null;
    const option = name => {
      field.options = field.options || [];
      let o = field.options.find(o => o.name.toLowerCase() === name.toLowerCase());
      if (!o) field.options.push(o = { id: uid("o"), name, color: field.options.length % HUES.length });
      return o.id;
    };
    switch (field.type) {
      case "number": case "currency": case "percent": return parseNumber(s);
      case "rating": { const n = parseNumber(s); return n == null ? null : Math.max(0, Math.min(5, Math.round(n))) || null; }
      case "date": return parseDate(s);
      case "check": return /^(true|yes|y|1|x|checked|✓|✔)$/i.test(s) || null;
      case "single": return option(s);
      case "multi": return [...new Set(s.split(/\s*[,;]\s*/).filter(Boolean).map(option))];
      default: return COMPUTED.has(field.type) || field.type === "link" ? null : String(text);
    }
  }

  /* ---------- reading values ----------
     ctx = {tables: Map(id -> table), recs: Map(tableId -> Map(id -> record))}
     record = {id, t, o, c: {fieldId: value}, ct, mt} */
  const field = (table, id) => table && table.fields.find(f => f.id === id);
  const err = m => ({ error: m });
  const isErr = v => v && typeof v === "object" && "error" in v;

  function backIndex(ctx, f) {
    // Built once per context version; the page makes a new cache after every change.
    const cache = ctx.cache || (ctx.cache = new Map()), key = f.table + "/" + f.field;
    let ix = cache.get(key);
    if (!ix) {
      ix = new Map();
      for (const r of (ctx.recs.get(f.table) || new Map()).values())
        for (const id of r.c[f.field] || []) (ix.get(id) || ix.set(id, []).get(id)).push(r.id);
      cache.set(key, ix);
    }
    return ix;
  }

  function value(ctx, table, rec, f, stack) {
    if (!f) return null;
    switch (f.type) {
      case "created": return rec.ct || null;
      case "modified": return rec.mt || rec.ct || null;
      case "link": { const m = ctx.recs.get(f.table); return (rec.c[f.id] || []).filter(id => m && m.has(id)); }
      case "backlink": return backIndex(ctx, f).get(rec.id) || [];
      case "formula": case "rollup": {
        const key = rec.id + "/" + f.id;
        stack = stack || [];
        if (stack.includes(key)) return err("This refers back to itself");
        const memo = ctx.memo || (ctx.memo = new Map());
        if (memo.has(key)) return memo.get(key);
        const next = stack.concat(key);
        let v;
        try { v = f.type === "formula" ? runFormula(ctx, table, rec, f.formula || "", next) : rollup(ctx, table, rec, f, next); }
        catch (e) { v = err(e.message); }
        // A result reached inside a loop depends on where the loop was entered, so only keep top-level ones.
        if (!stack.length) memo.set(key, v);
        return v;
      }
      default: { const v = rec.c[f.id]; return v === undefined ? null : v; }
    }
  }

  function rollup(ctx, table, rec, f, stack) {
    const via = field(table, f.via);
    if (!via) return err("The linked field was removed");
    const other = ctx.tables.get(via.table), recs = ctx.recs.get(via.table) || new Map();
    const ids = value(ctx, table, rec, via, stack);
    if (f.fn === "count") return ids.length;
    const tf = field(other, f.target);
    if (!tf) return err("The field being rolled up was removed");
    const rows = ids.map(id => recs.get(id)).filter(Boolean);
    const vals = rows.map(r => value(ctx, other, r, tf, stack));
    const bad = vals.find(isErr);
    if (bad) return bad;
    if (f.fn === "list") return rows.map(r => text(ctx, other, r, tf, stack)).filter(Boolean).join(", ");
    if (f.fn === "min" || f.fn === "max") {
      const xs = vals.filter(v => v != null && v !== "" && typeof v !== "object").sort((a, b) => compare(a, b));
      return xs.length ? xs[f.fn === "min" ? 0 : xs.length - 1] : null;
    }
    const nums = vals.map(v => typeof v === "number" ? v : v === true ? 1 : null).filter(v => v != null);
    const sum = nums.reduce((a, b) => a + b, 0);
    return f.fn === "avg" ? (nums.length ? sum / nums.length : null) : sum;
  }

  const fmtNum = (n, min, max) => n.toLocaleString("en-US", { minimumFractionDigits: min, maximumFractionDigits: max });
  function fmtDate(s) {
    const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(s);
    return m ? new Date(+m[1], m[2] - 1, +m[3]).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : String(s);
  }
  const fmtTime = ms => new Date(ms).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });

  /* What a person reads in the cell */
  function text(ctx, table, rec, f, stack) {
    return show(ctx, f, value(ctx, table, rec, f, stack), table);
  }
  function show(ctx, f, v, table) {
    if (v == null || v === "") return "";
    if (isErr(v)) return "Error: " + v.error;
    switch (f.type) {
      case "number": return fmtNum(v, 0, 10);
      case "currency": return (v < 0 ? "-" : "") + (f.symbol || "$") + fmtNum(Math.abs(v), 2, 2);
      case "percent": return fmtNum(v, 0, 2) + "%";
      case "date": return fmtDate(v);
      case "check": return v ? "Yes" : "";
      case "rating": return String(v);
      case "single": { const o = (f.options || []).find(o => o.id === v); return o ? o.name : ""; }
      case "multi": return v.map(id => (f.options || []).find(o => o.id === id)).filter(Boolean).map(o => o.name).join(", ");
      case "link": case "backlink": {
        const t = ctx.tables.get(f.table), m = ctx.recs.get(f.table);
        return t && m ? v.map(id => title(ctx, t, m.get(id))).join(", ") : "";
      }
      case "created": case "modified": return fmtTime(v);
      case "rollup": {
        const via = table && field(table, f.via), tf = via && field(ctx.tables.get(via.table), f.target);
        if (tf && f.fn !== "count" && f.fn !== "list" && typeof v === "number" && ["currency", "percent"].includes(tf.type)) return show(ctx, tf, v);
      } // falls through: other rollups read like formulas
      case "formula":
        if (typeof v === "number") return f.format === "currency" ? (v < 0 ? "-$" : "$") + fmtNum(Math.abs(v), 2, 2) : f.format === "percent" ? fmtNum(v, 0, 2) + "%" : fmtNum(v, 0, 4);
        if (typeof v === "boolean") return v ? "Yes" : "No";
        return /^\d{4}-\d\d-\d\d$/.test(v) ? fmtDate(v) : String(v);
      default: return String(v);
    }
  }
  const title = (ctx, table, rec) => rec ? text(ctx, table, rec, table.fields[0]) || "Untitled" : "";

  /* ---------- formulas: a small parser, never eval ---------- */
  function lex(src) {
    const out = [], re = /\s*(?:(\d+\.?\d*|\.\d+)|"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|\{([^}]*)\}|([A-Za-z_]+)|(<=|>=|!=|<>|[-+*/&=<>(),]))/y;
    let i = 0;
    while (i < src.length) {
      if (!src.slice(i).trim()) break;
      re.lastIndex = i;
      const m = re.exec(src);
      if (!m) throw Error("Can't read “" + src.slice(i).trim().slice(0, 12) + "”");
      i = re.lastIndex;
      const s = m[2] !== undefined ? m[2] : m[3];
      if (m[1] !== undefined) out.push({ k: "num", v: +m[1] });
      else if (s !== undefined) out.push({ k: "str", v: s.replace(/\\(.)/g, "$1") });
      else if (m[4] !== undefined) out.push({ k: "ref", v: m[4].trim() });
      else if (m[5] !== undefined) out.push({ k: "id", v: m[5].toUpperCase() });
      else out.push({ k: "op", v: m[6] === "<>" ? "!=" : m[6] });
    }
    return out;
  }

  const parsed = new Map();
  function parse(src) {
    if (parsed.has(src)) return parsed.get(src);
    const ts = lex(src);
    let i = 0;
    const is = v => ts[i] && ts[i].k === "op" && ts[i].v === v;
    const need = v => { if (!is(v)) throw Error("Missing " + v); i++; };
    const level = (ops, next) => () => {
      let a = next();
      while (ts[i] && ts[i].k === "op" && ops.includes(ts[i].v)) { const op = ts[i++].v; a = { op, a, b: next() }; }
      return a;
    };
    const unary = () => {
      if (is("-")) { i++; return { op: "neg", a: unary() }; }
      const t = ts[i++];
      if (!t) throw Error("The formula stops early");
      if (t.k === "num" || t.k === "str") return { lit: t.v };
      if (t.k === "ref") return { ref: t.v };
      if (t.k === "op" && t.v === "(") { const e = cmp(); need(")"); return e; }
      if (t.k === "id") {
        if (!is("(")) {
          if (t.v === "TRUE" || t.v === "FALSE") return { lit: t.v === "TRUE" };
          throw Error("Put field names in {braces}: {" + t.v.toLowerCase() + "}");
        }
        if (!FN[t.v]) throw Error("There is no function called " + t.v);
        i++;
        const args = [];
        if (!is(")")) { args.push(cmp()); while (is(",")) { i++; args.push(cmp()); } }
        need(")");
        return { fn: t.v, args };
      }
      throw Error("Unexpected " + t.v);
    };
    const mul = level(["*", "/"], unary), add = level(["+", "-"], mul), cat = level(["&"], add);
    const cmp = level(["=", "!=", "<", ">", "<=", ">="], cat);
    const ast = cmp();
    if (i < ts.length) throw Error("Unexpected " + ts[i].v);
    if (parsed.size > 500) parsed.clear();
    parsed.set(src, ast);
    return ast;
  }

  const num = v => {
    if (v == null || v === "") return 0;
    if (typeof v === "number") return v;
    if (typeof v === "boolean") return +v;
    const n = parseNumber(v);
    if (n == null) throw Error("“" + String(v).slice(0, 20) + "” is not a number");
    return n;
  };
  const str = v => v == null ? "" : typeof v === "boolean" ? (v ? "Yes" : "No") : String(v);
  const day = v => {
    const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(typeof v === "number" ? ymd(new Date(v)) : str(v));
    if (!m) throw Error("That is not a date");
    return Date.UTC(+m[1], m[2] - 1, +m[3]) / 864e5;
  };
  const fromDay = n => new Date(n * 864e5).toISOString().slice(0, 10);
  const nums = a => a.filter(v => v != null && v !== "").map(num);
  const some = a => { const n = nums(a); return n.length ? n : [0]; };
  const FN = {
    SUM: a => nums(a).reduce((x, y) => x + y, 0),
    AVERAGE: a => { const n = nums(a); return n.length ? n.reduce((x, y) => x + y, 0) / n.length : null; },
    MIN: a => some(a).reduce((x, y) => Math.min(x, y)), MAX: a => some(a).reduce((x, y) => Math.max(x, y)),
    ROUND: ([n, d]) => { const p = Math.pow(10, num(d)), x = num(n); return Math.sign(x) * Math.round((Math.abs(x) + Number.EPSILON) * p) / p; },
    ABS: ([n]) => Math.abs(num(n)), MOD: ([a, b]) => { if (!num(b)) throw Error("Can't divide by zero"); return num(a) % num(b); },
    AND: a => a.every(Boolean), OR: a => a.some(Boolean), NOT: ([a]) => !a,
    LEN: ([s]) => str(s).length, UPPER: ([s]) => str(s).toUpperCase(), LOWER: ([s]) => str(s).toLowerCase(), TRIM: ([s]) => str(s).trim(),
    LEFT: ([s, n]) => str(s).slice(0, num(n)), RIGHT: ([s, n]) => num(n) > 0 ? str(s).slice(-num(n)) : "",
    CONCAT: a => a.map(str).join(""), CONTAINS: ([s, t]) => str(s).toLowerCase().includes(str(t).toLowerCase()),
    TODAY: () => ymd(new Date()), YEAR: ([d]) => +fromDay(day(d)).slice(0, 4), MONTH: ([d]) => +fromDay(day(d)).slice(5, 7), DAY: ([d]) => +fromDay(day(d)).slice(8),
    DAYS: ([a, b]) => str(a) === "" || str(b) === "" ? null : day(a) - day(b), ADDDAYS: ([d, n]) => str(d) === "" ? null : fromDay(day(d) + num(n)),
    IF: 1, BLANK: () => null
  };

  function runFormula(ctx, table, rec, src, stack) {
    if (!src.trim()) return null;
    const ev = n => {
      if ("lit" in n) return n.lit;
      if ("ref" in n) {
        const f = table.fields.find(f => f.id === n.ref) || table.fields.find(f => f.name.toLowerCase() === n.ref.toLowerCase());
        if (!f) throw Error("There is no field called " + n.ref);
        const v = value(ctx, table, rec, f, stack);
        if (isErr(v)) throw Error(v.error);
        return ["single", "multi", "link", "backlink"].includes(f.type) ? show(ctx, f, v) : f.type === "check" ? !!v : v;
      }
      if (n.fn === "IF") return ev(n.args[0] || { lit: null }) ? (n.args[1] ? ev(n.args[1]) : null) : (n.args[2] ? ev(n.args[2]) : null);
      if (n.fn) return FN[n.fn](n.args.map(ev));
      if (n.op === "neg") return -num(ev(n.a));
      const a = ev(n.a), b = ev(n.b);
      switch (n.op) {
        case "+": return num(a) + num(b);
        case "-": return num(a) - num(b);
        case "*": return num(a) * num(b);
        case "/": if (!num(b)) throw Error("Can't divide by zero"); return num(a) / num(b);
        case "&": return str(a) + str(b);
        case "=": return str(a) === str(b);
        case "!=": return str(a) !== str(b);
      }
      if (a == null || a === "" || b == null || b === "") return false;
      const c = compare(a, b);
      return n.op === "<" ? c < 0 : n.op === ">" ? c > 0 : n.op === "<=" ? c <= 0 : c >= 0;
    };
    return ev(parse(src));
  }

  /* Formulas are stored with field ids, so renaming a field never breaks one. */
  const swapRefs = (src, fn) => String(src || "").replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\{([^}]*)\}/g, (all, r) => r === undefined ? all : "{" + fn(r.trim()) + "}");
  const toIds = (table, src) => swapRefs(src, r => (table.fields.find(f => f.name.toLowerCase() === r.toLowerCase()) || { id: r }).id);
  const toNames = (table, src) => swapRefs(src, r => (field(table, r) || { name: r }).name);
  function checkFormula(table, src) {
    const walk = n => {
      if (!n || typeof n !== "object") return;
      if ("ref" in n && !table.fields.some(f => f.id === n.ref || f.name.toLowerCase() === n.ref.toLowerCase())) throw Error("There is no field called " + n.ref);
      walk(n.a); walk(n.b); (n.args || []).forEach(walk);
    };
    try { if (!src.trim()) return "Write a formula first"; walk(parse(src)); return ""; } catch (e) { return e.message; }
  }

  /* ---------- filter, sort, group ---------- */
  const collator = new Intl.Collator("en", { numeric: true, sensitivity: "base" });
  function compare(a, b) {
    if (typeof a === "number" && typeof b === "number") return a - b;
    if (typeof a === "boolean" && typeof b === "boolean") return a - b;
    return collator.compare(String(a), String(b));
  }
  const isBlank = v => v == null || v === "" || v === false || Array.isArray(v) && !v.length;

  function opsFor(f) {
    const t = f.type;
    if (NUMERIC.has(t)) return ["=", "!=", ">", "<", ">=", "<=", "empty", "filled"];
    if (t === "date" || t === "created" || t === "modified") return ["=", "before", "after", "past", "next", "empty", "filled"];
    if (t === "check") return ["checked", "unchecked"];
    if (t === "single") return ["is", "isnot", "empty", "filled"];
    if (t === "multi") return ["is", "isnot", "empty", "filled"];
    if (t === "formula" || t === "rollup") return ["has", "hasnot", "=", "!=", ">", "<", "empty", "filled"];
    return ["has", "hasnot", "=", "!=", "empty", "filled"];
  }
  const OPS = {
    "=": "is", "!=": "is not", ">": "is more than", "<": "is less than", ">=": "is at least", "<=": "is at most", has: "contains", hasnot: "does not contain",
    is: "is", isnot: "is not", before: "is before", after: "is after", past: "in the past (days)", next: "in the next (days)", empty: "is empty", filled: "is not empty", checked: "is checked", unchecked: "is not checked"
  };
  const NOARG = new Set(["empty", "filled", "checked", "unchecked"]);

  function matches(ctx, table, rec, c) {
    const f = field(table, c.f);
    if (!f) return true;
    const v = value(ctx, table, rec, f), arg = c.v;
    if (c.op === "empty" || c.op === "unchecked") return isBlank(v);
    if (c.op === "filled" || c.op === "checked") return !isBlank(v);
    if (arg == null || arg === "") return true; // a half-written filter hides nothing
    if (c.op === "is" || c.op === "isnot") { const hit = Array.isArray(v) ? v.includes(arg) : v === arg; return hit === (c.op === "is"); }
    if (["date", "created", "modified"].includes(f.type)) {
      if (isBlank(v)) return false;
      const d = typeof v === "number" ? ymd(new Date(v)) : v, today = day(ymd(new Date())), n = day(d);
      if (c.op === "past") return n <= today && n >= today - arg;
      if (c.op === "next") return n >= today && n <= today + +arg;
      return c.op === "before" ? d < arg : c.op === "after" ? d > arg : d === arg;
    }
    const s = text(ctx, table, rec, f).toLowerCase(), q = String(arg).toLowerCase();
    if (c.op === "has") return s.includes(q);
    if (c.op === "hasnot") return !s.includes(q);
    const n = parseNumber(arg);
    if (typeof v === "number" && n != null) return c.op === "=" ? v === n : c.op === "!=" ? v !== n : c.op === ">" ? v > n : c.op === "<" ? v < n : c.op === ">=" ? v >= n : v <= n;
    if (c.op === "=") return s === q;
    if (c.op === "!=") return s !== q;
    if (isBlank(v) || isErr(v)) return false;
    const k = compare(s, q);
    return c.op === ">" ? k > 0 : c.op === "<" ? k < 0 : c.op === ">=" ? k >= 0 : k <= 0;
  }

  // Select fields sort in the order of their options, everything else by value.
  function sortKey(ctx, table, rec, f) {
    const v = value(ctx, table, rec, f);
    if (f.type === "single") { const i = (f.options || []).findIndex(o => o.id === v); return i < 0 ? null : i; }
    if (Array.isArray(v)) return text(ctx, table, rec, f) || null;
    return isErr(v) || v === "" ? null : v;
  }

  function query(ctx, table, view, search) {
    let rows = [...(ctx.recs.get(table.id) || new Map()).values()];
    const fs = (view.filters || []).filter(c => field(table, c.f));
    if (fs.length) rows = rows.filter(r => view.any ? fs.some(c => matches(ctx, table, r, c)) : fs.every(c => matches(ctx, table, r, c)));
    const q = (search || "").trim().toLowerCase();
    if (q) rows = rows.filter(r => table.fields.some(f => text(ctx, table, r, f).toLowerCase().includes(q)));
    const sorts = (view.sorts || []).map(s => ({ f: field(table, s.f), dir: s.desc ? -1 : 1 })).filter(s => s.f);
    const keyed = rows.map(r => ({ r, k: sorts.map(s => sortKey(ctx, table, r, s.f)) }));
    keyed.sort((a, b) => {
      for (let i = 0; i < sorts.length; i++) {
        const x = a.k[i], y = b.k[i];
        if (x == null && y == null) continue;
        if (x == null) return 1; // blanks stay last either way
        if (y == null) return -1;
        const c = compare(x, y) * sorts[i].dir;
        if (c) return c;
      }
      return (a.r.o || 0) - (b.r.o || 0) || (a.r.id < b.r.id ? -1 : 1);
    });
    return keyed.map(x => x.r);
  }

  function groups(ctx, table, rows, f) {
    const map = new Map();
    for (const r of rows) {
      const label = text(ctx, table, r, f);
      if (!map.has(label)) map.set(label, { label, value: value(ctx, table, r, f), key: sortKey(ctx, table, r, f), rows: [] });
      map.get(label).rows.push(r);
    }
    return [...map.values()].sort((a, b) => a.key == null ? (b.key == null ? 0 : 1) : b.key == null ? -1 : compare(a.key, b.key));
  }

  /* ---------- CSV ---------- */
  function parseCSV(src, sep) {
    src = src.replace(/^\ufeff/, "");
    sep = sep || ",";
    const rows = [];
    let row = [], cell = "", q = false;
    for (let i = 0; i < src.length; i++) {
      const c = src[i];
      if (q) { if (c === '"') { if (src[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
      else if (c === '"' && !cell) q = true;
      else if (c === sep) { row.push(cell); cell = ""; }
      else if (c === "\n" || c === "\r") { if (c === "\r" && src[i + 1] === "\n") i++; row.push(cell); rows.push(row); row = []; cell = ""; }
      else cell += c;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(r => r.length > 1 || r[0] !== "");
  }
  const toCSV = rows => rows.map(r => r.map(c => {
    c = String(c == null ? "" : c);
    // A leading = + - @ would run as a formula in Excel or Sheets; plain numbers are safe.
    if (/^[=+\-@\t]/.test(c) && parseNumber(c) == null) c = "'" + c;
    return /[",\n\r]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c;
  }).join(",")).join("\r\n");

  function guessType(values) {
    const xs = values.map(v => v.trim()).filter(Boolean);
    if (!xs.length) return "text";
    const all = f => xs.every(f);
    if (all(x => /^(checked|true|false|yes|no)$/i.test(x))) return "check";
    if (all(x => /^-?\(?[$€£]/.test(x) && parseNumber(x) != null)) return "currency";
    if (all(x => /%$/.test(x) && parseNumber(x) != null)) return "percent";
    // Leading zeros mean an ID or a ZIP code, which must stay text.
    if (all(x => parseNumber(x) != null && !/^0\d/.test(x) && x.replace(/\D/g, "").length < 16)) return "number";
    if (all(x => /\d[/-]\d|[a-z]{3}/i.test(x) && x.length < 32 && parseDate(x) != null)) return "date";
    if (all(x => /^https?:\/\/\S+$/i.test(x))) return "url";
    if (all(x => /^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/.test(x))) return "email";
    if (xs.some(x => x.length > 120 || x.includes("\n"))) return "long";
    const kinds = new Set(xs.map(x => x.toLowerCase()));
    if (xs.length >= 6 && kinds.size <= 12 && kinds.size <= xs.length / 2 && all(x => x.length < 40)) return "single";
    return "text";
  }

  function tableFromCSV(name, rows, now) {
    const head = rows[0], body = rows.slice(1), used = new Set();
    const fields = head.map((h, i) => {
      let n = h.trim() || "Field " + (i + 1), k = n, j = 2;
      while (used.has(k.toLowerCase())) k = n + " " + j++;
      used.add(k.toLowerCase());
      const t = guessType(body.map(r => r[i] || ""));
      return { id: uid("f"), name: k, type: i === 0 && ["check", "single"].includes(t) ? "text" : t };
    });
    const table = { id: uid("t"), name, fields, views: [{ id: uid("v"), name: "All records", type: "grid" }] };
    const recs = body.map((r, i) => {
      const c = {};
      fields.forEach((f, k) => { const v = fromText(f, r[k]); if (v != null) c[f.id] = v; });
      return { id: uid("r"), t: table.id, o: i + 1, c, ct: now, mt: now };
    });
    return { table, recs };
  }

  /* ---------- schema changes ---------- */
  // Removing a field also removes what cannot work without it: its other half, and rollups through it.
  function dropFields(base, gone) {
    let more = true;
    const dead = f => gone.has(f.id);
    while (more) {
      more = false;
      const ids = new Map(base.tables.map(t => [t.id, t]));
      for (const t of base.tables) for (const f of t.fields) {
        if (dead(f)) continue;
        const cut = f.type === "backlink" && (gone.has(f.field) || !ids.has(f.table)) || f.type === "link" && !ids.has(f.table) || f.type === "rollup" && (gone.has(f.via) || gone.has(f.target));
        if (cut) { gone.add(f.id); more = true; }
      }
      for (const t of base.tables) for (const f of t.fields) if (f.type === "backlink" && dead(f) && !gone.has(f.field)) { gone.add(f.field); more = true; }
    }
    for (const t of base.tables) {
      t.fields = t.fields.filter(f => !dead(f));
      for (const v of t.views) {
        for (const k of ["filters", "sorts"]) if (v[k]) v[k] = v[k].filter(x => !gone.has(x.f));
        if (v.hidden) v.hidden = v.hidden.filter(id => !gone.has(id));
        for (const k of ["group", "by"]) if (gone.has(v[k])) delete v[k];
      }
    }
    return gone;
  }

  /* ---------- backups ---------- */
  const FORMAT = "tablekeep-backup";
  // bases = [{base, recs: [record]}]
  const makeBackup = (bases, now) => ({ format: FORMAT, version: 1, savedAt: new Date(now).toISOString(), bases });
  const contentKey = bases => hash(JSON.stringify(bases));
  function hash(s) {
    let a = 0x811c9dc5, b = 0x1505;
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 16777619); b = Math.imul(b, 33) ^ c; }
    return (a >>> 0).toString(36) + (b >>> 0).toString(36) + s.length.toString(36);
  }

  function readBackup(src) {
    let d;
    try { d = JSON.parse(src); } catch (e) { throw Error("This file is damaged or is not a Tablekeep backup."); }
    if (!d || d.format !== FORMAT || !Array.isArray(d.bases)) throw Error("This is not a Tablekeep backup.");
    if (d.version !== 1) throw Error("This backup was made by a newer version of Tablekeep.");
    const id = v => typeof v === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(v);
    for (const b of d.bases) {
      const ok = b && b.base && typeof b.base.name === "string" && Array.isArray(b.base.tables) && b.base.tables.length && Array.isArray(b.recs) &&
        b.base.tables.every(t => t && id(t.id) && typeof t.name === "string" && Array.isArray(t.fields) && t.fields.length && Array.isArray(t.views) && t.views.length &&
          t.fields.every(f => f && id(f.id) && typeof f.name === "string" && (TYPES[f.type] || f.type === "backlink"))) &&
        b.recs.every(r => r && id(r.id) && id(r.t) && r.c && typeof r.c === "object");
      if (!ok) throw Error("This backup is incomplete, so nothing was restored.");
    }
    return d;
  }

  // Restored bases get a new base id and keep the ids inside, so nothing existing is overwritten.
  const restoreCopy = (entry, name) => ({ base: Object.assign(clone(entry.base), { id: uid("b"), name }), recs: clone(entry.recs) });

  /* Drive calls have an input limit, so long backups go up as several files.
     Cut by encoded size, and never through the middle of a character. */
  function splitText(s, max) {
    const parts = [];
    let from = 0, size = 0;
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i), w = c === 34 || c === 92 ? 2 : c < 32 ? 6 : c < 128 ? 1 : 3;
      if (size + w > max && i > from && !(c >= 0xdc00 && c <= 0xdfff)) { parts.push(s.slice(from, i)); from = i; size = 0; }
      size += w;
    }
    parts.push(s.slice(from));
    return parts;
  }

  // "Tablekeep backup 2026-12-30 14.05.22 k3f (2 of 3).json"
  const backupName = (d, tag, i, n) => "Tablekeep backup " + ymd(d) + " " + [d.getHours(), d.getMinutes(), d.getSeconds()].map(pad).join(".") + " " + tag + (n > 1 ? " (" + i + " of " + n + ")" : "") + ".json";
  function listBackups(files) {
    const sets = new Map();
    for (const f of files) {
      const m = /^Tablekeep backup (\d{4}-\d\d-\d\d) (\d\d)\.(\d\d)\.(\d\d) (\w+)(?: \((\d+) of (\d+)\))?\.json$/.exec(f.title || "");
      if (!m || !f.id) continue;
      const key = m[1] + m[2] + m[3] + m[4] + m[5];
      const s = sets.get(key) || sets.set(key, { key, when: m[1] + "T" + m[2] + ":" + m[3] + ":" + m[4], total: +(m[7] || 1), parts: new Map(), size: 0 }).get(key);
      if (!s.parts.has(+(m[6] || 1))) { s.parts.set(+(m[6] || 1), f.id); s.size += +f.fileSize || 0; }
    }
    return [...sets.values()].map(s => ({ key: s.key, when: s.when, size: s.size, complete: s.parts.size === s.total, ids: [...s.parts].sort((a, b) => a[0] - b[0]).map(p => p[1]) })).sort((a, b) => a.key < b.key ? 1 : -1);
  }

  const api = {
    uid, clone, same, ymd, TYPES, COMPUTED, NUMERIC, HUES, OPS, NOARG, FN, parseDate, parseNumber, fromText, field, value, text, show, title, isErr, isBlank, fmtDate, fmtTime,
    toIds, toNames, checkFormula, opsFor, query, groups, parseCSV, toCSV, tableFromCSV, dropFields, makeBackup, contentKey, readBackup, restoreCopy, splitText, backupName, listBackups
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.TK = api;
})(this);
