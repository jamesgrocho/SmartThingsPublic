{ const call = connector.call, json = t => { try { const x = typeof t === "string" ? JSON.parse(t) : t; return typeof x === "object" ? x : null; } catch {} }, inner = d => (d && Object.keys(d).join() === "result" ? json(d.result) : null); connector.call = async (tool, input) => { const r = await call(tool, input), d = inner(r.data) ?? json(r.text) ?? (r.text[0] === "{" ? json("[" + r.text.replace(/\}\s*\n\{/g, "},{") + "]") : null) ?? r.data; return { text: r.text, data: d?.result === null && Object.keys(d).length === 1 ? null : inner(d) ?? d }; }; }
const read = async (ctx, tool, input) => { const s = ctx.state; if (s.byTap && !ctx.isTap) return null; if (s.tapUntil > ctx.now) input = s.tapInput; try { const r = await connector.call(tool, input); if (s.tapInput && !s.tapUntil) s.byTap = s.tapInput = null; s.tapUntil = 0; return s.byTap && !r.text && !r.data ? null : r; } catch (e) { if (e.confirm) { s.tapUntil = ctx.now + 20000; s.tapInput = input; } else if (!e.message.endsWith("only in an action, after a tap")) throw e; s.byTap = true; return null; } };
const settingsOf = ctx => ctx.settings ?? Object.fromEntries(Object.entries(widget.settings).map(([key, s]) => [key, s.default]));

// The order of ACCOUNTS is the order of ctx.state.n and of each log row: add new ones at the end.
const ACCOUNTS = [
  { side: 0, key: "tiktok", name: "TikTok", url: "https://www.tiktok.com/@nonnychonger" },
  { side: 0, key: "youtube", name: "YouTube", url: "https://www.youtube.com/@nonnychonger" },
  { side: 1, key: "facebook", name: "Facebook", url: "https://www.facebook.com/932493989944105" },
  { side: 1, key: "youtube", name: "YouTube", url: "https://www.youtube.com/@dreampickleball" },
  { side: 1, key: "tiktok", name: "TikTok", url: "https://www.tiktok.com/@dreampickleball" },
];
const SIDES = [
  { name: "NonnyChonger", input: { profileUsername: "NonnyChonger", platforms: ["tiktok", "youtube"] } },
  { name: "Dream Pickleball", input: { profileUsername: "DreamPickleball", platforms: ["facebook", "youtube", "tiktok"], pageId: "932493989944105" } },
];
const HOUR = 3600000, EVERY = 60;
const PERIODS = { "24 hours": 24, "7 days": 168, "30 days": 720 };

const GROUND = { light: "#2046B4", dark: "#132D77" }, WELL = { light: "#173796", dark: "#0B1F5B" }, INK = "#FFFFFF", GRAY = "#FFFFFFC7", MUTED = "#FFFFFFBF", ACCENT = "#F6DA6F", NET = "#FFFFFF";
const FULL = { maxWidth: "infinity", maxHeight: "infinity" }, LEFT = { maxWidth: "infinity", frameAlign: "leading" };
const t = (s, font, weight = "regular", o = {}) => Text(String(s), { font, weight, color: INK, lineLimit: 1, ...o });

// A platform that fails keeps its last count. No count at all is another shape: throw.
const take = (s, side, r, now) => {
  const d = r.data;
  let found = 0;
  ACCOUNTS.forEach((a, i) => {
    const n = a.side === side ? d?.[a.key]?.followers : null;
    if (typeof n === "number" && d[a.key].success !== false) { s.n[i] = n; found++; }
  });
  if (!found) throw new Error("get_analytics gave no follower counts");
  s.got[side] = now;
};
// 1 log row an hour for the last day, then about 1 a day for a month.
const keepLog = (s, now) => {
  const last = s.log[s.log.length - 1];
  if (!last || now - last[0] >= 50 * 60000) s.log.push([now, ...s.n]);
  else s.n.forEach((n, i) => { if (last[i + 1] == null) last[i + 1] = n; });
  let kept = -Infinity;
  s.log = s.log.filter(([at]) => { if (now - at > 32 * 24 * HOUR) return false; if (now - at < 26 * HOUR || at - kept >= 20 * HOUR) { kept = at; return true; } return false; });
};

