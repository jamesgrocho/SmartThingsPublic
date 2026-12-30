/* Tablekeep interface. Data lives in the page's shared store:
     bases/<base>                     name, order and tables (fields and views)
     bases/<base>/<table>/<record>    one document per record
     settings/backup                  when the last Drive backup ran
   Every change goes through commit(), which saves it and remembers how to undo it. */
{
  const $ = s => document.querySelector(s), K = TK;
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";");
  const ROW = 40, MAX = 1000;
  const X = '<svg viewBox="0 0 20 20"><path d="m5 5 10 10M15 5 5 15"/></svg>', TICK = '<svg viewBox="0 0 20 20"><path d="m4 10 4 4 8-9"/></svg>';
  const VIEWS = { grid: "Grid", board: "Board", calendar: "Calendar", gallery: "Gallery" };

  let db = null, ready = false, base = null, table = null, view = null;   // ids
  let search = "", sel = null, picked = new Set(), open = null, month = null, items = [], drag = null;
  const bases = new Map(), recs = new Map(), subs = new Map(), loaded = new Set();
  let ctx = { tables: new Map(), recs }, backup = null, busy = "", backupError = "", retryAt = 0;
  const past = [], future = [];

  const mem = (k, v) => { try { return v === undefined ? localStorage.getItem("tk-" + k) : localStorage.setItem("tk-" + k, v); } catch (e) { return null; } };
  const B = () => bases.get(base), T = () => { const b = B(); return b && (b.tables.find(t => t.id === table) || b.tables[0]); };
  const V = () => { const t = T(); return t && (t.views.find(v => v.id === view) || t.views[0]); };
  const R = id => (recs.get(T().id) || new Map()).get(id);
  const shown = (t, v) => t.fields.filter((f, i) => !i || !(v.hidden || []).includes(f.id));
  const fresh = () => { ctx = { tables: new Map((B() ? B().tables : []).map(t => [t.id, t])), recs }; };

  /* ---------- saving ---------- */
  const queue = new Map(), flying = new Map(), failed = new Map();
  const dirty = p => queue.has(p) || flying.has(p) || failed.has(p);
  const waiting = () => queue.size + flying.size + failed.size;

  async function put(path, val) {
    for (let i = 0; ; i++) {
      try { const d = db.doc(path); return await (val ? d.set(val) : d.delete()); }
      catch (e) {
        if (i > 5 || !["unavailable", "resource_exhausted"].includes(e && e.code)) throw e;
        await new Promise(r => setTimeout(r, 400 * 2 ** i * (1 + Math.random())));
      }
    }
  }
  function pump() {
    if (!db) { queue.clear(); return; }
    for (const [path, val] of queue) {
      if (flying.size >= 6) break;
      if (flying.has(path)) continue;
      queue.delete(path); flying.set(path, val);
      put(path, val).catch(e => { if (!queue.has(path)) failed.set(path, { val, code: e && e.code }); }).finally(() => { flying.delete(path); pump(); saveState(); });
    }
    saveState();
  }
  function saveState() {
    const el = $("#save");
    el.className = failed.size ? "bad" : "";
    el.textContent = !db ? (ready ? "Not saving" : "") : failed.size ? "Not saved" : queue.size + flying.size > 8 ? "Saving, " + (queue.size + flying.size) + " left" : waiting() ? "Saving" : "Saved";
    note();
  }
  function note() {
    const n = $("#note"), codes = [...failed.values()].map(f => f.code);
    let m = "", b = "";
    if (failed.size) {
      m = codes.includes("quota_exceeded") ? "Storage is full, so " + failed.size + " change(s) are not saved. Delete some records, then try again." : codes.includes("invalid_argument") ? "You can view this but not change it, so your last change was not saved." : failed.size + " change(s) could not be saved. Keep this page open and try again.";
      b = '<button class="line" data-act="retry">Try again</button>';
    } else if (ready && !db) m = "Nothing is being saved in this view. Open Tablekeep in Claude while signed in to keep your work.";
    n.hidden = !m;
    n.innerHTML = m ? "<span>" + esc(m) + "</span>" + b : "";
  }

  function find(path) {
    const s = path.split("/");
    return s.length === 2 ? bases.get(s[1]) : s[1] === base ? (recs.get(s[2]) || new Map()).get(s[3]) : undefined;
  }
  function local(path, val) {
    const s = path.split("/");
    if (s.length === 2) val ? bases.set(s[1], val) : bases.delete(s[1]);
    else if (s[1] === base) { if (!recs.has(s[2])) recs.set(s[2], new Map()); val ? recs.get(s[2]).set(s[3], val) : recs.get(s[2]).delete(s[3]); }
  }
  function write(changes, side) {
    $("#toast").innerHTML = ""; // an older Undo button would now undo the wrong thing
    for (const c of changes) { local(c.path, c[side]); failed.delete(c.path); queue.set(c.path, c[side]); }
    pump(); sync(); draw();
  }
  function commit(changes) {
    changes = changes.map(c => ({ path: c.path, before: K.clone(find(c.path)) || null, after: c.after })).filter(c => !K.same(c.before, c.after));
    if (!changes.length) return;
    past.push(changes); if (past.length > 100) past.shift();
    future.length = 0;
    write(changes, "after");
  }
  function step(from, to, side) { const c = from.pop(); if (c) { closePop(); to.push(c); write(c, side); } }

  const rpath = (t, id) => "bases/" + base + "/" + t + "/" + id;
  const saveBase = b => ({ path: "bases/" + b.id, after: b });
  function editBase(fn, more) { const b = K.clone(B()); const extra = fn(b); commit([saveBase(b), ...(extra || []), ...(more || [])]); }
  const editTable = fn => editBase(b => fn(b.tables.find(t => t.id === T().id), b));
  const editView = fn => { const id = V().id; editTable(t => { fn(t.views.find(v => v.id === id)); }); };
  function withCells(r, c) { const n = K.clone(r); for (const k in c) c[k] == null || Array.isArray(c[k]) && !c[k].length ? delete n.c[k] : n.c[k] = c[k]; n.mt = Date.now(); return n; }
  const setCells = (r, c, t) => commit([{ path: rpath((t || T()).id, r.id), after: withCells(r, c) }]);
  function newRec(t, c, off) {
    let o = 0; for (const r of (recs.get(t.id) || new Map()).values()) o = Math.max(o, r.o || 0);
    const now = Date.now(); return { id: K.uid("r"), t: t.id, o: o + 1 + (off || 0), c: c || {}, ct: now, mt: now };
  }
  const room = (t, n) => { if ((recs.get(t.id) || new Map()).size + n <= MAX) return true; toast("A table holds up to " + MAX.toLocaleString() + " records. Split the data across tables."); return false; };
  function addRec(c, show) {
    const t = T(); if (!room(t, 1) || db && !loaded.has(t.id)) return;
    const r = newRec(t, c); commit([{ path: rpath(t.id, r.id), after: r }]);
    if (show) { open = r.id; draw(); } return r;
  }

  /* Large additions: records first, the base last, so a half-finished import never shows up. */
  async function bulk(list, last, label) {
    let done = 0, i = 0;
    const work = async () => { while (i < list.length) { const c = list[i++]; if (db) await put(c.path, c.after); done++; if (done % 10 === 0) busyBox(label + ": " + done + " of " + list.length); } };
    busyBox(label);
    await Promise.all(Array.from({ length: 6 }, work));
    if (db) await put(last.path, last.after);
    else for (const c of list) local(c.path, c.after);
    local(last.path, last.after);
  }

  /* ---------- live data ---------- */
  function onErr(e) { if (e && e.code === "revoked") { db = null; ready = true; } $("#note").hidden = false; $("#note").textContent = "Your data can’t be reached right now. Reload the page to try again."; }
  function sync() {
    const b = B();
    fresh();
    if (!db) return;
    const want = new Set((b ? b.tables : []).map(t => base + "/" + t.id));
    for (const [k, off] of subs) if (!want.has(k)) { off(); subs.delete(k); loaded.delete(k.split("/")[1]); }
    for (const k of want) if (!subs.has(k)) {
      const [bid, tid] = k.split("/");
      subs.set(k, db.collection("bases/" + k).onSnapshot(s => {
        if (bid !== base) return;
        if (!recs.has(tid)) recs.set(tid, new Map());
        for (const c of s.docChanges()) { const p = "bases/" + k + "/" + c.doc.id; if (!dirty(p)) local(p, c.type === "removed" ? null : c.doc.data()); }
        if (!s.metadata.fromCache || s.size) loaded.add(tid);
        fresh(); draw();
      }, onErr));
    }
  }
  function go(b, t, v) {
    if (b !== base) { recs.clear(); loaded.clear(); past.length = future.length = 0; for (const off of subs.values()) off(); subs.clear(); }
    if (b !== base || t !== table) { search = ""; picked.clear(); }
    base = b; table = t || null; view = v || mem("v-" + t) || null; sel = open = null;
    mem("base", b || ""); if (t) mem("t-" + b, t); if (t && v) mem("v-" + t, v);
    closePop(); sync(); draw(true);
  }
  const sorted = () => [...bases.values()].sort((a, b) => (a.o || 0) - (b.o || 0));

  /* ---------- drawing ---------- */
  let due = false, reset = false;
  function draw(top) { reset = reset || !!top; if (!due) { due = true; requestAnimationFrame(() => { due = false; paint(); reset = false; }); } }

  function chips(f, ids) { return ids.map(id => (f.options || []).find(o => o.id === id)).filter(Boolean).map(o => '<span class="chip" style="background:' + K.HUES[(o.color | 0) % K.HUES.length] + '">' + esc(o.name) + "</span>").join(""); }
  function cell(t, r, f) {
    const v = K.value(ctx, t, r, f);
    if (f.type === "check") return '<span class="tick' + (v ? " y" : "") + '">' + (v ? TICK : "") + "</span>";
    if (v == null || v === "") return "";
    if (K.isErr(v)) return '<span class="err" title="' + esc(v.error) + '">' + esc(v.error) + "</span>";
    if (f.type === "single" || f.type === "multi") return chips(f, [].concat(v));
    if (f.type === "rating") return '<span class="star" aria-label="' + v + ' of 5">' + "★".repeat(v) + "</span>";
    if (f.type === "link" || f.type === "backlink") { const ot = ctx.tables.get(f.table), m = recs.get(f.table); return ot && m ? v.map(id => '<span class="chip ref">' + esc(K.title(ctx, ot, m.get(id))) + "</span>").join("") : ""; }
    const s = K.show(ctx, f, v, t);
    const href = f.type === "url" && /^https?:\/\//i.test(v) ? v : f.type === "email" ? "mailto:" + encodeURIComponent(v).replace("%40", "@") : "";
    return href ? '<span><a href="' + esc(href) + '" target="_blank" rel="noopener">' + esc(s) + "</a></span>" : "<span>" + esc(s) + "</span>";
  }
  const isNum = f => K.NUMERIC.has(f.type) && f.type !== "rating";
  const width = (v, f, i) => (v.widths && v.widths[f.id]) || (i ? { check: 100, long: 260, rating: 120 }[f.type] || 170 : 220);

  function paint() {
    const b = B(), t = T(), v = V();
    $("#undo").disabled = !past.length; $("#redo").disabled = !future.length;
    $("#basebtn").textContent = b ? b.name : ready ? "Start a base" : "Loading";
    paintBackup();
    if (!ready) return;
    if (!t) {
      $("#tabs").innerHTML = $("#tools").innerHTML = ""; $("#side").hidden = true;
      if (!$(".start")) $("#main").innerHTML = startPage();
      return;
    }
    table = t.id; view = v.id;
    const tabs = $("#tabs"), x = tabs.scrollLeft;
    tabs.innerHTML = b.tables.map(q => '<button data-act="tab" data-id="' + esc(q.id) + '"' + (q.id === t.id ? ' aria-current="page" class="menu" title="Table options"' : "") + ">" + esc(q.name) + "</button>").join("") + '<button data-act="addtable">+ Add table</button>';
    tabs.scrollLeft = x;
    paintTools(t, v);
    if (db && !loaded.has(t.id) && !(recs.get(t.id) || new Map()).size) { $("#main").innerHTML = '<p class="wait">Loading records</p>'; return; }
    ({ grid: paintGrid, board: paintBoard, calendar: paintCal, gallery: paintGal }[v.type] || paintGrid)(t, v);
    paintSide(t);
  }

  function paintTools(t, v) {
    if (document.activeElement && document.activeElement.id === "q") { return; }
    const n = a => a && a.length ? " (" + a.length + ")" : "", g = v.group && K.field(t, v.group), by = v.by && K.field(t, v.by);
    $("#tools").innerHTML = '<button class="menu" data-act="views">' + esc(v.name) + "</button>" +
      '<button data-act="hide" class="' + ((v.hidden || []).length ? "on" : "") + '">Fields' + n(v.hidden).replace(")", " hidden)") + "</button>" +
      '<button data-act="filter" class="' + ((v.filters || []).length ? "on" : "") + '">Filter' + n(v.filters) + "</button>" +
      '<button data-act="sort" class="' + ((v.sorts || []).length ? "on" : "") + '">Sort' + n(v.sorts) + "</button>" +
      (v.type === "grid" ? '<button data-act="group" class="' + (g ? "on" : "") + '">' + (g ? "Grouped by " + esc(g.name) : "Group") + "</button>" : "") +
      (v.type === "board" || v.type === "calendar" ? '<button data-act="by">' + (v.type === "board" ? "Columns: " : "Dates: ") + esc(by ? by.name : "choose") + "</button>" : "") +
      '<input id="q" type="search" placeholder="Search this table" aria-label="Search this table" value="' + esc(search) + '">' +
      (picked.size ? '<button class="danger" data-act="delpicked">Delete ' + picked.size + " selected</button>" : "") + '<span class="gap"></span><button class="solid" data-act="new">New record</button>';
  }

  /* Grid: only the rows on screen are in the page. */
  function paintGrid(t, v) {
    const rows = K.query(ctx, t, v, search), fs = shown(t, v), gf = v.group && K.field(t, v.group), main = $("#main");
    const ws = fs.map((f, i) => width(v, f, i));
    items = [];
    let n = 0;
    if (gf) for (const g of K.groups(ctx, t, rows, gf)) { items.push({ g }); for (const r of g.rows) items.push({ r, n: ++n }); }
    else for (const r of rows) items.push({ r, n: ++n });
    items.push({ add: 1 });
    let el = $(".grid");
    if (!el || reset || el.dataset.v !== v.id) {
      main.innerHTML = '<div class="grid" tabindex="0" role="grid" aria-label="' + esc(t.name) + '"><div class="head" role="row"></div><div class="canvas"><div class="rows"></div></div><div class="foot"></div></div>';
      el = $(".grid"); el.dataset.v = v.id; el.addEventListener("scroll", () => body(), { passive: true });
    }
    const col = (f, i, inner, cls) => '<div class="c ' + (i ? "" : "p ") + (cls || "") + '" style="width:' + ws[i] + 'px"' + inner + "</div>";
    $(".head").innerHTML = '<div class="n"><input type="checkbox" data-act="pickall" aria-label="Select all records"' + (picked.size && picked.size === rows.length ? " checked" : "") + "></div>" +
      fs.map((f, i) => col(f, i, ' role="columnheader"><button data-act="field" data-f="' + f.id + '" title="' + esc(f.name + " · " + (K.TYPES[f.type] || "Linked records")) + '">' + esc(f.name) + '</button><span class="grip" data-grip="' + f.id + '"></span>')).join("") + '<div class="c addf"><button data-act="addfield">+ Add field</button></div>';
    $(".foot").innerHTML = '<div class="n"></div>' + fs.map((f, i) => {
      let s = i ? "" : rows.length + (rows.length === 1 ? " record" : " records");
      if (i && (isNum(f) && f.type !== "percent" || f.type === "formula" || f.type === "rollup")) {
        const xs = rows.map(r => K.value(ctx, t, r, f)).filter(x => typeof x === "number");
        if (xs.length) s = "Sum " + K.show(ctx, f, xs.reduce((a, b) => a + b, 0), t);
      }
      return col(f, i, "><span>" + esc(s) + "</span>", i ? "num" : "");
    }).join("") + '<div class="c addf"></div>';
    $(".canvas").style.cssText = "height:" + items.length * ROW + "px;min-width:" + (184 + ws.reduce((a, b) => a + b, 0)) + "px";
    el._d = { t, v, fs, ws };
    body();
  }
  function body() {
    const el = $(".grid"); if (!el || !el._d) return;
    const { t, fs, ws } = el._d, a = Math.max(0, Math.floor(el.scrollTop / ROW) - 6), z = Math.min(items.length, a + Math.ceil(el.clientHeight / ROW) + 14);
    let h = "";
    for (let i = a; i < z; i++) {
      const it = items[i], at = 'style="top:' + i * ROW + 'px"';
      if (it.g) h += '<div class="r g" ' + at + "><span>" + esc(it.g.label || "Empty") + ' <span class="dim">' + it.g.rows.length + "</span></span></div>";
      else if (it.add) h += '<div class="r addr" ' + at + '><button data-act="new">+ Add record</button></div>';
      else {
        const r = it.r, p = picked.has(r.id);
        h += '<div class="r' + (p ? " pick" : "") + '" role="row" data-r="' + r.id + '" ' + at + '><div class="n"><input type="checkbox" data-act="pick" aria-label="Select record ' + it.n + '"' + (p ? " checked" : "") + ">" + it.n + "</div>" +
          fs.map((f, k) => { const s = sel && sel.r === r.id && sel.f === f.id; return '<div role="gridcell"' + (s ? ' aria-selected="true"' : "") + ' class="c' + (k ? "" : " p") + (isNum(f) ? " num" : "") + (s ? " sel" : "") + '" data-f="' + f.id + '" style="width:' + ws[k] + 'px">' + cell(t, r, f) + (k ? "" : '<button class="open" data-act="open">Open</button>') + "</div>"; }).join("") + '<div class="c addf"></div></div>';
      }
    }
    el.querySelector(".rows").innerHTML = h;
  }

  function card(t, v, r, skip, drag) {
    const fs = shown(t, v).slice(1).filter(f => f.id !== skip && !K.isBlank(K.value(ctx, t, r, f))).slice(0, 5);
    return '<button class="card" data-act="open" data-r="' + r.id + '"' + (drag ? ' draggable="true"' : "") + "><h4>" + esc(K.title(ctx, t, r)) + "</h4><dl>" + fs.map(f => "<div><dt>" + esc(f.name) + "</dt><dd>" + cell(t, r, f).replace(/<\/?a\b[^>]*>/g, "") + "</dd></div>").join("") + "</dl></button>";
  }
  function keepScroll(html, cls) {
    const o = $("#main ." + cls), x = o && !reset ? [o.scrollLeft, o.scrollTop, [...o.children].map(c => c.scrollTop)] : null;
    $("#main").innerHTML = html;
    if (x) { const n = $("#main ." + cls); [...n.children].forEach((c, i) => { c.scrollTop = x[2][i] || 0; }); n.scrollLeft = x[0]; n.scrollTop = x[1]; }
  }
  function paintBoard(t, v) {
    const f = K.field(t, v.by);
    if (!f || f.type !== "single") { $("#main").innerHTML = '<p class="wait">Choose a single select field for the columns, using the Columns button above.</p>'; return; }
    const rows = K.query(ctx, t, v, search), cols = [...(f.options || []), { id: "", name: "No " + f.name.toLowerCase() }];
    keepScroll('<div class="board">' + cols.map(o => {
      const rs = rows.filter(r => o.id ? r.c[f.id] === o.id : !(f.options || []).some(q => q.id === r.c[f.id]));
      return '<section class="col" data-col="' + esc(o.id) + '"><h3>' + (o.id ? chips(f, [o.id]) : "<span>" + esc(o.name) + "</span>") + '<span class="dim">' + rs.length + "</span></h3>" + rs.map(r => card(t, v, r, f.id, true)).join("") + '<button class="dim" data-act="newin" data-v="' + esc(o.id) + '">+ Add record</button></section>';
    }).join("") + "</div>", "board");
  }
  function paintGal(t, v) {
    const rows = K.query(ctx, t, v, search);
    keepScroll('<div class="gal">' + (rows.map(r => card(t, v, r)).join("") || '<p class="dim">' + (recs.get(t.id) && recs.get(t.id).size ? "No records match this view." : "No records yet. Choose New record to add one.") + "</p>") + "</div>", "gal");
  }
  function paintCal(t, v) {
    const f = K.field(t, v.by);
    if (!f) { $("#main").innerHTML = '<p class="wait">Choose a date field, using the Dates button above.</p>'; return; }
    const now = new Date(), m = month || (month = new Date(now.getFullYear(), now.getMonth(), 1)), on = new Map();
    let undated = 0;
    for (const r of K.query(ctx, t, v, search)) { let d = K.value(ctx, t, r, f); if (typeof d === "number") d = K.ymd(new Date(d)); if (!/^\d{4}-/.test(d || "")) undated++; else (on.get(d) || on.set(d, []).get(d)).push(r); }
    const d = new Date(m); d.setDate(1 - d.getDay());
    let h = "";
    do { for (let i = 0; i < 7; i++) {
      const k = K.ymd(d);
      h += '<div class="day' + (d.getMonth() !== m.getMonth() ? " off" : "") + (k === K.ymd(now) ? " now" : "") + '"><button class="d" ' + (f.type === "date" ? 'data-act="newon" data-v="' + k + '" title="Add a record on this day"' : "disabled") + ">" + d.getDate() + "</button>" + (on.get(k) || []).map(r => '<button class="ev" data-act="open" data-r="' + r.id + '">' + esc(K.title(ctx, t, r)) + "</button>").join("") + "</div>";
      d.setDate(d.getDate() + 1);
    } } while (d.getMonth() === m.getMonth());
    keepScroll('<div class="cal"><header><h2>' + m.toLocaleDateString("en-US", { month: "long", year: "numeric" }) + '</h2><button class="line" data-act="month" data-v="-1">Previous</button><button class="line" data-act="month" data-v="0">Today</button><button class="line" data-act="month" data-v="1">Next</button></header><div class="month">' + ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map(x => "<b>" + x + "</b>").join("") + h + "</div>" + (undated ? '<p class="dim">' + undated + " without a date</p>" : "") + "</div>", "cal");
  }

  /* ---------- record panel ---------- */
  function paintSide(t) {
    const el = $("#side"), r = open && R(open);
    if (!r) { open = null; el.hidden = true; el.innerHTML = ""; return; }
    if (el.dataset.r === r.id && el.contains(document.activeElement) && document.activeElement.matches("input:not([type=checkbox]),textarea")) return;
    const y = el.dataset.r === r.id ? el.scrollTop : 0, focus = el.contains(document.activeElement) && document.activeElement.id;
    el.dataset.r = r.id; el.hidden = false;
    el.innerHTML = '<header><button class="line" data-act="dup">Duplicate</button><button class="line danger" data-act="delrec">Delete</button><span class="gap"></span><button class="x" data-act="close" aria-label="Close record">' + X + "</button></header><h2>" + esc(K.title(ctx, t, r)) + "</h2>" + t.fields.map(f => control(t, r, f)).join("");
    el.scrollTop = y; if (focus && document.getElementById(focus)) document.getElementById(focus).focus({ preventScroll: true });
  }
  function control(t, r, f) {
    const v = r.c[f.id], id = "c-" + f.id, lab = '<b id="l-' + f.id + '">' + esc(f.name) + "</b>", a = ' id="' + id + '" data-in="' + f.id + '" aria-labelledby="l-' + f.id + '"';
    if (K.COMPUTED.has(f.type)) return '<div class="f">' + lab + '<div class="ro">' + (cell(t, r, f) || '<span class="dim">Empty</span>') + "</div></div>";
    if (f.type === "check") return '<div class="f">' + lab + '<input type="checkbox"' + a + (v ? " checked" : "") + "></div>";
    if (f.type === "rating") return '<div class="f">' + lab + '<div class="stars">' + [1, 2, 3, 4, 5].map(n => '<button id="' + id + n + '" data-act="star" data-f="' + f.id + '" data-v="' + n + '" aria-label="' + n + ' of 5">' + (n <= (v || 0) ? "★" : "☆") + "</button>").join("") + "</div></div>";
    if (["single", "multi", "link"].includes(f.type)) return '<div class="f">' + lab + '<button class="pickb" id="' + id + '" data-act="choose" data-f="' + f.id + '" aria-labelledby="l-' + f.id + '">' + (cell(t, r, f) || '<span class="dim">Choose</span>') + "</button></div>";
    if (f.type === "long") return '<label class="f">' + lab + "<textarea" + a + ">" + esc(v) + "</textarea></label>";
    const type = f.type === "date" ? "date" : { url: "url", email: "email", phone: "tel" }[f.type] || "text";
    return '<label class="f">' + lab + '<input type="' + type + '"' + (isNum(f) ? ' inputmode="decimal"' : "") + a + ' value="' + esc(v) + '">' + (f.type === "url" && /^https?:\/\//i.test(v || "") ? '<a href="' + esc(v) + '" target="_blank" rel="noopener">Open link</a>' : "") + "</label>";
  }

  /* ---------- popovers, dialogs, messages ---------- */
  let popBack = null;
  function pop(anchor, html, setup) {
    const p = $("#pop"), q = anchor && anchor.getBoundingClientRect ? anchor.getBoundingClientRect() : anchor;
    popBack = document.activeElement && document.activeElement.id ? "#" + document.activeElement.id : null;
    p.innerHTML = html; p.hidden = false; p.style.left = p.style.top = "0";
    const w = p.offsetWidth, h = p.offsetHeight;
    p.style.left = Math.max(8, Math.min(q.left, innerWidth - w - 8)) + "px";
    p.style.top = (q.bottom + h + 8 < innerHeight ? q.bottom + 2 : Math.max(8, Math.min(q.top - h - 2, innerHeight - h - 8))) + "px";
    if (setup) setup(p);
    const f = p.querySelector("[autofocus]") || p.querySelector("button,input,select"); if (f) f.focus();
  }
  function closePop() { const p = $("#pop"); if (p.hidden) return; p.hidden = true; p.innerHTML = ""; p.onclick = p.oninput = p.onchange = p.onkeydown = null; const el = popBack && $(popBack) || $(".grid"); if (el) el.focus({ preventScroll: true }); }
  const item = (act, label, extra) => '<button class="item" data-act="' + act + '" ' + (extra || "") + "><span>" + esc(label) + "</span></button>";
  function dialog(html, setup) { closePop(); const d = $("#dlg"); d.oncancel = d.onsubmit = d.onclick = d.oninput = d.onchange = null; d.innerHTML = html; if (!d.open) d.showModal(); if (setup) setup(d); }
  const shut = () => { const d = $("#dlg"); if (d.open) d.close(); };
  function busyBox(m) { const d = $("#dlg"), p = d.querySelector(".busy"); if (d.open && p) p.textContent = m; else dialog('<h2>Working</h2><p class="busy" role="status">' + esc(m) + '</p><p class="dim">Keep this page open.</p>', d => { d.oncancel = e => e.preventDefault(); }); }
  let tt;
  function toast(m, undo) { clearTimeout(tt); $("#toast").innerHTML = "<span>" + esc(m) + "</span>" + (undo ? '<button data-act="undo">Undo</button>' : ""); tt = setTimeout(() => { $("#toast").innerHTML = ""; }, 7000); }
  const ask = (title, text, yes, danger) => new Promise(res => dialog("<h2>" + esc(title) + "</h2><p>" + esc(text) + '</p><div class="acts"><button class="solid" data-y>' + esc(yes) + '</button><button class="line" data-n>Cancel</button></div>', d => { d.onclick = e => { const y = e.target.closest("[data-y]"); if (y || e.target.closest("[data-n]")) { shut(); res(!!y); } }; d.oncancel = () => res(false); }));
  const askName = (title, val, yes) => new Promise(res => dialog("<form><h2>" + esc(title) + '</h2><label class="f"><b>Name</b><input id="nm" required maxlength="80" value="' + esc(val) + '"></label><div class="acts"><button class="solid">' + esc(yes) + '</button><button type="button" class="line" data-n>Cancel</button></div></form>', d => {
    d.querySelector("input").select();
    d.onsubmit = e => { e.preventDefault(); const n = $("#nm").value.trim(); if (n) { shut(); res(n); } }; d.onclick = e => { if (e.target.closest("[data-n]")) { shut(); res(null); } }; d.oncancel = () => res(null);
  }));

  /* Choose options or linked records */
  function chooser(anchor, t, rid, f) {
    const multi = f.type !== "single", isLink = f.type === "link", ot = isLink && ctx.tables.get(f.table);
    let q = "", at = 0, list = [];
    const cur = () => [].concat((recs.get(t.id).get(rid) || { c: {} }).c[f.id] || []);
    const all = () => isLink ? [...(recs.get(f.table) || new Map()).values()].sort((a, b) => a.o - b.o).map(r => ({ id: r.id, name: K.title(ctx, ot, r) })) : (K.field(T().id === t.id ? T() : t, f.id).options || []);
    const lines = () => {
      const have = cur(), n = q.trim().toLowerCase();
      list = all().filter(o => o.name.toLowerCase().includes(n));
      if (isLink) list = [...list.filter(o => have.includes(o.id)), ...list.filter(o => !have.includes(o.id))].slice(0, 60);
      if (n && !all().some(o => o.name.toLowerCase() === n) && (!isLink || !K.COMPUTED.has(ot.fields[0].type))) list.push({ make: q.trim() });
      at = Math.max(0, Math.min(at, list.length - 1));
      return list.map((o, i) => '<button class="item' + (i === at ? " at" : "") + '" data-i="' + i + '">' + (o.make ? "<span>Add “" + esc(o.make) + "”</span>" : '<span class="tick' + (have.includes(o.id) ? " y" : "") + '">' + (have.includes(o.id) ? TICK : "") + "</span>" + (isLink ? "<span>" + esc(o.name) + "</span>" : chips({ options: [o] }, [o.id]))) + "</button>").join("") || '<p class="dim">' + (isLink ? "Nothing to link yet. Type a name to add one." : "Type a name to add an option.") + "</p>";
    };
    pop(anchor, '<input id="pq" autofocus autocomplete="off" placeholder="Find or add" aria-label="Find or add"><div class="ls"></div>', p => {
      const ls = p.querySelector(".ls"), show = () => { ls.innerHTML = lines(); };
      const pick = o => {
        if (!o) return;
        const r = recs.get(t.id).get(rid); if (!r) return closePop();
        const changes = []; let id = o.id;
        if (o.make && isLink) { if (!room(ot, 1)) return; const first = K.clone(ot.fields[0]), nr = newRec(ot, {}), val = K.fromText(first, o.make); if (val == null) return toast("Add this record in the " + ot.name + " table instead."); nr.c[first.id] = val; id = nr.id; changes.push({ path: rpath(ot.id, id), after: nr }); }
        else if (o.make) { const b = K.clone(B()), nf = K.field(b.tables.find(x => x.id === t.id), f.id); id = K.fromText(K.clone({ type: "single", options: [] }), o.make); nf.options = [...nf.options || [], { id, name: o.make, color: (nf.options || []).length % K.HUES.length }]; changes.push(saveBase(b)); }
        const have = cur(), next = multi ? (have.includes(id) ? have.filter(x => x !== id) : [...have, id]) : have[0] === id ? null : id;
        changes.push({ path: rpath(t.id, rid), after: withCells(r, { [f.id]: next }) });
        commit(changes);
        if (!multi) return closePop();
        $("#pq").value = q = ""; show();
      };
      show();
      p.oninput = e => { q = e.target.value; at = 0; show(); };
      p.onclick = e => { const b = e.target.closest("[data-i]"); if (b) { pick(list[+b.dataset.i]); const i = $("#pq"); if (i) i.focus(); } };
      p.onkeydown = e => { if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); at += e.key === "ArrowDown" ? 1 : -1; show(); const a = ls.querySelector(".at"); if (a) a.scrollIntoView({ block: "nearest" }); } else if (e.key === "Enter") { e.preventDefault(); pick(list[at]); } else if (e.key === "Tab") { e.preventDefault(); closePop(); } };
    });
  }

  /* ---------- editing in the grid ---------- */
  const at = () => sel && { i: items.findIndex(x => x.r && x.r.id === sel.r), k: $(".grid") ? $(".grid")._d.fs.findIndex(f => f.id === sel.f) : -1 };
  function select(i, k, dir) {
    const g = $(".grid"), fs = g._d.fs;
    while (items[i] && !items[i].r) i += dir || 1;
    if (!items[i]) return;
    k = Math.max(0, Math.min(k, fs.length - 1)); sel = { r: items[i].r.id, f: fs[k].id };
    const y = i * ROW, hh = 40, fh = 33, vh = g.clientHeight - hh - fh, ws = g._d.ws;
    if (y < g.scrollTop) g.scrollTop = y; else if (y + ROW > g.scrollTop + vh) g.scrollTop = y + ROW - vh;
    if (k) { const x = 64 + ws.slice(0, k).reduce((a, b) => a + b, 0), l = 64 + ws[0]; if (x < g.scrollLeft + l) g.scrollLeft = x - l; else if (x + ws[k] > g.scrollLeft + g.clientWidth) g.scrollLeft = x + ws[k] - g.clientWidth; }
    body();
  }
  function edit(first) {
    const g = $(".grid"), p = at(); if (!g || !p || p.i < 0 || p.k < 0) return;
    const { t, fs, ws } = g._d, f = fs[p.k], r = items[p.i].r;
    if (f.type === "check") return setCells(r, { [f.id]: r.c[f.id] ? null : true });
    if (["single", "multi", "link"].includes(f.type)) { const c = g.querySelector(".c.sel"); return c && chooser(c, t, r.id, f); }
    if (f.type === "rating") { if (/^[0-5]$/.test(first || "")) setCells(r, { [f.id]: +first || null }); else { open = r.id; draw(); } return; }
    if (K.COMPUTED.has(f.type)) return toast(f.name + " is worked out for you, so it can’t be typed in.");
    const e = document.createElement(f.type === "long" ? "textarea" : "input");
    e.id = "ed"; e.setAttribute("aria-label", f.name); if (f.type === "date") e.type = "date"; if (isNum(f)) e.inputMode = "decimal";
    e.value = first !== undefined && f.type !== "date" ? first : r.c[f.id] == null ? "" : r.c[f.id];
    e.style.cssText = "top:" + (p.i * ROW - 1) + "px;left:" + (p.k ? 64 + ws.slice(0, p.k).reduce((a, b) => a + b, 0) : 64 + g.scrollLeft) + "px;width:" + Math.max(ws[p.k], 160) + "px;" + (f.type === "long" ? "height:120px" : "");
    $(".canvas").append(e); e.focus(); if (first === undefined && e.select && f.type !== "date") e.select();
    let done = false;
    const end = (save, di, dk) => {
      if (done) return; 
      const now = recs.get(t.id).get(r.id);
      if (save && now) { const v = K.fromText(f, e.value); if (v == null && e.value.trim()) { toast("“" + e.value + "” isn’t a " + K.TYPES[f.type].toLowerCase() + "."); if (di || dk) return; } else { done = true; if (!K.same(v, now.c[f.id] == null ? null : now.c[f.id])) setCells(now, { [f.id]: v }, t); } }
      done = true; e.remove(); g.focus({ preventScroll: true });
      if (di || dk) select(p.i + (di || 0), p.k + (dk || 0), di || 1);
    };
    e.onblur = () => end(true);
    e.onkeydown = k => {
      k.stopPropagation();
      if (k.key === "Escape") end(false);
      else if (k.key === "Enter" && !(f.type === "long" && k.shiftKey)) { k.preventDefault(); end(true, 1); }
      else if (k.key === "Tab") { k.preventDefault(); end(true, 0, k.shiftKey ? -1 : 1); }
    };
  }
  function gridKey(e) {
    const p = at(), k = e.key, mod = e.metaKey || e.ctrlKey;
    if (!p || p.i < 0) { if (k.startsWith("Arrow")) { e.preventDefault(); select(0, 0); } return; }
    const move = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1], Tab: [0, e.shiftKey ? -1 : 1], PageDown: [12, 0], PageUp: [-12, 0] }[k];
    if (move) {
      if (k === "Tab" && (e.shiftKey ? p.k === 0 : p.k === $(".grid")._d.fs.length - 1)) return; // let Tab leave the grid
      e.preventDefault(); return select(Math.max(0, Math.min(p.i + move[0], items.length - 1)), p.k + move[1], move[0] < 0 ? -1 : 1);
    }
    if (mod) return;
    if (k === "Enter" || k === "F2") { e.preventDefault(); edit(); }
    else if (k === " ") { e.preventDefault(); const f = K.field(T(), sel.f); if (f.type === "check") edit(); else { open = sel.r; draw(); } }
    else if (k === "Delete" || k === "Backspace") { e.preventDefault(); const f = K.field(T(), sel.f); if (!K.COMPUTED.has(f.type)) setCells(R(sel.r), { [f.id]: null }); }
    else if (k.length === 1) { e.preventDefault(); edit(k); }
  }
  function paste(textIn) {
    const p = at(), g = $(".grid"); if (!p || p.i < 0) return;
    const rows = K.parseCSV(textIn.replace(/\r?\n$/, ""), "\t"), t = T(), b = K.clone(B()), nt = b.tables.find(x => x.id === t.id), fs = g._d.fs, out = []; let bad = 0, extra = 0;
    const targets = items.slice(p.i).filter(x => x.r).map(x => x.r);
    if (rows.length > targets.length && !room(t, rows.length - targets.length)) return;
    rows.forEach((row, i) => {
      const r = targets[i] || newRec(t, {}, extra++), c = {};
      row.forEach((s, j) => { const f = fs[p.k + j] && K.field(nt, fs[p.k + j].id); if (!f || K.COMPUTED.has(f.type)) return; if (f.type === "link") { if (s) bad++; return; } const v = K.fromText(f, s); if (v == null && s.trim() && f.type !== "check") bad++; else c[f.id] = v; });
      out.push({ path: rpath(t.id, r.id), after: withCells(r, c) });
    });
    commit([saveBase(b), ...out]);
    toast(bad ? "Pasted. " + bad + " cell(s) didn’t fit their field and were left alone." : "Pasted.", true);
  }

  /* ---------- fields ---------- */
  function fieldBox(id, after) {
    const t = T(), old = id && K.field(t, id), first = old && t.fields[0].id === id, f = old ? K.clone(old) : { type: "text", name: "" };
    const fixed = old && ["link", "backlink"].includes(old.type), links = t.fields.filter(x => x.type === "link" || x.type === "backlink");
    if (f.formula) f.formula = K.toNames(t, f.formula);
    const pickOpts = (list, v) => list.map(([a, b]) => '<option value="' + esc(a) + '"' + (a === v ? " selected" : "") + ">" + esc(b) + "</option>").join("");
    const types = Object.entries(K.TYPES).filter(([k]) => fixed ? k === old.type : !(first && ["link", "check", "rating", "single", "multi", "rollup", "created", "modified"].includes(k)) && !(old && k === "link") && !(k === "rollup" && !links.length));
    const extra = () => {
      if (f.type === "single" || f.type === "multi") return "<b>Options</b>" + (f.options = f.options || []).map((o, i) => '<div class="opt"><button type="button" class="sw" data-sw="' + i + '" style="background:' + K.HUES[o.color % K.HUES.length] + '" aria-label="Change color of ' + esc(o.name || "option") + '"></button><input data-on="' + i + '" aria-label="Option name" value="' + esc(o.name) + '"><button type="button" class="x" data-ox="' + i + '" aria-label="Remove option">' + X + "</button></div>").join("") + '<button type="button" class="line" data-oa>Add option</button>';
      if (f.type === "currency") return '<label class="f"><b>Symbol</b><input id="fsym" maxlength="4" value="' + esc(f.symbol || "$") + '"></label>';
      if (f.type === "link") return '<label class="f"><b>Link to records in</b><select id="flink"' + (old ? " disabled" : "") + ">" + pickOpts(B().tables.map(x => [x.id, x.name]), f.table) + "</select></label>" + (old ? "" : '<p class="dim">The other table gets a matching field that shows these links from its side.</p>');
      if (f.type === "formula") return '<label class="f"><b>Formula</b><textarea id="fform" spellcheck="false" placeholder="{Price} * {Quantity}">' + esc(f.formula) + '</textarea></label><p id="ferr" class="err" role="status"></p><p class="dim">Fields: ' + esc(t.fields.filter(x => x.id !== id).map(x => "{" + x.name + "}").join(" ")) + "</p><p class=\"dim\">Functions: " + Object.keys(K.FN).join(", ") + '</p><label class="f"><b>Show numbers as</b><select id="ffmt">' + pickOpts([["", "Plain"], ["currency", "Dollars"], ["percent", "Percent"]], f.format || "") + "</select></label>";
      if (f.type === "rollup") {
        f.via = f.via || links[0].id; f.fn = f.fn || "sum"; const ot = ctx.tables.get(K.field(t, f.via).table), tf = ot.fields; if (!tf.some(x => x.id === f.target)) f.target = (tf.find(x => K.NUMERIC.has(x.type)) || tf[0]).id;
        return '<label class="f"><b>Linked field</b><select id="fvia">' + pickOpts(links.map(x => [x.id, x.name]), f.via) + '</select></label><label class="f"><b>Work out</b><select id="ffn">' + pickOpts([["sum", "Sum"], ["avg", "Average"], ["min", "Lowest"], ["max", "Highest"], ["count", "Count of links"], ["list", "List of values"]], f.fn) + "</select></label>" + (f.fn === "count" ? "" : '<label class="f"><b>From ' + esc(ot.name) + '</b><select id="ftar">' + pickOpts(tf.map(x => [x.id, x.name]), f.target) + "</select></label>");
      }
      return "";
    };
    dialog("<form><h2>" + (old ? "Edit field" : "Add a field") + '</h2><label class="f"><b>Name</b><input id="fname" required maxlength="80" value="' + esc(f.name) + '"></label>' + (old && old.type === "backlink" ? "" : '<label class="f"><b>Type</b><select id="ftype"' + (fixed ? " disabled" : "") + ">" + pickOpts(types, f.type) + "</select></label>") + '<div id="fx"></div><div class="acts"><button class="solid">' + (old ? "Save field" : "Add field") + '</button><button type="button" class="line" data-n>Cancel</button></div></form>', d => {
      const fx = d.querySelector("#fx"), show = () => { fx.innerHTML = extra(); }; show(); d.querySelector("#fname").focus();
      const readIn = e => {
        const i = e.target;
        if (i.id === "fname") f.name = i.value; else if (i.id === "fsym") f.symbol = i.value; else if (i.id === "flink") f.table = i.value; else if (i.id === "ffmt") f.format = i.value;
        else if (i.id === "fform") { f.formula = i.value; $("#ferr").textContent = ""; } else if (i.dataset.on) f.options[+i.dataset.on].name = i.value;
      };
      d.oninput = readIn;
      d.onchange = e => { readIn(e); const i = e.target; if (i.id === "ftype") { f.type = i.value; if (f.type === "link" && !f.table) f.table = B().tables[0].id; show(); } if (i.id === "fvia") { f.via = i.value; show(); } if (i.id === "ffn") { f.fn = i.value; show(); } if (i.id === "ftar") f.target = i.value; };
      d.onclick = e => {
        const b = e.target.closest("button"); if (!b) return;
        if ("n" in b.dataset) shut();
        else if (b.dataset.sw) { const o = f.options[+b.dataset.sw]; o.color = (o.color + 1) % K.HUES.length; b.style.background = K.HUES[o.color]; }
        else if (b.dataset.ox) { f.options.splice(+b.dataset.ox, 1); show(); }
        else if ("oa" in b.dataset) { f.options.push({ id: K.uid("o"), name: "", color: f.options.length % K.HUES.length }); show(); fx.querySelectorAll("[data-on]")[f.options.length - 1].focus(); }
      };
      d.onsubmit = e => {
        e.preventDefault();
        const nm = $("#fname"); f.name = nm.value.trim().replace(/[{}]/g, "");
        nm.setCustomValidity(!f.name ? "Give the field a name" : t.fields.some(x => x.id !== id && x.name.toLowerCase() === f.name.toLowerCase()) ? "This table already has a field with that name" : "");
        if (!nm.reportValidity()) { nm.addEventListener("input", () => nm.setCustomValidity(""), { once: true }); return; }
        if (f.type === "formula") { const er = K.checkFormula(t, f.formula || ""); if (er) { $("#ferr").textContent = er; return; } f.formula = K.toIds(t, f.formula); }
        if (f.options) f.options = f.options.filter(o => o.name.trim()).map(o => ({ ...o, name: o.name.trim() }));
        shut(); saveField(t, old, f, after);
      };
    });
  }
  function saveField(t, old, f, after) {
    let lost = 0;
    editTable((nt, b) => {
      if (!old) {
        f.id = K.uid("f");
        const i = after ? nt.fields.findIndex(x => x.id === after) + 1 : nt.fields.length; nt.fields.splice(i, 0, f);
        if (f.type === "link") { const ot = b.tables.find(x => x.id === f.table); let n = ot.id === nt.id ? f.name + " (from)" : nt.name, k = n, j = 2; while (ot.fields.some(x => x.name.toLowerCase() === k.toLowerCase())) k = n + " " + j++; ot.fields.push({ id: K.uid("f"), name: k, type: "backlink", table: nt.id, field: f.id }); }
        return;
      }
      nt.fields[nt.fields.findIndex(x => x.id === f.id)] = f;
      if (old.type === f.type || K.COMPUTED.has(f.type)) return;
      const out = []; // the type changed, so convert what is there
      for (const r of (recs.get(t.id) || new Map()).values()) {
        const plain = ["text", "long", "url", "email", "phone"].includes(old.type), s = plain ? r.c[old.id] || "" : old.type === "date" ? r.c[old.id] || "" : K.text(ctx, t, r, old);
        const v = K.fromText(f, s); if (s && v == null && f.type !== "check") lost++;
        out.push({ path: rpath(t.id, r.id), after: withCells(r, { [f.id]: v }) });
      }
      return out;
    });
    if (lost) toast(lost + " value(s) didn’t fit the new type and were cleared.", true);
  }
  function fieldMenu(anchor, id) {
    const t = T(), f = K.field(t, id), i = t.fields.indexOf(f), d = 'data-f="' + id + '"';
    pop(anchor, item("editfield", "Edit field", d) + item("insfield", "Add a field after this", d) + "<hr>" + item("sortup", "Sort A to Z, low to high", d) + item("sortdown", "Sort Z to A, high to low", d) + item("filterby", "Filter by this field", d) + (V().type === "grid" ? item("groupby", "Group by this field", d) : "") +
      (i ? "<hr>" + (i > 1 ? item("fleft", "Move left", d) : "") + (i < t.fields.length - 1 ? item("fright", "Move right", d) : "") + item("hidef", "Hide in this view", d) + '<button class="item danger" data-act="delfield" ' + d + "><span>Delete field</span></button>" : '<hr><p class="dim">The first field names each record, so it can’t be moved or deleted.</p>'));
  }

  /* ---------- view settings ---------- */
  function filterBox(anchor) {
    const t = T(), fs = t.fields;
    const val = (c, i) => {
      const f = K.field(t, c.f), a = ' data-fv="' + i + '" id="fv' + i + '" aria-label="Value"';
      if (K.NOARG.has(c.op)) return "<span></span>";
      if (c.op === "is" || c.op === "isnot") return "<select" + a + '><option value="">Choose</option>' + (f.options || []).map(o => '<option value="' + esc(o.id) + '"' + (o.id === c.v ? " selected" : "") + ">" + esc(o.name) + "</option>").join("") + "</select>";
      return '<input type="' + (["=", "before", "after"].includes(c.op) && ["date", "created", "modified"].includes(f.type) ? "date" : ["past", "next"].includes(c.op) ? "number" : "text") + '"' + a + ' value="' + esc(c.v) + '">';
    };
    const html = () => { const v = V(), cs = v.filters || []; return (cs.length > 1 ? '<select id="fany" aria-label="How filters combine" style="margin-bottom:8px"><option value="">Match every filter</option><option value="1"' + (v.any ? " selected" : "") + ">Match any filter</option></select>" : "") + cs.map((c, i) => '<div class="cond"><select data-ff="' + i + '" aria-label="Field">' + fs.map(f => '<option value="' + f.id + '"' + (f.id === c.f ? " selected" : "") + ">" + esc(f.name) + "</option>").join("") + '</select><select data-fo="' + i + '" aria-label="Test">' + K.opsFor(K.field(t, c.f)).map(o => '<option value="' + esc(o) + '"' + (o === c.op ? " selected" : "") + ">" + K.OPS[o] + "</option>").join("") + "</select>" + val(c, i) + '<button class="x" data-fx="' + i + '" aria-label="Remove filter">' + X + "</button></div>").join("") + '<button class="line" data-fa>Add a filter</button>'; };
    let timer;
    pop(anchor, html(), p => {
      const redo = fn => { clearTimeout(timer); editView(v => { v.filters = v.filters || []; fn(v.filters, v); }); p.innerHTML = html(); };
      p.onclick = e => { const b = e.target.closest("button"); if (!b) return; if ("fa" in b.dataset) redo(c => c.push({ f: fs[0].id, op: K.opsFor(fs[0])[0], v: "" })); else if (b.dataset.fx) redo(c => c.splice(+b.dataset.fx, 1)); };
      p.onchange = e => { const s = e.target, d = s.dataset; if (d.ff) redo(c => { c[+d.ff] = { f: s.value, op: K.opsFor(K.field(t, s.value))[0], v: "" }; }); else if (d.fo) redo(c => { const x = c[+d.fo]; x.op = s.value; }); else if (s.id === "fany") redo((c, v) => { v.any = !!s.value; }); else if (d.fv && s.tagName === "SELECT") redo(c => { c[+d.fv].v = s.value; }); };
      p.oninput = e => { const s = e.target; if (s.dataset.fv && s.tagName === "INPUT") { clearTimeout(timer); timer = setTimeout(() => editView(v => { if (v.filters[+s.dataset.fv]) v.filters[+s.dataset.fv].v = s.value; }), 350); } };
    });
    if (!$("#pop select") && !(V().filters || []).length) $("[data-fa]").click();
  }
  function sortBox(anchor) {
    const t = T(), html = () => (V().sorts || []).map((s, i) => '<div class="cond two"><select data-sf="' + i + '" aria-label="Field">' + t.fields.map(f => '<option value="' + f.id + '"' + (f.id === s.f ? " selected" : "") + ">" + esc(f.name) + "</option>").join("") + '</select><select data-sd="' + i + '" aria-label="Direction"><option value="">A to Z, low to high</option><option value="1"' + (s.desc ? " selected" : "") + '>Z to A, high to low</option></select><button class="x" data-sx="' + i + '" aria-label="Remove sort">' + X + "</button></div>").join("") + '<button class="line" data-sa>Add a sort</button>';
    pop(anchor, html(), p => {
      const redo = fn => { editView(v => { v.sorts = v.sorts || []; fn(v.sorts); }); p.innerHTML = html(); };
      p.onclick = e => { const b = e.target.closest("button"); if (!b) return; if ("sa" in b.dataset) redo(s => s.push({ f: (t.fields.find(f => !s.some(x => x.f === f.id)) || t.fields[0]).id })); else if (b.dataset.sx) redo(s => s.splice(+b.dataset.sx, 1)); };
      p.onchange = e => { const d = e.target.dataset; if (d.sf) redo(s => { s[+d.sf].f = e.target.value; }); if (d.sd) redo(s => { s[+d.sd].desc = !!e.target.value; }); };
    });
  }
  function hideBox(anchor) {
    const t = T(), html = () => t.fields.slice(1).map(f => '<label class="item"><input type="checkbox" data-h="' + f.id + '"' + ((V().hidden || []).includes(f.id) ? "" : " checked") + "><span>" + esc(f.name) + "</span></label>").join("") + "<hr>" + item("addfield", "Add a field");
    pop(anchor, html(), p => { p.onchange = e => { const id = e.target.dataset.h; if (id) editView(v => { v.hidden = (v.hidden || []).filter(x => x !== id); if (!e.target.checked) v.hidden.push(id); }); }; });
  }
  function viewMenu(anchor) {
    const t = T(), v = V();
    pop(anchor, t.views.map(x => '<button class="item' + (x.id === v.id ? " at" : "") + '" data-act="view" data-id="' + x.id + '"><span>' + esc(x.name) + '</span><span class="gap"></span><span class="dim">' + VIEWS[x.type] + "</span></button>").join("") + "<hr>" + Object.entries(VIEWS).map(([k, n]) => item("newview", "New " + n.toLowerCase() + " view", 'data-v="' + k + '"')).join("") + "<hr>" + item("renview", "Rename this view") + item("dupview", "Duplicate this view") + (t.views.length > 1 ? item("delview", "Delete this view") : ""));
  }
  async function newView(type) {
    const n = await askName("New " + VIEWS[type].toLowerCase() + " view", VIEWS[type], "Create view"); if (!n) return;
    const v = { id: K.uid("v"), name: n, type }; let made = "";
    editTable(t => {
      const need = { board: "single", calendar: "date" }[type];
      if (need) {
        let f = t.fields.find(f => f.type === need);
        if (!f) { let k = made = need === "single" ? "Status" : "Date", j = 2; while (t.fields.some(x => x.name.toLowerCase() === k.toLowerCase())) k = made + " " + j++; made = k; f = { id: K.uid("f"), name: k, type: need }; if (need === "single") f.options = ["To do", "Doing", "Done"].map((name, i) => ({ id: K.uid("o"), name, color: [8, 1, 3][i] })); t.fields.push(f); }
        v.by = f.id;
      }
      t.views.push(v);
    });
    go(base, T().id, v.id); if (made) toast("Added a " + made + " field for this view.");
  }

  /* ---------- bases and tables ---------- */
  const mk = (name, type, o) => ({ id: K.uid("f"), name, type, ...o }), opts = (...n) => ({ options: n.map((name, i) => ({ id: K.uid("o"), name, color: i })) });
  const inDays = n => { const d = new Date(); d.setDate(d.getDate() + n); return K.ymd(d); };
  const KITS = {
    projects: { name: "Projects and tasks", say: "Plan projects, link tasks to them and see how much is done.", make() {
      const p = { id: K.uid("t"), name: "Projects" }, t = { id: K.uid("t"), name: "Tasks" };
      const st = mk("Status", "single", opts("To do", "Doing", "Done")), link = mk("Project", "link", { table: p.id }), hrs = mk("Hours", "number"), due = mk("Due", "date"), tn = mk("Task", "text"), who = mk("Owner", "text"), dn = mk("Done", "check"), pn = mk("Project", "text"), bud = mk("Budget", "currency"), back = mk("Tasks", "backlink", { table: t.id, field: link.id });
      t.fields = [tn, st, link, due, hrs, who, dn]; p.fields = [pn, bud, back, mk("Hours planned", "rollup", { via: back.id, target: hrs.id, fn: "sum" }), mk("Tasks done", "rollup", { via: back.id, target: dn.id, fn: "sum" }), mk("Notes", "long")];
      p.views = [{ id: K.uid("v"), name: "All projects", type: "grid" }]; t.views = [{ id: K.uid("v"), name: "All tasks", type: "grid" }, { id: K.uid("v"), name: "By status", type: "board", by: st.id }, { id: K.uid("v"), name: "Due dates", type: "calendar", by: due.id }];
      const ps = [["Website refresh", 4000], ["Spring open house", 1500]].map(([a, b]) => ({ [pn.id]: a, [bud.id]: b }));
      return { tables: [t, p], rows: [[p, ps], [t, ids => [["Write the home page", 2, 0, -3, 5, "Sam", 1], ["Choose photos", 1, 0, 2, 3, "Lee"], ["Test on a phone", 0, 0, 6, 2, "Sam"], ["Book the food truck", 1, 1, 4, 1, "Lee"], ["Send invitations", 0, 1, 9, 2, "Sam"]].map(([n, s, pr, d, h, w, k]) => ({ [tn.id]: n, [st.id]: st.options[s].id, [link.id]: [ids[p.id][pr]], [due.id]: inDays(d), [hrs.id]: h, [who.id]: w, ...(k ? { [dn.id]: true } : {}) }))]] };
    } },
    members: { name: "Members and bookings", say: "Keep member details, take court bookings and total what each person spends.", make() {
      const m = { id: K.uid("t"), name: "Members" }, b = { id: K.uid("t"), name: "Bookings" };
      const mn = mk("Name", "text"), plan = mk("Plan", "single", opts("Monthly", "Yearly", "Drop-in")), ph = mk("Phone", "phone"), join = mk("Joined", "date"), bn = mk("Booking", "text"), who = mk("Member", "link", { table: m.id }), day = mk("Date", "date"), court = mk("Court", "single", opts("Court 1", "Court 2", "Court 3")), hrs = mk("Hours", "number"), rate = mk("Rate", "currency"), paid = mk("Paid", "check");
      const tot = mk("Total", "formula", { formula: "{" + hrs.id + "} * {" + rate.id + "}", format: "currency" }), back = mk("Bookings", "backlink", { table: b.id, field: who.id });
      b.fields = [bn, who, day, court, hrs, rate, tot, paid]; m.fields = [mn, plan, ph, join, back, mk("Hours booked", "rollup", { via: back.id, target: hrs.id, fn: "sum" }), mk("Last booking", "rollup", { via: back.id, target: day.id, fn: "max" })];
      m.views = [{ id: K.uid("v"), name: "All members", type: "grid" }, { id: K.uid("v"), name: "By plan", type: "board", by: plan.id }]; b.views = [{ id: K.uid("v"), name: "All bookings", type: "grid" }, { id: K.uid("v"), name: "Calendar", type: "calendar", by: day.id }, { id: K.uid("v"), name: "Unpaid", type: "grid", filters: [{ f: paid.id, op: "unchecked" }] }];
      return { tables: [b, m], rows: [[m, [["Alex Reed", 0, "555-0101", -200], ["Jordan Bell", 1, "555-0102", -90], ["Casey Lin", 2, "555-0103", -12]].map(([a, p, t, d]) => ({ [mn.id]: a, [plan.id]: plan.options[p].id, [ph.id]: t, [join.id]: inDays(d) }))], [b, ids => [["Evening doubles", 0, 1, 0, 2, 20, 1], ["Practice", 1, 1, 1, 1, 20], ["Lesson", 2, 3, 0, 1, 45], ["Weekend match", 0, 5, 2, 2, 25]].map(([n, w, d, c, h, r, p]) => ({ [bn.id]: n, [who.id]: [ids[m.id][w]], [day.id]: inDays(d), [court.id]: court.options[c].id, [hrs.id]: h, [rate.id]: r, ...(p ? { [paid.id]: true } : {}) }))]] };
    } },
    blank: { name: "Blank base", say: "One empty table to shape however you like.", make: () => ({ tables: [blankTable("Table 1")], rows: [] }) }
  };
  const blankTable = name => ({ id: K.uid("t"), name, fields: [mk("Name", "text"), mk("Notes", "long"), mk("Status", "single", opts("To do", "Doing", "Done"))], views: [{ id: K.uid("v"), name: "All records", type: "grid" }] });
  const nextO = () => Math.max(0, ...[...bases.values()].map(b => b.o || 0)) + 1;
  const freeName = n => { let k = n, i = 2; while ([...bases.values()].some(b => b.name === k)) k = n + " " + i++; return k; };
  function startPage() {
    return '<div class="start"><h1>Start your first base</h1><p>A base holds linked tables: projects and their tasks, members and their bookings. Pick one to begin. The first two come with a few sample records you can delete.</p><div class="kits">' + Object.entries(KITS).map(([k, x]) => '<button class="kit" data-act="kit" data-v="' + k + '"><b>' + x.name + "</b><span>" + x.say + "</span><i>" + "<u></u>".repeat(9) + "</i></button>").join("") + '</div><div class="acts"><button class="line" data-act="csvbase">Start from a CSV file</button><button class="line" data-act="backup">Restore a backup</button></div></div>';
  }
  async function makeKit(k) {
    const kit = KITS[k], name = await askName("Name your base", freeName(k === "blank" ? "My base" : kit.name), "Create base"); if (!name) return;
    const { tables, rows } = kit.make(), b = { id: K.uid("b"), name, o: nextO(), tables }, ids = {}, out = [];
    for (const [t, r] of rows) ids[t.id] = (typeof r === "function" ? r(ids) : r).map((c, i) => { const id = K.uid("r"), now = Date.now(); out.push({ path: "bases/" + b.id + "/" + t.id + "/" + id, after: { id, t: t.id, o: i + 1, c, ct: now, mt: now } }); return id; });
    base = b.id; recs.clear(); loaded.clear(); past.length = future.length = 0; for (const off of subs.values()) off(); subs.clear();
    for (const c of [...out, saveBase(b)]) { local(c.path, c.after); queue.set(c.path, c.after); }
    pump(); const id = b.id; base = id; table = tables[0].id; view = null; sel = open = null; mem("base", id); sync(); draw(true);
  }
  function baseMenu(anchor) {
    pop(anchor, sorted().map(b => '<button class="item' + (b.id === base ? " at" : "") + '" data-act="base" data-id="' + b.id + '"><span>' + esc(b.name) + "</span></button>").join("") + (bases.size ? "<hr>" : "") + Object.entries(KITS).map(([k, x]) => item("kit", "New: " + x.name.toLowerCase(), 'data-v="' + k + '"')).join("") + item("csvbase", "New base from a CSV file") + (B() ? "<hr>" + item("renbase", "Rename this base") + '<button class="item danger" data-act="delbase"><span>Delete this base</span></button>' : ""));
  }
  function tableMenu(anchor) { pop(anchor, item("rentable", "Rename table") + item("csvout", "Download as CSV") + item("csvtable", "Add a table from a CSV file") + (B().tables.length > 1 ? '<hr><button class="item danger" data-act="deltable"><span>Delete table</span></button>' : "")); }

  async function readAll(bid) {
    const b = bases.get(bid), out = [];
    for (const t of b.tables) {
      if (!db) { if (bid === base) out.push(...(recs.get(t.id) || new Map()).values()); continue; }
      const s = await db.collection("bases/" + bid + "/" + t.id).get();
      // A partial answer must never become a backup.
      if (s.metadata.fromCache) throw Error("Some of “" + b.name + "” hasn’t finished loading. Check your connection and try again.");
      out.push(...s.docs.map(d => d.data()));
    }
    return { base: b, recs: out.sort((x, y) => x.id < y.id ? -1 : 1) };
  }
  async function delBase() {
    const b = B(); if (!await ask("Delete “" + b.name + "”?", "This deletes its " + b.tables.length + " table(s) and every record. Undo can’t bring it back, only a backup can.", "Delete base")) return;
    let all; try { all = await readAll(b.id); } catch (e) { return toast(e.message || "The base couldn’t be read, so nothing was deleted."); }
    go(null); bases.delete(b.id);
    queue.set("bases/" + b.id, null); for (const r of all.recs) queue.set("bases/" + b.id + "/" + r.t + "/" + r.id, null);
    pump(); const n = sorted()[0]; go(n ? n.id : null, null); toast("Deleted " + b.name + ".");
  }

  const chooseFile = accept => new Promise(res => { const i = $("#file"); i.accept = accept; i.value = ""; i.onchange = () => res(i.files[0]); i.click(); });
  async function importCSV(newBase) {
    const file = await chooseFile(".csv,.tsv,text/csv"); if (!file) return;
    try {
      const src = await file.text(), rows = K.parseCSV(src, /\.tsv$/i.test(file.name) ? "\t" : ",");
      if (rows.length < 2) return toast("That file has no rows under its heading row.");
      if (rows.length - 1 > MAX) return toast("That file has " + (rows.length - 1).toLocaleString() + " rows. A table holds up to " + MAX.toLocaleString() + ", so split the file first.");
      const name = file.name.replace(/\.\w+$/, "").slice(0, 80), { table: t, recs: rs } = K.tableFromCSV(name, rows, Date.now());
      const b = newBase ? { id: K.uid("b"), name: freeName(name), o: nextO(), tables: [t] } : K.clone(B()); if (!newBase) b.tables.push(t);
      await bulk(rs.map(r => ({ path: "bases/" + b.id + "/" + t.id + "/" + r.id, after: r })), saveBase(b), "Adding records");
      if (!db) { recs.clear(); recs.set(t.id, new Map(rs.map(r => [r.id, r]))); base = b.id; }
      shut(); go(b.id, t.id); toast("Added " + rs.length + " record(s). Check the field types in the headings.");
    } catch (e) { shut(); toast("The import stopped, so the table wasn’t added. " + (e.message || "Try again.")); }
  }
  async function saveFile(filename, data) {
    const d = window.claude && await window.claude.use("downloads");
    if (!d) return toast("Downloads aren’t available in this view.");
    try { await d.save({ filename, data }); } catch (e) { if (e.code !== "declined") toast("The file couldn’t be saved. " + (e.message || "")); }
  }

  /* ---------- backups ---------- */
  const ago = ms => { const m = Math.round((Date.now() - ms) / 6e4); return m < 1 ? "just now" : m < 60 ? m + " min ago" : m < 1440 ? Math.round(m / 60) + " hr ago" : Math.round(m / 1440) + (m < 2160 ? " day ago" : " days ago"); };
  function paintBackup() { $("#bk").textContent = busy ? "Backing up" : backupError ? "Backup failed" : backup && backup.lastAt ? "Backed up " + ago(backup.lastAt) : "Back up"; if ($("#bkstate")) $("#bkstate").innerHTML = bkState(); }
  const bkState = () => busy ? '<p class="big">' + esc(busy) + "</p>" : (backupError ? '<p class="err" role="alert">' + esc(backupError) + "</p>" : "") + '<p class="big">' + (backup && backup.lastAt ? "Last backup " + ago(backup.lastAt) : "No backup yet") + "</p>" + (backup && backup.lastAt ? '<p class="dim">' + esc(K.fmtTime(backup.lastAt)) + (backup.checked ? ". Read back from Drive and matched." : ". Uploaded, but it couldn’t be read back to check.") + "</p>" : "");
  async function collect() {
    if (waiting()) throw Error(failed.size ? "Some changes aren’t saved yet. Fix that first." : "Your last changes are still saving. Try again in a moment.");
    const out = []; for (const b of sorted()) out.push(await readAll(b.id));
    if (!out.length) throw Error("There’s nothing to back up yet."); return out;
  }
  async function runBackup(auto) {
    if (busy || !db) { if (!db) toast("Backups need saved data. Open Tablekeep in Claude while signed in."); return; }
    busy = "Collecting your bases"; backupError = ""; paintBackup();
    const tell = m => { busy = m; paintBackup(); };
    try {
      if (auto) { const l = await db.doc("settings/backup-lock").acquire({ holder: me, ttlMs: 300000 }); if (!l.acquired) return; }
      const all = await collect(), key = K.contentKey(all), now = Date.now();
      if (auto && backup.lastKey === key) { await db.doc("settings/backup").update({ seenAt: now }); return; }
      tell("Finding the Drive folder");
      const parent = await TKDrive.folder(true, backup && now - (backup.folderAt || 0) < 6e5 ? backup.folderId : null);
      if (!backup || backup.folderId !== parent) await saveBackup({ folderId: parent, folderAt: now });
      const ok = await TKDrive.save(parent, JSON.stringify(K.makeBackup(all, now)), tell);
      await saveBackup({ lastAt: now, seenAt: now, lastKey: key, checked: ok });
      if (!auto) listBox();
    } catch (e) { backupError = e.message || "The backup didn’t finish."; retryAt = Date.now() + 36e5; }
    finally { busy = ""; paintBackup(); }
  }
  async function saveBackup(p) { backup = { auto: "day", ...backup, ...p }; if (db) await put("settings/backup", backup); }
  const me = K.uid("w");
  function autoBackup() {
    paintBackup();
    if (!db || !backup || !backup.lastAt || backup.auto === "off" || busy || waiting() || document.hidden || Date.now() < retryAt) return;
    if (Date.now() - Math.max(backup.lastAt, backup.seenAt || 0) > (backup.auto === "hour" ? 36e5 : 864e5)) runBackup(true);
  }
  function backupBox() {
    dialog('<h2>Backups in Google Drive</h2><div id="bkstate">' + bkState() + '</div><div class="acts" style="margin-top:0"><button class="solid" data-b="now">Back up now</button><button class="line" data-b="list">Show backups in Drive</button></div><div id="bklist"></div><h3>Automatic backups</h3><label class="f"><select id="bkauto" aria-label="Automatic backups"><option value="day">Every day</option><option value="hour">Every hour</option><option value="off">Off</option></select></label><p class="dim">Automatic backups start after your first one. They run while Tablekeep is open, and only when something changed. Each backup is a new file, and old files are never deleted.</p><h3>Without Google Drive</h3><div class="acts" style="margin-top:0"><button class="line" data-b="file">Download a backup file</button><button class="line" data-b="from">Restore from a file</button></div><div class="acts"><button class="line" data-n>Close</button></div>', d => {
      $("#bkauto").value = backup && backup.auto || "day";
      d.onchange = e => { if (e.target.id === "bkauto") saveBackup({ auto: e.target.value }).catch(() => toast("That setting couldn’t be saved.")); };
      d.onclick = async e => {
        const b = e.target.closest("button"); if (!b) return;
        if ("n" in b.dataset) return shut();
        const k = b.dataset.b;
        if (k === "now") runBackup(); if (k === "list") listBox();
        if (k === "file") try { saveFile(K.backupName(new Date(), K.uid("").slice(0, 4), 1, 1), JSON.stringify(K.makeBackup(await collect(), Date.now()))); } catch (x) { toast(x.message); }
        if (k === "from") { const f = await chooseFile(".json,application/json"); if (f) restore(() => f.text()); }
        if (b.dataset.ids) restore(() => TKDrive.read(b.dataset.ids.split(","), busyBox));
      };
    });
  }
  async function listBox() {
    const el = $("#bklist"); if (!el) return; el.innerHTML = '<p class="dim" style="margin-top:12px">Looking in Google Drive</p>';
    try {
      const id = await TKDrive.folder(false, backup && backup.folderId), l = id ? await TKDrive.list(id) : [];
      el.innerHTML = (l.length ? "<h3>Saved backups</h3>" + l.slice(0, 30).map(b => '<div class="bk"><span>' + esc(new Date(b.when).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })) + (b.complete ? "" : ' <span class="err">incomplete</span>') + "</span>" + (b.complete ? '<button class="line" data-ids="' + esc(b.ids.join(",")) + '">Restore</button>' : "") + "</div>").join("") : '<p class="dim" style="margin-top:12px">No backups found. A new one can take a minute to show up here.</p>') + (id ? '<p><a href="' + esc(TKDrive.url(id)) + '" target="_blank" rel="noopener">Open the folder in Google Drive</a></p>' : "");
    } catch (e) { el.innerHTML = '<p class="err" style="margin-top:12px">' + esc(e.message) + "</p>"; }
  }
  async function restore(get) {
    try {
      busyBox("Reading the backup");
      const d = K.readBackup(await get());
      dialog("<h2>Restore from " + esc(new Date(d.savedAt).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" })) + '</h2><p>Each base comes back as a separate copy, so nothing you have now is replaced.</p>' + d.bases.map((b, i) => '<label class="bk"><input type="checkbox" data-i="' + i + '" checked><span>' + esc(b.base.name) + ' <span class="dim">' + b.base.tables.length + " table(s), " + b.recs.length.toLocaleString() + " record(s)</span></span></label>").join("") + '<div class="acts"><button class="solid" data-go>Restore selected</button><button class="line" data-n>Cancel</button></div>', el => {
        el.onclick = async e => {
          if (e.target.closest("[data-n]")) return shut(); if (!e.target.closest("[data-go]")) return;
          const want = [...el.querySelectorAll("[data-i]:checked")].map(x => d.bases[+x.dataset.i]); if (!want.length) return;
          let last;
          try {
            for (const w of want) { const c = K.restoreCopy(w, freeName(w.base.name + " (restored)")); c.base.o = nextO(); if (!db) { recs.clear(); base = c.base.id; } await bulk(c.recs.map(r => ({ path: "bases/" + c.base.id + "/" + r.t + "/" + r.id, after: r })), saveBase(c.base), "Restoring " + c.base.name); last = c.base.id; }
            shut(); go(last, null); toast("Restored " + want.length + " base(s).");
          } catch (x) { shut(); toast("The restore stopped before it finished. " + (x.message || "") + " Your other bases are unchanged."); }
        };
      });
    } catch (e) { dialog("<h2>That backup couldn’t be opened</h2><p>" + esc(e.message || "Try again.") + '</p><div class="acts"><button class="line" data-n>Close</button></div>', d => { d.onclick = x => { if (x.target.closest("[data-n]")) shut(); }; }); }
  }

  /* ---------- actions ---------- */
  const ACT = {
    undo: () => step(past, future, "before"), redo: () => step(future, past, "after"),
    retry() { for (const [p, f] of failed) queue.set(p, f.val); failed.clear(); pump(); },
    bases: baseMenu, base: b => go(b.dataset.id, mem("t-" + b.dataset.id)), kit: b => { closePop(); makeKit(b.dataset.v); }, csvbase: () => { closePop(); importCSV(true); }, delbase: delBase,
    async renbase() { const n = await askName("Rename base", B().name, "Rename"); if (n) editBase(b => { b.name = n; }); },
    tab: b => b.dataset.id === T().id ? tableMenu(b) : go(base, b.dataset.id),
    async addtable() { const n = await askName("Add a table", "Table " + (B().tables.length + 1), "Add table"); if (!n) return; const t = blankTable(n); loaded.add(t.id); recs.set(t.id, new Map()); editBase(b => { b.tables.push(t); }); go(base, t.id); },
    async rentable() { const n = await askName("Rename table", T().name, "Rename"); if (n) editTable(t => { t.name = n; }); },
    async deltable() {
      const t = T(), rs = [...(recs.get(t.id) || new Map()).values()]; closePop();
      if (!await ask("Delete “" + t.name + "”?", "This deletes its " + rs.length + " record(s), and any fields in other tables that link to it.", "Delete table")) return;
      editBase(b => { b.tables = b.tables.filter(x => x.id !== t.id); K.dropFields(b, new Set()); return rs.map(r => ({ path: rpath(t.id, r.id), after: null })); }); go2(); toast("Deleted " + t.name + ".", true);
    },
    csvtable: () => { closePop(); importCSV(false); },
    csvout() { closePop(); const t = T(), v = V(), fs = shown(t, v); saveFile(t.name.replace(/[\\/:*?"<>|]/g, "-") + ".csv", K.toCSV([fs.map(f => f.name), ...K.query(ctx, t, v, search).map(r => fs.map(f => { const x = K.value(ctx, t, r, f); return f.type === "date" || isNum(f) ? x : K.text(ctx, t, r, f); }))])); },
    views: viewMenu, view: b => go(base, T().id, b.dataset.id), newview: b => { closePop(); newView(b.dataset.v); },
    async renview() { const n = await askName("Rename view", V().name, "Rename"); if (n) editView(v => { v.name = n; }); },
    dupview() { const v = K.clone(V()); v.id = K.uid("v"); v.name += " copy"; editTable(t => { t.views.push(v); }); go(base, T().id, v.id); },
    delview() { const id = V().id; closePop(); editTable(t => { t.views = t.views.filter(v => v.id !== id); }); go(base, T().id, T().views[0].id); toast("Deleted the view.", true); },
    hide: hideBox, filter: filterBox, sort: sortBox,
    group: b => pop(b, item("setgroup", "No grouping", 'data-f=""') + T().fields.filter(f => f.type !== "long").map(f => item("setgroup", f.name, 'data-f="' + f.id + '"')).join("")),
    setgroup: b => { closePop(); editView(v => { v.group = b.dataset.f || null; }); },
    by: b => { const fs = T().fields.filter(f => V().type === "board" ? f.type === "single" : ["date", "created", "modified", "formula", "rollup"].includes(f.type)); pop(b, fs.map(f => item("setby", f.name, 'data-f="' + f.id + '"')).join("") || "<p>This table has no field of that kind yet. Add one first.</p>" + item("addfield", "Add a field")); },
    setby: b => { closePop(); editView(v => { v.by = b.dataset.f; }); },
    field: b => fieldMenu(b, b.dataset.f), addfield: () => fieldBox(), editfield: b => fieldBox(b.dataset.f), insfield: b => fieldBox(null, b.dataset.f),
    sortup: b => { closePop(); editView(v => { v.sorts = [{ f: b.dataset.f }]; }); }, sortdown: b => { closePop(); editView(v => { v.sorts = [{ f: b.dataset.f, desc: true }]; }); },
    groupby: b => ACT.setgroup(b), hidef: b => { closePop(); editView(v => { v.hidden = [...v.hidden || [], b.dataset.f]; }); },
    filterby: b => { const f = K.field(T(), b.dataset.f); editView(v => { v.filters = [...v.filters || [], { f: f.id, op: K.opsFor(f)[0], v: "" }]; }); closePop(); filterBox($("[data-act=filter]")); },
    fleft: b => moveField(b.dataset.f, -1), fright: b => moveField(b.dataset.f, 1),
    async delfield(b) {
      const t = T(), f = K.field(t, b.dataset.f), test = K.clone(B()), gone = K.dropFields(test, new Set([f.id])), also = B().tables.flatMap(x => x.fields.filter(y => gone.has(y.id) && y.id !== f.id).map(y => x.name + ": " + y.name)); closePop();
      if (also.length && !await ask("Delete “" + f.name + "”?", "These depend on it and will be deleted too: " + also.join("; ") + ".", "Delete fields")) return;
      editBase(n => { K.dropFields(n, new Set([f.id])); }); toast("Deleted " + f.name + ".", true);
    },
    new() { const v = V(), c = {}; for (const x of v.any ? [] : v.filters || []) if (x.op === "is" && x.v) { const f = K.field(T(), x.f); c[x.f] = f.type === "multi" ? [x.v] : x.v; } const r = addRec(c, v.type !== "grid"); if (r && v.type === "grid") requestAnimationFrame(() => requestAnimationFrame(() => { const i = items.findIndex(x => x.r && x.r.id === r.id); if (i >= 0) { select(i, 0); $(".grid").focus({ preventScroll: true }); } else { open = r.id; draw(); } })); },
    newin: b => addRec(b.dataset.v ? { [V().by]: b.dataset.v } : {}, true), newon: b => addRec({ [V().by]: b.dataset.v }, true),
    month(b) { const n = +b.dataset.v, d = n ? month : new Date(); month = new Date(d.getFullYear(), d.getMonth() + n, 1); draw(); },
    open(b) { open = (b.closest("[data-r]") || b).dataset.r; draw(); }, close() { open = null; draw(); const g = $(".grid"); if (g) g.focus({ preventScroll: true }); },
    delrec() { const id = open; open = null; commit([{ path: rpath(T().id, id), after: null }]); toast("Deleted the record.", true); },
    dup() { const r = R(open); addRec(K.clone(r.c), true); toast("Duplicated.", true); },
    star(b) { const r = R(open), n = +b.dataset.v; setCells(r, { [b.dataset.f]: r.c[b.dataset.f] === n ? null : n }); },
    choose: b => chooser(b, T(), open, K.field(T(), b.dataset.f)),
    pick(b) { const id = b.closest("[data-r]").dataset.r; picked.has(id) ? picked.delete(id) : picked.add(id); draw(); },
    pickall() { const rs = items.filter(x => x.r).map(x => x.r.id); if (picked.size === rs.length) picked.clear(); else rs.forEach(id => picked.add(id)); draw(); },
    delpicked() { const ids = [...picked].filter(R); picked.clear(); commit(ids.map(id => ({ path: rpath(T().id, id), after: null }))); toast("Deleted " + ids.length + " record(s).", true); },
    backup: backupBox
  };
  const go2 = () => go(base, B().tables[0].id);
  function moveField(id, d) { closePop(); editTable(t => { const vis = shown(t, V()), i = vis.findIndex(f => f.id === id), o = vis[i + d]; if (!o || !i || i + d < 1) return; const a = t.fields.findIndex(f => f.id === id), [f] = t.fields.splice(a, 1), z = t.fields.findIndex(x => x.id === o.id); t.fields.splice(d > 0 ? z + 1 : z, 0, f); }); }

  /* ---------- events ---------- */
  document.addEventListener("pointerdown", e => {
    const p = $("#pop"); if (!p.hidden && !p.contains(e.target)) { popBack = null; closePop(); }
    const g = e.target.closest("[data-grip]");
    if (g) {
      e.preventDefault(); const id = g.dataset.grip, c = g.parentElement, x = e.clientX, w = c.offsetWidth; let n = w; g.setPointerCapture(e.pointerId);
      g.onpointermove = m => { n = Math.max(70, Math.min(700, w + m.clientX - x)); c.style.width = n + "px"; };
      g.onpointerup = g.onpointercancel = () => { g.onpointermove = null; if (n !== w) editView(v => { v.widths = { ...v.widths, [id]: n }; }); };
    }
  });
  document.addEventListener("click", e => {
    const b = e.target.closest("[data-act]");
    if (b && !b.disabled) { const keep = b.closest("#toast"); if (keep) $("#toast").innerHTML = ""; ACT[b.dataset.act](b); return; }
    const c = e.target.closest(".grid [data-r] [data-f]");
    if (c && !e.target.closest("a")) {
      const id = { r: c.closest("[data-r]").dataset.r, f: c.dataset.f }, again = sel && sel.r === id.r && sel.f === id.f, f = K.field(T(), id.f);
      sel = id; body(); $(".grid").focus({ preventScroll: true });
      if (f.type === "check" || again && !K.COMPUTED.has(f.type)) edit();
    }
  });
  document.addEventListener("keydown", e => {
    const inField = e.target.matches("input,textarea,select"), mod = e.metaKey || e.ctrlKey;
    if (e.key === "Escape" && !$("#pop").hidden) { e.preventDefault(); return closePop(); }
    if ($("#dlg").open) return;
    if (mod && e.key.toLowerCase() === "z" && !inField) { e.preventDefault(); return e.shiftKey ? ACT.redo() : ACT.undo(); }
    if (e.key === "Escape" && open) { if (inField) e.target.blur(); return ACT.close(); }
    if (e.target.classList.contains("grid")) gridKey(e);
  });
  document.addEventListener("input", e => { if (e.target.id === "q") { search = e.target.value; draw(); } });
  document.addEventListener("focusout", e => { if (e.target.id === "q" || e.target.closest && e.target.closest("#side")) setTimeout(draw, 150); });
  document.addEventListener("change", e => {
    const id = e.target.dataset.in; if (!id || !open) return;
    const rid = $("#side").dataset.r, r = R(rid), f = K.field(T(), id); if (!r || !f) return;
    if (f.type === "check") return setCells(r, { [id]: e.target.checked || null });
    const v = K.fromText(f, e.target.value);
    if (v == null && e.target.value.trim()) { toast("“" + e.target.value + "” isn’t a " + K.TYPES[f.type].toLowerCase() + "."); e.target.value = r.c[id] == null ? "" : r.c[id]; return; }
    setCells(r, { [id]: v });
  });
  const inGrid = () => document.activeElement && document.activeElement.classList.contains("grid") && sel;
  document.addEventListener("copy", e => { if (!inGrid() || String(getSelection())) return; const r = R(sel.r), f = K.field(T(), sel.f); if (r && f) { e.clipboardData.setData("text/plain", f.type === "date" || isNum(f) ? String(r.c[f.id] == null ? "" : r.c[f.id]) : K.text(ctx, T(), r, f)); e.preventDefault(); } });
  document.addEventListener("paste", e => { if (!inGrid()) return; const s = e.clipboardData.getData("text/plain"); if (s) { e.preventDefault(); paste(s); } });
  document.addEventListener("dragstart", e => { const c = e.target.closest && e.target.closest(".board .card"); if (c) { drag = c.dataset.r; e.dataTransfer.setData("text/plain", drag); e.dataTransfer.effectAllowed = "move"; } });
  document.addEventListener("dragover", e => { const c = drag && e.target.closest(".col"); document.querySelectorAll(".over").forEach(x => x !== c && x.classList.remove("over")); if (c) { e.preventDefault(); c.classList.add("over"); } });
  document.addEventListener("drop", e => { const c = drag && e.target.closest(".col"); if (c) { e.preventDefault(); const r = R(drag); if (r) setCells(r, { [V().by]: c.dataset.col || null }); } drag = null; });
  document.addEventListener("dragend", () => { drag = null; document.querySelectorAll(".over").forEach(x => x.classList.remove("over")); });
  addEventListener("resize", () => body());

  /* ---------- start ---------- */
  (async () => {
    db = window.claude ? await window.claude.use("db") : null;
    if (!db) { ready = true; saveState(); return draw(); }
    const slow = setTimeout(() => { if (!ready) { $("#main").innerHTML = '<p class="wait">Your bases are taking longer than usual to load. This page keeps trying.</p>'; } }, 10000);
    db.collection("bases").onSnapshot(s => {
      for (const c of s.docChanges()) { const p = "bases/" + c.doc.id; if (!dirty(p)) local(p, c.type === "removed" ? null : c.doc.data()); }
      if (s.metadata.fromCache && !bases.size) return; // not an answer yet, so don't offer a fresh start
      clearTimeout(slow);
      const first = !ready; ready = true;
      if (first || base && !bases.has(base)) { const want = mem("base"), b = bases.get(want) || sorted()[0]; go(b ? b.id : null, b ? mem("t-" + b.id) : null); }
      else { sync(); draw(); }
      saveState();
    }, e => { clearTimeout(slow); onErr(e); });
    db.doc("settings/backup").onSnapshot(s => { backup = s.exists ? { ...s.data() } : backup; paintBackup(); }, () => {});
    setTimeout(autoBackup, 20000); setInterval(autoBackup, 60000);
  })();
}
