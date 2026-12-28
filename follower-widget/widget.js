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

const GROUND = "#000000", DISC = "#2E2E2E", INK = "#FFFFFF", GRAY = "#FFFFFFB8", MUTED = "#FFFFFF9E", ACCENT = INK, NET = "#FFFFFF40";
const FULL = { maxWidth: "infinity", maxHeight: "infinity" }, LEFT = { maxWidth: "infinity", frameAlign: "leading" };
const t = (s, font, weight = "regular", o = {}) => Text(String(s), { font, weight, color: INK, lineLimit: 1, ...o });

// The 2 profile photos, traced into black and white outlines (0 to 1000 in each direction, "|" between outlines).
// A widget with a connector cannot load pictures from the web. A new photo needs a new trace.
const outline = text => text.split("|").flatMap(part => { const v = part.split(" ").map(x => x / 1000), d = []; for (let i = 0; i < v.length; i += 2) d.push([i ? "L" : "M", v[i], v[i + 1]]); return [...d, ["Z"]]; });
const HEAD = [["M", 1, 0.5], ["A", 0.5, 0.5, 0.5, 0, 360], ["Z"], ...outline("423 56 380 73 365 73 336 92 322 92 296 137 260 160 260 178 230 220 217 262 217 318 225 368 235 397 266 451 283 501 303 535 304 551 297 580 281 607 165 725 144 756 163 769 263 815 439 920 494 939 550 947 577 946 594 938 593 920 572 870 524 789 526 761 587 670 610 670 668 687 690 685 706 673 714 652 712 621 726 592 701 544 702 502 719 473 754 455 763 432 759 398 789 382 792 362 752 316 724 296 725 276 719 251 667 168 670 160 685 158 688 152 680 129 645 97 626 94 618 83 528 61 481 53 452 58")];
const WAVES = outline("439 980 430 999 353 999 372 969 419 952 443 926 486 942|244 865 218 876 143 885 140 923 152 968 133 999 0 999 0 944 73 939 94 918 91 856 101 836 194 835 217 798 243 812|681 690 716 681 725 744 744 763 833 757 844 775 844 839 859 849 896 846 978 801 999 799 999 929 990 923 978 874 957 859 830 898 805 890 798 880 798 800 784 792 708 792 694 776 704 738 699 715 684 704 646 702 624 682|789 541 830 592 844 594 877 580 906 550 932 548 968 603 999 606 999 661 957 661 922 596 898 597 827 637 789 581 773 577 732 588 726 578|50 501 70 496 124 443 138 446 170 484 187 490 254 457 269 467 275 492 236 487 208 520 184 530 121 489 65 554 45 557 0 517 0 456|999 403 972 401 922 368 894 388 862 448 841 449 798 422 772 427 763 399 785 390 836 415 849 411 868 390 883 339 900 323 958 347 999 341|891 60 904 135 900 169 864 179 810 179 795 202 798 260 790 276 763 283 730 273 727 255 760 249 771 231 765 149 834 143 859 124 858 76 836 0 903 0|525 22 538 0 611 0 600 19 536 58 487 46|48 0 60 44 80 73 100 80 150 74 180 89 187 108 175 138 177 175 204 193 240 190 236 207 225 215 150 224 135 200 143 154 126 123 28 122 0 77 0 0");
const MOON = outline("531 81 585 91 637 106 716 144 749 167 781 194 810 224 834 255 876 327 898 390 909 442 914 490 910 553 891 632 874 676 856 710 810 775 778 807 746 834 685 873 626 897 565 913 530 918 459 918 427 914 369 900 330 885 289 865 240 831 242 828 316 840 358 840 446 825 438 838 438 843 442 849 456 856 474 856 493 853 511 844 521 834 517 822 502 815 482 815 478 811 544 771 568 751 605 711 641 656 658 618 667 588 677 539 678 461 665 401 650 359 624 312 602 282 568 246 533 219 500 198 469 183 424 167 380 159 297 159 253 168 244 167 246 162 275 143 344 109 410 89 458 81|721 796 688 810 664 828 659 835 660 841 671 844 699 833 725 814 731 805 730 799|717 647 702 650 687 658 672 672 661 688 656 708 658 723 666 732 686 734 693 732 720 713 731 696 739 678 738 661 731 652|864 568 856 574 841 600 836 617 836 631 842 642 854 638 873 615 880 591 881 577 873 567|720 419 708 430 699 447 698 471 703 487 714 500 729 509 750 510 766 504 782 488 787 475 788 455 782 438 770 424 758 416 740 412|775 260 775 272 789 298 810 318 827 324 835 322 839 315 839 309 824 280 805 261 791 254 780 254|580 228 583 245 590 256 609 273 623 280 650 285 664 280 673 272 675 261 670 245 645 220 628 212 608 208 592 214 584 220|546 130 551 135 582 146 615 147 624 141 616 129 594 121 554 118 545 124");
const photo = (side, size, o = {}) => ZStack({ width: size, height: size, clip: "circle", label: side ? "Dream Pickleball" : "NonnyChonger", ...o }, side
  ? [Circle({ fill: DISC, width: size, height: size }), Path({ d: MOON, fill: INK, width: size, height: size })]
  : [Path({ d: HEAD, fill: INK, width: size, height: size }), Path({ d: WAVES, fill: "#ABABAB", width: size, height: size })]);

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
  const time = span < HOUR ? Math.round(span / 60000) + " min" : h >= 23 && h <= 26 ? "24 h" : h < 48 ? h + " h" : Math.round(h / 24) + " d";
  const failed = !!ctx.loadError && !at;
  return { at, gain, sum, time, caption: !at ? (failed ? "Not loaded" : "Loading") : span < 60000 ? "Counting" : "New in " + time };
};
const num = (ctx, n) => n == null ? "–" : new Intl.NumberFormat(ctx.locale, n >= 1e5 ? { notation: "compact", maximumFractionDigits: 1 } : {}).format(n);
const plus = (ctx, n) => n == null ? "–" : (n < 0 ? "−" : "+") + new Intl.NumberFormat(ctx.locale, Math.abs(n) >= 1000 ? { notation: "compact", maximumFractionDigits: 1 } : {}).format(Math.abs(n));
const gainText = (ctx, n, font, o = {}) => t(plus(ctx, n), font, n > 0 ? "semibold" : "regular", { color: n > 0 ? ACCENT : MUTED, monospacedDigit: true, contentTransition: "numericText", ...o });