// Gains against the newest log row that is as old as the period, else the oldest one. The caption names the real span.
const view = ctx => {
  const s = ctx.state, at = Math.max(...s.got), want = PERIODS[settingsOf(ctx).timePeriod] ?? 24;
  let from = 0;
  s.log.forEach((row, i) => { if (row[0] <= at - want * HOUR + 60000) from = i; });
  const span = s.log.length ? at - s.log[from][0] : 0, h = Math.round(span / HOUR);
  const gain = s.n.map((n, i) => { const row = s.log.slice(from).find(r => r[i + 1] != null); return span >= 60000 && n != null && row ? n - row[i + 1] : null; });
  const sum = (list, side) => { const v = list.filter((x, i) => x != null && (side == null || ACCOUNTS[i].side === side)); return v.length ? v.reduce((a, b) => a + b, 0) : null; };
  const time = span < HOUR ? Math.round(span / 60000) + " min" : h >= 23 && h <= 26 ? "24 h" : h < 48 ? h + " h" : Math.round(h / 24) + " days";
  const failed = !!ctx.loadError && !at;
  return { at, gain, sum, time, caption: !at ? (failed ? "Not loaded" : "Loading") : span < 60000 ? "Counting new" : "New in " + time };
};
const num = (ctx, n) => n == null ? "–" : new Intl.NumberFormat(ctx.locale, n >= 1e5 ? { notation: "compact", maximumFractionDigits: 1 } : {}).format(n);
const plus = (ctx, n) => n == null ? "–" : (n < 0 ? "−" : "+") + new Intl.NumberFormat(ctx.locale, Math.abs(n) >= 1000 ? { notation: "compact", maximumFractionDigits: 1 } : {}).format(Math.abs(n));
const gainText = (ctx, n, font, o = {}) => t(plus(ctx, n), font, n > 0 ? "semibold" : "regular", { color: n > 0 ? ACCENT : MUTED, monospacedDigit: true, contentTransition: "numericText", ...o });

const refreshKey = () => Button({ action: "refresh" }, Icon("arrow-clockwise", { label: "Refresh", font: 17, color: GRAY, width: 32, height: 32, frameAlign: "trailing" }));
const loadKey = pending => Button({ action: "refresh" }, t(pending ? "Tap again" : "Load", 13, "semibold", { color: GROUND, width: 88, height: 32, background: INK, clip: "capsule" }));
// 32 tall in each state: what the gains cover, the age if the data is old, and Refresh.
const status = (ctx, v, align) => {
  const s = ctx.state, pending = s.tapUntil > ctx.now, ready = s.got.every(Boolean), tap = !!s.byTap;
  if (pending || (tap && !ready)) return HStack({ height: 32, maxWidth: "infinity", frameAlign: align }, loadKey(pending));
  const oldest = Math.min(...s.got.filter(Boolean)), age = ready && (tap || ctx.now - oldest > 2 * EVERY * 60000);
  const side = { textAlign: align, maxWidth: "infinity", frameAlign: align };
  return HStack({ height: 32, spacing: 0, maxWidth: "infinity" },
    VStack({ align, spacing: 0, maxWidth: "infinity", frameAlign: align }, t(v.caption, 13, "regular", { color: GRAY, ...side }), age ? Text({ date: oldest, style: "relative" }, { font: 13, color: MUTED, lineLimit: 1, ...side }) : null),
    refreshKey());
};
const rowOf = (ctx, v, i, font, height, wCount, wGain) => HStack({ height, spacing: 0, ...LEFT },
  t(ACCOUNTS[i].name, font, "regular", { color: GRAY, ...LEFT }),
  t(num(ctx, ctx.state.n[i]), font, "semibold", { monospacedDigit: true, contentTransition: "numericText", width: wCount, frameAlign: "trailing" }),
  gainText(ctx, v.gain[i], font, { width: wGain, frameAlign: "trailing" }));
