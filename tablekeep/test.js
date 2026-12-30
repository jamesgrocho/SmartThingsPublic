// Run with: node --test tablekeep/test.js
const test = require("node:test"), eq = require("node:assert").deepStrictEqual, K = require("./core.js");

const people = { id: "tp", name: "People", fields: [
  { id: "n", name: "Name", type: "text" }, { id: "back", name: "Visits", type: "backlink", table: "tv", field: "who" },
  { id: "sum", name: "Spent", type: "rollup", via: "back", target: "amt", fn: "sum" }], views: [{ id: "v1", name: "All", type: "grid" }] };
const visits = { id: "tv", name: "Visits", fields: [
  { id: "vn", name: "Visit", type: "text" }, { id: "who", name: "Who", type: "link", table: "tp" }, { id: "amt", name: "Amount", type: "currency" },
  { id: "d", name: "Day", type: "date" }, { id: "st", name: "Status", type: "single", options: [{ id: "a", name: "Zed" }, { id: "b", name: "Alpha" }] },
  { id: "x", name: "Double", type: "formula", formula: "{amt} * 2 + 1" }], views: [{ id: "v2", name: "All", type: "grid", filters: [{ f: "who", op: "filled" }] }] };
const rec = (id, t, o, c) => ({ id, t, o, c, ct: 1, mt: 1 });
const make = () => {
  const p = [rec("p1", "tp", 1, { n: "Ana" }), rec("p2", "tp", 2, { n: "Bo" })];
  const v = [rec("x1", "tv", 1, { vn: "one", who: ["p1"], amt: 10, st: "b", d: "2026-03-01" }), rec("x2", "tv", 2, { vn: "two", who: ["p1", "gone"], amt: 5.5, st: "a" }), rec("x3", "tv", 3, { vn: "three" })];
  return { tables: new Map([["tp", people], ["tv", visits]]), recs: new Map([["tp", new Map(p.map(r => [r.id, r]))], ["tv", new Map(v.map(r => [r.id, r]))]]) };
};
const run = (src, c = {}) => {
  const t = { id: "t", fields: [{ id: "a", name: "A", type: "number" }, { id: "s", name: "S b", type: "text" }, { id: "d", name: "D", type: "date" }, { id: "f", name: "F", type: "formula", formula: src }] };
  return K.value({ tables: new Map(), recs: new Map() }, t, rec("r", "t", 1, c), t.fields[3]);
};