const refreshKey = () => Button({ action: "refresh" }, Icon("arrow-clockwise", { label: "Refresh", font: 17, color: GRAY, width: 32, height: 32, frameAlign: "trailing" }));
const loadKey = pending => Button({ action: "refresh" }, t(pending ? "Tap again" : "Load", 13, "semibold", { color: GROUND, width: 88, height: 32, background: INK, clip: "capsule" }));
// 32 tall in each state: what the gains cover, the age if the data is old, and Refresh.
const status = (ctx, v, align, font = 13) => {
  const s = ctx.state, pending = s.tapUntil > ctx.now, ready = s.got.every(Boolean), tap = !!s.byTap;
  if (pending || (tap && !ready)) return HStack({ height: 32, maxWidth: "infinity", frameAlign: align }, loadKey(pending));
  const oldest = Math.min(...s.got.filter(Boolean)), age = ready && (tap || ctx.now - oldest > 2 * EVERY * 60000);
  const side = { textAlign: align, maxWidth: "infinity", frameAlign: align };
  return HStack({ height: 32, spacing: 0, maxWidth: "infinity" },
    VStack({ align, spacing: 0, maxWidth: "infinity", frameAlign: align }, t(v.caption, font, "regular", { color: GRAY, ...side }), age ? Text({ date: oldest, style: "relative" }, { font: 13, color: MUTED, lineLimit: 1, ...side }) : null),
    refreshKey());
};
const rowOf = (ctx, v, i, font, height, wCount, wGain) => HStack({ height, spacing: 0, ...LEFT },
  t(ACCOUNTS[i].name, font, "regular", { color: GRAY, ...LEFT }),
  t(num(ctx, ctx.state.n[i]), font, "semibold", { monospacedDigit: true, contentTransition: "numericText", width: wCount, frameAlign: "trailing" }),
  gainText(ctx, v.gain[i], font, { width: wGain, frameAlign: "trailing", minScale: 0.7 }));