const rows = (side, make) => ACCOUNTS.map((a, i) => (a.side === side ? make(i) : null));
const head = (ctx, v, side) => VStack({ align: "leading", spacing: 4, height: 60 }, t(SIDES[side].name, 17, "semibold"),
  HStack({ align: "baseline", spacing: 8 }, t(num(ctx, v.sum(ctx.state.n, side)), 28, "bold", { contentTransition: "numericText", accentable: true }), gainText(ctx, v.sum(v.gain, side), 20)));
const linked = (ctx, v, side) => VStack({ spacing: 0 }, rows(side, i => Link(ACCOUNTS[i].url, rowOf(ctx, v, i, 15, 32, 80, 68))));
// The 2 channels, as in large: 318 tall, the net at y = 163 of the widget.
const channels = (ctx, v, own = true) => VStack({ align: "leading", spacing: 0, height: 318, ...LEFT },
  HStack({ align: "top", spacing: 8 }, head(ctx, v, 0), own ? status(ctx, v, "trailing") : null), Spacer({ minLength: 0, height: 8 }), linked(ctx, v, 0),
  Spacer({ minLength: 0 }), head(ctx, v, 1), Spacer({ minLength: 0, height: 8 }), linked(ctx, v, 1));
const platforms = (ctx, big, corner) => {
  const s = ctx.state, by = ["Facebook", "TikTok", "YouTube"].map(name => ({ name, n: s.n.reduce((a, n, i) => (ACCOUNTS[i].name === name && n != null ? (a ?? 0) + n : a), null) }));
  const top = Math.max(1, ...by.map(b => b.n ?? 0)), bar = big ? 16 : 10;
  return VStack({ align: "leading", spacing: big ? 0 : 14, ...LEFT, ...(big ? { height: 318 } : {}) }, HStack({ align: "top", spacing: 8, ...LEFT }, t("By platform", 17, "semibold", { fixedSize: true }), corner),
    by.map(b => [big ? Spacer({ minLength: 0 }) : null, VStack({ align: "leading", spacing: big ? 10 : 6 },
      HStack({ align: "baseline" }, t(b.name, 15, "regular", { color: GRAY, ...LEFT }), t(num(ctx, b.n), big ? 28 : 15, big ? "bold" : "semibold", { contentTransition: "numericText" })),
      Progress({ value: b.n ?? 0, total: top, style: "linear", tint: ACCENT, height: bar, maxWidth: "infinity" }))]).flat());
};