test("typed text becomes the right value", () => {
  eq(K.parseNumber("$1,234.50"), 1234.5); eq(K.parseNumber("(20)"), -20); eq(K.parseNumber("12abc"), null);
  eq(K.parseDate("3/7/26"), "2026-03-07"); eq(K.parseDate("2026-02-30"), null); eq(K.parseDate("March 5, 2026"), "2026-03-05"); eq(K.parseDate("12"), null);
  const f = { type: "multi", options: [{ id: "o1", name: "Red" }] };
  eq(K.fromText(f, "red, Blue").length, 2); eq(f.options.map(o => o.name), ["Red", "Blue"]);
});
test("formulas", () => {
  eq(run("1 + 2 * 3"), 7); eq(run("(1 + 2) * -3"), -9); eq(run("{A} / 4", { a: 10 }), 2.5); eq(run("10 - 3 - 2"), 5);
  eq(run('IF({A} > 5, "big", "small")', { a: 6 }), "big"); eq(run('{S b} & "!"', { s: "hi" }), "hi!");
  eq(run("ROUND(1.005, 2)"), 1.01); eq(run("ROUND(-2.5, 0)"), -3); eq(run("ADDDAYS({D}, 1)", { d: "2026-02-28" }), "2026-03-01"); eq(run('DAYS("2026-03-01", {D})', { d: "2026-02-28" }), 1);
  eq(run("MAX(-5, -2)"), -2); eq(run("1 / 0").error, "Can't divide by zero"); eq(run("{F} + 1").error, "This refers back to itself"); eq(run("NOPE(1)").error, "There is no function called NOPE");
  eq(run("constructor(1)").error, "There is no function called CONSTRUCTOR"); eq(!!run("1 +").error, true);
});
test("renaming a field keeps formulas working", () => {
  const s = K.toIds(visits, 'IF({Amount} > 1, "{Amount}", 0)');
  eq(s, 'IF({amt} > 1, "{Amount}", 0)'); eq(K.toNames(visits, s), 'IF({Amount} > 1, "{Amount}", 0)');
  eq(K.checkFormula(visits, "{Nope}"), "There is no field called Nope"); eq(K.checkFormula(visits, "{Amount}"), "");
});
test("links, their other side and rollups", () => {
  const c = make(), p1 = c.recs.get("tp").get("p1"), x2 = c.recs.get("tv").get("x2");
  eq(K.value(c, people, p1, people.fields[1]), ["x1", "x2"]); eq(K.value(c, people, p1, people.fields[2]), 15.5); eq(K.text(c, people, p1, people.fields[2]), "$15.50");
  eq(K.value(c, visits, x2, visits.fields[1]), ["p1"]); eq(K.value(c, visits, x2, visits.fields[5]), 12);
});
test("filter, sort, group and search", () => {
  const c = make(), ids = (v, q) => K.query(c, visits, v, q).map(r => r.id);
  eq(ids({ filters: [{ f: "amt", op: ">", v: "6" }] }), ["x1"]); eq(ids({ filters: [{ f: "st", op: "is", v: "a" }, { f: "amt", op: "=", v: "10" }], any: true }), ["x1", "x2"]);
  eq(ids({ sorts: [{ f: "st" }] }), ["x2", "x1", "x3"]); eq(ids({ sorts: [{ f: "amt", desc: true }] }), ["x1", "x2", "x3"]);
  eq(ids({}, "ana"), ["x1", "x2"]); eq(ids({ filters: [{ f: "amt", op: ">", v: "" }] }).length, 3);
  eq(K.groups(c, visits, K.query(c, visits, {}), visits.fields[4]).map(g => g.label), ["Zed", "Alpha", ""]);
});
test("CSV round trip and types", () => {
  const rows = [["Name", "Zip", "Paid", "When", "Note"], ["A, B", "02134", "$5.00", "1/2/2026", 'say "hi"\nok'], ["C", "49315", "$1,200.00", "2/3/2026", ""]];
  eq(K.parseCSV(K.toCSV(rows)), rows); eq(K.toCSV([["=1+1", "-5"]]), "'=1+1,-5");
  const { table, recs } = K.tableFromCSV("x", rows, 1);
  eq(table.fields.map(f => f.type), ["text", "text", "currency", "date", "long"]); eq(recs[1].c[table.fields[2].id], 1200);
});
test("removing a link removes what depends on it", () => {
  const b = { tables: K.clone([people, visits]) };
  K.dropFields(b, new Set(["who"]));
  eq(b.tables[0].fields.map(f => f.id), ["n"]); eq(b.tables[1].views[0].filters, []);
  const b2 = { tables: K.clone([visits]) }; // the People table was deleted
  K.dropFields(b2, new Set());
  eq(b2.tables[0].fields.some(f => f.id === "who"), false);
});
test("a backup splits, joins and restores exactly", () => {
  const c = make(), base = { id: "b1", name: "Gym ⭐ 🏓", tables: [people, visits] };
  const recs = [...c.recs.values()].flatMap(m => [...m.values()]);
  for (let i = 0; i < 300; i++) recs.push(rec("z" + i, "tp", i, { n: '🏓"\\\n' + i }));
  const s = JSON.stringify(K.makeBackup([{ base, recs }], 0)), parts = K.splitText(s, 2000);
  eq(parts.length > 5, true); eq(parts.every(p => Buffer.byteLength(JSON.stringify(p)) <= 2010), true); eq(parts.join(""), s);
  eq(parts.every(p => p.isWellFormed()), true);
  const r = K.restoreCopy(K.readBackup(parts.join("")).bases[0], "Copy");
  eq(r.recs, recs); eq(r.base.tables, base.tables); eq(r.base.id === "b1", false);
  let msg = ""; try { K.readBackup(s.slice(0, -5)); } catch (e) { msg = e.message; } eq(/damaged/.test(msg), true);
  const d = new Date(2026, 11, 30, 9, 5, 2), files = [2, 1].map(i => ({ id: "f" + i, title: K.backupName(d, "k3f", i, 3), fileSize: "10" }));
  eq(K.listBackups(files)[0].complete, false);
  files.push({ id: "f3", title: K.backupName(d, "k3f", 3, 3) }, { id: "o", title: K.backupName(new Date(2026, 11, 31), "abc", 1, 1) }, { id: "z", title: "notes.json" });
  const l = K.listBackups(files); eq(l.length, 2); eq(l[1].ids, ["f1", "f2", "f3"]); eq(l[1].complete, true);
});