const rows = (side, make) => ACCOUNTS.map((a, i) => (a.side === side ? make(i) : null));
const head = (ctx, v, side) => HStack({ spacing: 12, height: 60 }, photo(side, 48), VStack({ align: "leading", spacing: 4, height: 60 }, t(SIDES[side].name, 15, "semibold"),
  HStack({ align: "baseline", spacing: 8 }, t(num(ctx, v.sum(ctx.state.n, side)), 28, "bold", { contentTransition: "numericText", accentable: true }), gainText(ctx, v.sum(v.gain, side), 20))));
const linked = (ctx, v, side) => VStack({ spacing: 0 }, rows(side, i => Link(ACCOUNTS[i].url, rowOf(ctx, v, i, 15, 32, 80, 68))));
// The 2 channels, as in large: 318 tall, the line at y = 163 of the widget.
const channels = (ctx, v, own = true) => VStack({ align: "leading", spacing: 0, height: 318, ...LEFT },
  ZStack({ align: "topTrailing", height: 60, ...LEFT }, HStack({ height: 60, ...LEFT }, head(ctx, v, 0)), own ? HStack({ width: 140 }, status(ctx, v, "trailing", 15)) : null), Spacer({ minLength: 0, height: 8 }), linked(ctx, v, 0),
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
        const words = VStack({ align: "leading", spacing: 4, height: 58, ...LEFT }, line(SIDES[side].name), keyed(side) ? loadKey(pending) : [
          t(tap && g != null ? total + "  " + plus(ctx, g) : total, 15, "bold", { contentTransition: "numericText", accentable: true, ...LEFT }),
          tap && ready ? (side ? Text({ date: Math.min(...s.got), style: "relative" }, { font: 13, color: MUTED, lineLimit: 1, ...LEFT }) : line(v.caption))
            : line(g == null ? v.caption : plus(ctx, g) + " in " + v.time, { color: g > 0 ? ACCENT : GRAY, contentTransition: "numericText" })]);
        return ZStack({ align: "bottomTrailing", height: 58, ...LEFT }, words, side === 0 && (tap || pending) ? null : photo(side, 34)); };
      return root(block(20, 81, W - 40, 1, NET),
        VStack({ align: "leading", spacing: 6, padding: 20, ...FULL }, half(0), half(1)),
        tap && ready && !pending ? HStack({ padding: { top: 33, trailing: 20 }, ...FULL, frameAlign: "topTrailing" }, refreshKey()) : null);
    }
    if (f === "medium") {
      // Dream Pickleball at the left, so that Refresh has the top right corner. The rows of both sides share their lines.
      const left = W - 40 - 136 - 24, net = 20 + left + 11;
      const column = (side, width, count, gain, top) => VStack({ align: "leading", spacing: 0, width, height: 122 }, top, Spacer({ minLength: 0 }), HStack({ spacing: 6, height: 24, ...LEFT }, photo(side, 24), t(SIDES[side].name, 13, "semibold", LEFT)),
        rows(side, i => Link(ACCOUNTS[i].url, rowOf(ctx, v, i, 13, 32, count, gain))));
      return root(block(net, 20, 1, H - 40, NET),
        HStack({ align: "top", spacing: 24, padding: 20, ...FULL }, column(1, left, 48, 34, null), column(0, 136, 46, 34, status(ctx, v, "leading"))));
    }
    const wide = f === "extraWide", w = wide ? W / 2 : W;
    return root(block(20, 163, w - 40, 1, NET),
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