widget = {
  layout: 2,
  initialState: { n: [null, null, null, null, null], got: [0, 0], log: [], turn: 0, byTap: null, tapInput: null, tapUntil: 0 },
  settings: { timePeriod: { title: "Time period", type: "list", choices: ["24 hours", "7 days", "30 days"], default: "24 hours" } },
  refreshMinutes: EVERY,
  leftOut: { small: ["refresh"] },
  async load(ctx) {
    const s = ctx.state, first = s.byTap ? s.turn : 0;
    const r = await read(ctx, "get_analytics", SIDES[first].input);
    if (!r) return;
    take(s, first, r, ctx.now);
    s.turn = 1 - first;
    // The second channel goes along, unless each read needs its own tap. If it fails, its last counts stay.
    if (!s.byTap) try { take(s, 1 - first, await connector.call("get_analytics", SIDES[1 - first].input), ctx.now); } catch (e) { console.log(e.message); }
    keepLog(s, ctx.now);
  },
  timeline(ctx) {
    const s = ctx.state, oldest = Math.min(...s.got);
    return [s.tapUntil, oldest ? oldest + 2 * EVERY * 60000 + 1000 : 0].filter(at => at > ctx.now).sort((a, b) => a - b).map(at => ({ at, state: {} }));
  },
  actions: { async refresh(ctx) { ctx.isTap = true; return widget.load(ctx); } },
  render(ctx) {
    const v = view(ctx), f = ctx.family, W = ctx.width, H = ctx.height, s = ctx.state;
    const root = (...kids) => ZStack({ align: "topLeading", containerBackground: { linear: [GROUND, GROUND] }, tint: ACCENT, color: INK, fullBleed: true, padding: 0, ...FULL }, kids);
    const block = (x, y, w, h, fill) => Rectangle({ fill, width: w, height: h, offset: { x, y } });
    if (f === "small") {
      const pending = s.tapUntil > ctx.now, tap = !!s.byTap, ready = s.got.every(Boolean), keyed = side => side === 0 && (pending || (tap && !ready));
      const line = (text, o) => t(text, 13, "regular", { color: GRAY, ...LEFT, ...o });
      const half = side => { const total = num(ctx, v.sum(s.n, side)), g = v.sum(v.gain, side);
        return VStack({ align: "leading", spacing: 4, height: 58, ...LEFT }, line(SIDES[side].name), keyed(side) ? loadKey(pending) : [
          t(tap && g != null ? total + "  " + plus(ctx, g) : total, 15, "bold", { contentTransition: "numericText", accentable: true, ...LEFT }),
          tap && ready ? (side ? Text({ date: Math.min(...s.got), style: "relative" }, { font: 13, color: MUTED, lineLimit: 1, ...LEFT }) : line(v.caption))
            : line(g == null ? v.caption : plus(ctx, g) + " in " + v.time, { color: g > 0 ? ACCENT : GRAY, contentTransition: "numericText" })]); };
      return root(block(0, 82, W, H - 82, WELL), block(0, 80, W, 2, NET),
        VStack({ align: "leading", spacing: 6, padding: 20, ...FULL }, half(0), half(1)),
        tap && ready && !pending ? HStack({ padding: { top: 33, trailing: 20 }, ...FULL, frameAlign: "topTrailing" }, refreshKey()) : null);
    }
    if (f === "medium") {
      // Dream Pickleball at the left, so that Refresh has the top right corner. The rows of both sides share their lines.
      const left = W - 40 - 136 - 24, net = 20 + left + 11;
      const column = (side, width, count, gain, top) => VStack({ align: "leading", spacing: 0, width, height: 122 }, top, Spacer({ minLength: 0 }), t(SIDES[side].name, 13, "semibold"), Spacer({ minLength: 0, height: 4 }),
        rows(side, i => Link(ACCOUNTS[i].url, rowOf(ctx, v, i, 13, 32, count, gain))));
      return root(block(net + 2, 0, W - net - 2, H, WELL), block(net, 0, 2, H, NET),
        HStack({ align: "top", spacing: 24, padding: 20, ...FULL }, column(1, left, 48, 34, null), column(0, 136, 46, 34, status(ctx, v, "leading"))));
    }
    const wide = f === "extraWide", w = wide ? W / 2 : W;
    return root(block(0, 165, w, 193, WELL), block(0, 163, w, 2, NET),
      wide ? HStack({ spacing: 40, padding: 20, ...FULL }, channels(ctx, v, false), platforms(ctx, true, status(ctx, v, "trailing")))
        : VStack({ align: "leading", spacing: 0, padding: 20, ...FULL }, channels(ctx, v), f === "extraLarge" ? Spacer({ minLength: 0 }) : null, f === "extraLarge" ? platforms(ctx, false) : null));
  },
  extraWide: ctx => widget.render(ctx),
  lockScreen: {
    circular: ctx => VStack({ spacing: 0 }, Icon("users", { font: 17, style: "fill", label: "Followers" }), t(ctx.state.got.some(Boolean) ? new Intl.NumberFormat(ctx.locale, { notation: "compact", maximumFractionDigits: 1 }).format(view(ctx).sum(ctx.state.n)) : "–", 15, "semibold", { color: undefined, minScale: 0.6 })),
    rectangular: ctx => { const v = view(ctx), row = (name, side) => HStack({ spacing: 4, ...LEFT }, Text(name, { font: 15, weight: "semibold", lineLimit: 1, ...LEFT }), Text(num(ctx, v.sum(ctx.state.n, side)), { font: 15, lineLimit: 1 }), Text(plus(ctx, v.sum(v.gain, side)), { font: 15, lineLimit: 1 }));
      return VStack({ align: "leading", spacing: 0, ...LEFT }, row("Nonny", 0), row("Dream", 1), Text(v.caption, { font: 15, color: "secondary", lineLimit: 1 })); },
    inline: ctx => { const v = view(ctx), all = v.sum(ctx.state.n), g = v.sum(v.gain); return Text(all == null ? "Followers" : num(ctx, all) + " followers" + (g ? " " + plus(ctx, g) : "")); },
  },
};
