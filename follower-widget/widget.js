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
const HOUR = 3600000, EVERY = 30;
const PERIODS = { "24 hours": 24, "7 days": 168, "30 days": 720 };

// Side 0 is black on white, side 1 white on black.
const GROUND = "#000000", INK = "#FFFFFF", GRAY = "#FFFFFFB8", MUTED = "#FFFFFF9E";
const LOOK = [{ ground: "#FFFFFF", ink: "#000000", gray: "#000000B8", muted: "#000000A3" }, { ground: GROUND, ink: INK, gray: GRAY, muted: MUTED }];
const FULL = { maxWidth: "infinity", maxHeight: "infinity" }, LEFT = { maxWidth: "infinity", frameAlign: "leading" };
const t = (s, font, weight = "regular", o = {}) => Text(String(s), { font, weight, color: INK, lineLimit: 1, ...o });

// The 2 profile photos, traced into flat shapes (0 to 1000 in each direction, "|" between outlines).
// A widget with a connector cannot load pictures from the web. A new photo needs a new trace.
const outline = text => text.split("|").flatMap(part => { const v = part.split(" ").map(x => x / 1000), d = []; for (let i = 0; i < v.length; i += 2) d.push([i ? "L" : "M", v[i], v[i + 1]]); return [...d, ["Z"]]; });
const HEAD = outline("423 56 380 73 365 73 336 92 322 92 296 137 260 160 260 178 230 220 217 262 217 318 225 368 235 397 266 451 283 501 303 535 304 551 297 580 281 607 165 725 144 756 163 769 263 815 439 920 494 939 550 947 577 946 594 938 593 920 572 870 524 789 526 761 587 670 610 670 668 687 690 685 706 673 714 652 712 621 726 592 701 544 702 502 719 473 754 455 763 432 759 398 789 382 792 362 752 316 724 296 725 276 719 251 667 168 670 160 685 158 688 152 680 129 645 97 626 94 618 83 528 61 481 53 452 58");
const PINK = [outline("632 920 597 968 594 999 515 999 551 952 597 938 582 876 629 894|368 908 360 924 342 938 283 955 272 972 275 999 223 999 204 955 209 930 228 918 275 916 302 904 310 877 300 844 352 875|567 764 580 780 577 795 553 825 527 773 537 751|594 676 592 703 601 720 661 742 652 796 658 821 747 841 751 859 736 910 743 936 801 941 882 923 914 935 924 956 925 999 851 999 838 981 816 975 717 981 674 966 669 946 699 878 680 860 633 853 609 839 606 814 627 766 615 751 562 725 580 679|208 679 187 682 170 695 166 719 141 754 158 772 153 783 130 787 84 772 53 774 39 807 32 858 0 871 0 730 34 711 90 737 114 737 131 721 143 658 158 639 227 657|769 618 788 669 807 681 831 678 874 654 897 656 927 726 947 734 999 704 999 746 936 784 904 792 886 768 874 705 847 702 797 724 775 722 763 708 757 663 737 646 719 644 715 626|281 604 247 637 255 595 268 584 284 586|295 562 251 553 222 603 206 614 150 589 133 593 120 609 103 659 86 678 69 677 21 644 0 641 0 580 44 617 64 622 83 612 110 554 129 542 187 572 208 568 249 522 300 544|999 538 978 531 951 495 932 484 911 490 879 531 856 546 839 541 799 500 784 501 740 534 722 532 703 510 709 496 734 504 752 499 792 464 811 469 844 499 867 499 905 445 925 429 999 472|23 302 39 351 60 378 83 379 149 347 164 355 193 405 232 402 241 420 192 448 171 433 147 395 129 392 66 436 45 435 27 413 11 373 0 366 0 290"), outline("59 176 84 182 94 202 96 256 113 273 185 260 209 265 220 363 205 361 190 313 170 298 151 299 102 322 77 318 62 292 56 243 31 227 0 235 0 188|999 118 988 124 976 155 976 250 964 280 938 286 895 270 874 271 858 289 853 335 839 358 818 364 792 353 761 318 807 324 822 315 833 243 842 228 874 225 914 237 938 220 946 184 943 81 956 60 999 45|805 62 802 83 774 103 716 110 712 138 728 199 721 211 702 218 684 188 690 158 685 132 659 97 685 75 730 70 746 57 749 30 734 0 781 0|674 33 612 59 598 74 542 61 553 45 601 21 613 0 679 0|404 59 344 77 378 32 384 0 458 0|289 0 310 30 281 99 296 125 293 137 262 153 236 141 228 118 249 73 239 42 226 35 154 31 134 16 131 0")], BLUE = [outline("445 977 431 999 351 999 368 971 418 949 438 924 489 943|251 856 244 867 217 878 158 879 144 888 141 917 153 970 138 999 0 999 0 941 70 938 91 918 88 855 100 833 193 833 209 795 246 810|668 689 719 681 728 702 728 742 745 762 833 754 845 773 844 835 857 847 894 845 977 800 999 797 999 932 990 926 977 876 955 861 828 900 803 892 796 876 798 801 786 794 705 792 693 776 699 718 682 705 640 702 622 680|789 539 806 551 828 588 847 593 906 549 931 546 971 602 999 605 999 663 978 669 956 664 920 597 897 599 826 638 811 626 789 583 769 579 732 592 723 574|48 500 67 496 124 442 141 446 186 489 199 487 240 457 260 455 278 495 237 489 208 522 188 532 120 491 66 556 45 558 0 520 0 451|999 406 975 404 918 371 897 388 861 450 839 450 803 426 767 426 761 397 789 385 835 412 851 408 868 387 882 337 900 322 919 324 963 347 999 334|892 48 906 137 901 170 879 180 809 182 798 199 800 258 792 278 769 285 731 278 724 255 759 248 769 230 760 164 764 147 831 141 857 124 856 77 834 0 906 0|536 0 612 0 601 20 536 60 484 48|49 0 61 42 83 73 152 74 179 86 188 111 177 138 178 174 202 190 245 185 234 211 179 225 147 225 134 205 141 158 126 127 92 120 39 128 22 120 0 82 0 0")];
const MOON = outline("531 81 585 91 637 106 716 144 749 167 781 194 810 224 834 255 876 327 898 390 909 442 914 490 910 553 891 632 874 676 856 710 810 775 778 807 746 834 685 873 626 897 565 913 530 918 459 918 427 914 369 900 330 885 289 865 240 831 242 828 316 840 358 840 446 825 438 838 438 843 442 849 456 856 474 856 493 853 511 844 521 834 517 822 502 815 482 815 478 811 544 771 568 751 605 711 641 656 658 618 667 588 677 539 678 461 665 401 650 359 624 312 602 282 568 246 533 219 500 198 469 183 424 167 380 159 297 159 253 168 244 167 246 162 275 143 344 109 410 89 458 81|721 796 688 810 664 828 659 835 660 841 671 844 699 833 725 814 731 805 730 799|717 647 702 650 687 658 672 672 661 688 656 708 658 723 666 732 686 734 693 732 720 713 731 696 739 678 738 661 731 652|864 568 856 574 841 600 836 617 836 631 842 642 854 638 873 615 880 591 881 577 873 567|720 419 708 430 699 447 698 471 703 487 714 500 729 509 750 510 766 504 782 488 787 475 788 455 782 438 770 424 758 416 740 412|775 260 775 272 789 298 810 318 827 324 835 322 839 315 839 309 824 280 805 261 791 254 780 254|580 228 583 245 590 256 609 273 623 280 650 285 664 280 673 272 675 261 670 245 645 220 628 212 608 208 592 214 584 220|546 130 551 135 582 146 615 147 624 141 616 129 594 121 554 118 545 124");
const shape = (d, size, fill) => Path({ d, fill, width: size, height: size });
const LIME = "#D7EC2C";
const photo = (side, size) => ZStack({ width: size, height: size, clip: "circle", label: side ? "Dream Pickleball" : "NonnyChonger" }, Circle({ fill: side ? "#383844" : "#16EC12", width: size, height: size }),
  side ? shape(MOON, size, LIME) : [PINK.map(d => shape(d, size, "#E944CB")), BLUE.map(d => shape(d, size, "#3A42DE")), shape(HEAD, size, "#000000")]);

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

// Videos and comments. A run has 8 calls and 2 go to the followers, so each run reads 1 group of accounts, in turn.
// s.v has a list of videos for each account, s.p the newest Facebook posts of any kind (memes get comments too), s.c the comments.
const ask = async (tool, input) => { try { return (await connector.call(tool, input)).data; } catch (e) { console.log(tool + ": " + e.message); return null; } };
const userOf = i => SIDES[ACCOUNTS[i].side].input.profileUsername;
const when = x => { const n = typeof x === "number" ? (x < 1e12 ? x * 1000 : x) : Date.parse(String(x ?? "").replace(/\+0000$/, "Z")); return Number.isFinite(n) ? n : null; };
const clean = x => String(x ?? "").replace(/#[^\s#]+/g, "").replace(/\s+/g, " ").trim();
const safe = (i, url) => { const u = String(url ?? "").split("?utm_")[0], host = ACCOUNTS[i].url.split("/").slice(0, 3).join("/") + "/"; return u.startsWith(host) ? u : ACCOUNTS[i].url; };
const listVideos = async (s, i) => {
  const key = ACCOUNTS[i].key, d = await ask("get_media", { user: userOf(i), platform: key, limit: key === "tiktok" ? 3 : key === "youtube" ? 8 : 12 });
  if (!Array.isArray(d?.media)) return;
  const item = m => { const old = s.v[i].find(x => x.id === m.id); return { id: String(m.id), x: clean(m.caption).slice(0, 200), at: when(m.timestamp), u: safe(i, m.permalink), n: old?.n ?? null, c: old?.c ?? 0 }; };
  s.v[i] = d.media.filter(m => m?.id && m.media_type === "VIDEO").slice(0, key === "youtube" ? 8 : 3).map(item);
  if (key === "facebook") s.p = d.media.filter(m => m?.id).slice(0, 8).map(m => ({ id: String(m.id), u: safe(i, m.permalink) }));
};
const count = x => { const n = Number(x); return x != null && Number.isFinite(n) ? n : null; };
const youtubeViews = async s => {
  const all = [...s.v[1], ...s.v[3]];
  if (!all.length) return;
  const d = await ask("youtube_read", { action: "videos", user: "DreamPickleball", params: { ids: all.map(x => x.id).join(","), parts: "statistics" } });
  for (const y of Array.isArray(d?.items) ? d.items : []) { const x = all.find(o => o.id === y?.id); if (x) { x.n = count(y.statistics?.viewCount) ?? x.n; x.c = count(y.statistics?.commentCount) ?? x.c; } }
};
const postViews = async (s, i) => Promise.all(s.v[i].slice(0, 3).map(async x => {
  const m = (await ask("get_post_analytics", { platformPostId: x.id, platform: ACCOUNTS[i].key, user: userOf(i) }))?.platforms?.[ACCOUNTS[i].key]?.post_metrics;
  if (m) { x.n = count(m.views) ?? x.n; x.c = count(m.comments) ?? x.c; }
}));
const readComments = async (s, i, post) => {
  if (!post) return;
  const d = await ask("get_post_comments", { user: userOf(i), platform: ACCOUNTS[i].key, postId: post.id, limit: 5 });
  if (!Array.isArray(d?.comments)) return;
  const fresh = d.comments.map(c => { const a = c?.author ?? c?.from ?? c?.username ?? c?.user;
    return { a: i, id: String(c?.id ?? ""), x: String(c?.text ?? c?.message ?? "").replace(/\s+/g, " ").trim().slice(0, 120), by: String((typeof a === "object" ? a?.name ?? a?.username : a) ?? "").replace(/^@/, "").slice(0, 24), at: when(c?.published_at ?? c?.timestamp ?? c?.created_time ?? c?.created_at ?? c?.create_time), u: post.u }; }).filter(c => c.id && c.x);
  s.c = [...fresh, ...s.c.filter(c => !fresh.some(f => f.id === c.id))].sort((a, b) => (b.at ?? 0) - (a.at ?? 0)).slice(0, 12);
};
const talked = list => list.find(x => x.c > 0);
const feed = async s => {
  const job = s.job;
  s.job = job % 4 + 1;
  if (job === 0) { await Promise.all([0, 1, 2, 3, 4].map(i => listVideos(s, i))); await youtubeViews(s); }
  if (job === 1) { await postViews(s, 0); await postViews(s, 4); }
  if (job === 2) { await listVideos(s, 2); await postViews(s, 2); const n = s.p.length || 1; await Promise.all([0, 1].map(k => readComments(s, 2, s.p[(s.look + k) % n]))); s.look = (s.look + 2) % n; }
  if (job === 3) { await Promise.all([listVideos(s, 1), listVideos(s, 3)]); await youtubeViews(s); await Promise.all([1, 3].map(i => readComments(s, i, talked(s.v[i])))); }
  if (job === 4) { await Promise.all([listVideos(s, 0), listVideos(s, 4)]); await Promise.all([0, 4].map(i => readComments(s, i, talked(s.v[i])))); }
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
const gainText = (ctx, n, font, side, o = {}) => t(plus(ctx, n), font, n > 0 ? "semibold" : "regular", { color: n > 0 ? LOOK[side].ink : LOOK[side].muted, monospacedDigit: true, contentTransition: "numericText", ...o });

const refreshKey = (side = 0) => Button({ action: "refresh" }, Icon("arrow-clockwise", { label: "Refresh", font: 17, color: LOOK[side].gray, width: 32, height: 32, frameAlign: "trailing" }));
const loadKey = (pending, side = 0) => Button({ action: "refresh" }, t(pending ? "Tap again" : "Load", 13, "semibold", { color: LOOK[side].ground, width: 88, height: 32, background: LOOK[side].ink, clip: "capsule" }));
// 32 tall in each state: what the gains cover (if no chip says it), the age if the data is old, and Refresh.
const status = (ctx, v, align, caption = true) => {
  const s = ctx.state, pending = s.tapUntil > ctx.now, ready = s.got.every(Boolean), tap = !!s.byTap;
  if (pending || (tap && !ready)) return HStack({ height: 32, maxWidth: "infinity", frameAlign: align }, loadKey(pending));
  const oldest = Math.min(...s.got.filter(Boolean)), age = ready && (tap || ctx.now - oldest > 2 * EVERY * 60000);
  const side = { textAlign: align, maxWidth: "infinity", frameAlign: align };
  return HStack({ height: 32, spacing: 0, maxWidth: "infinity" },
    VStack({ align, spacing: 0, maxWidth: "infinity", frameAlign: align }, caption ? t(v.caption, 13, "regular", { color: LOOK[0].gray, ...side }) : null, age ? Text({ date: oldest, style: "relative" }, { font: 13, color: LOOK[0].muted, lineLimit: 1, ...side }) : null),
    refreshKey());
};
const rowOf = (ctx, v, i, font, height, wCount, wGain) => { const side = ACCOUNTS[i].side; return HStack({ height, spacing: 0, ...LEFT },
  t(ACCOUNTS[i].name, font, "regular", { color: LOOK[side].gray, ...LEFT }),
  t(num(ctx, ctx.state.n[i]), font, "semibold", { color: LOOK[side].ink, monospacedDigit: true, contentTransition: "numericText", width: wCount, frameAlign: "trailing" }),
  gainText(ctx, v.gain[i], font, side, { width: wGain, frameAlign: "trailing", minScale: 0.7 })); };
const rows = (side, make) => ACCOUNTS.map((a, i) => (a.side === side ? make(i) : null));

// Large and up: 1 poster for each channel. Its logo is drawn big, and each count stands right under its platform.
const chip = (ctx, v, side) => { const g = v.sum(v.gain, side), L = LOOK[side];
  return t(g == null ? v.caption : plus(ctx, g) + " · " + v.time.replace(" ", ""), 13, "semibold", { color: L.ground, background: L.ink, cornerRadius: 8, height: 24, padding: { horizontal: 8 }, contentTransition: "numericText" }); };
// All panels share 1 grid: 20 at the sides, 3 equal columns, and TikTok, YouTube, Facebook always in this order.
const COLUMNS = [[0, 1], [4, 3, 2]];
const mark = side => ZStack({ width: 28, height: 28, clip: "circle", label: side ? "Dream Pickleball" : "NonnyChonger" }, Circle({ fill: side ? "#383844" : "#16EC12", width: 28, height: 28 }), side ? shape(MOON, 28, LIME) : shape(HEAD, 28, "#000000"));
const ago = (ctx, at) => { if (!at) return ""; const m = Math.max(1, Math.round((ctx.now - at) / 60000)); return m < 60 ? m + "m" : m < 48 * 60 ? Math.round(m / 60) + "h" : Math.round(m / 1440) + "d"; };
const row2 = (ctx, i, url, title, meta, height, end, lines = height > 60 ? 2 : 1) => Link(url, HStack({ spacing: 12, height, maxWidth: "infinity" }, mark(ACCOUNTS[i].side),
  VStack({ align: "leading", spacing: 4, ...LEFT }, t(title, 13, "semibold", { ...LEFT, lineLimit: lines }), t(meta.filter(Boolean).join(" · "), 13, "regular", { color: GRAY, ...LEFT })), end));
const videoRows = (ctx, height) => ctx.state.v.flatMap((list, i) => list.slice(0, 3).map(x => ({ ...x, i }))).sort((a, b) => (b.at ?? 0) - (a.at ?? 0)).map(x =>
  row2(ctx, x.i, x.u, x.x || "Untitled", [ACCOUNTS[x.i].name, ago(ctx, x.at)], height, VStack({ align: "trailing", spacing: 4, width: 56 }, t(num(ctx, x.n), 13, "bold", { monospacedDigit: true }), t("views", 13, "regular", { color: GRAY }))));
const commentRows = (ctx, height) => ctx.state.c.map(c => row2(ctx, c.a, c.u, c.x, [c.by, ACCOUNTS[c.a].name, ago(ctx, c.at)], height, null));
const TABS = { followers: ["Followers", "Followers, selected"], videos: ["Videos", "Videos, selected"], comments: ["Comments", "Comments, selected"] };
const tab = (to, on, o = {}) => Button({ action: "show", args: { to }, label: on ? TABS[to][1] : TABS[to][0] }, t(TABS[to][0], 13, on ? "bold" : "regular", { color: INK, background: on ? "#1E1E1E" : "#3A3A3A", height: 32, clip: "capsule", border: on ? { color: INK, width: 2 } : undefined, ...o }));
// The rows fill the room: h is the height for the header and n rows.
const feedList = (ctx, what, h, n, top, ...head) => { const rows = (what === "videos" ? videoRows : commentRows)(ctx, Math.floor((h - top) / n));
  return rows.length ? List({ id: what, spacing: 0 }, Header({ height: top }, ...head), rows) : VStack({ spacing: 0, align: "leading", ...FULL }, HStack({ height: top, spacing: 8 }, ...head), VStack({ ...FULL }, t(what === "videos" ? "No videos yet" : "No comments yet", 15, "regular", { color: GRAY }))); };
const poster = (ctx, v, side, w, h, [top, under, over], art) => { const L = LOOK[side];
  return ZStack({ align: "topLeading", width: w, height: h, frameAlign: "topLeading", background: L.ground },
    ZStack({ width: art.size, height: art.size, offset: { x: art.x, y: art.y } }, side ? shape(MOON, art.size, LIME) : photo(0, art.size)),
    VStack({ align: "leading", spacing: 0, padding: { top, leading: 20 }, height: h, width: w, frameAlign: "topLeading" },
      HStack({ spacing: 8, height: 24 }, t(SIDES[side].name, 15, "semibold", { color: L.ink }), chip(ctx, v, side)),
      Spacer({ minLength: 0, height: under }),
      t(num(ctx, v.sum(ctx.state.n, side)), 34, "bold", { color: L.ink, height: 42, contentTransition: "numericText", accentable: true }),
      Spacer({ minLength: 0, height: over }),
      HStack({ spacing: 0 }, COLUMNS[side].map(i => Link(ACCOUNTS[i].url, VStack({ align: "leading", spacing: 6, width: (w - 40) / 3, height: 42, frameAlign: "leading" },
        t(ACCOUNTS[i].name, 15, "regular", { color: L.gray }), HStack({ spacing: 4 }, t(num(ctx, ctx.state.n[i]), 15, "bold", { color: L.ink, contentTransition: "numericText", fixedSize: true }), gainText(ctx, v.gain[i], 15, side, { minScale: 0.7, ...(v.gain[i] > 0 ? { weight: "bold" } : {}) }))))))));
};
widget = {
  layout: 2,
  initialState: { n: [null, null, null, null, null], got: [0, 0], log: [], turn: 0, byTap: null, tapInput: null, tapUntil: 0, v: [[], [], [], [], []], p: [], c: [], job: 0, look: 0, page: "followers", feed: "videos" },
  settings: { timePeriod: { title: "Time period", type: "list", choices: ["24 hours", "7 days", "30 days"], default: "24 hours" } },
  refreshMinutes: EVERY,
  leftOut: { small: ["refresh", "show"], medium: ["show"] },
  async load(ctx) {
    const s = ctx.state, first = s.byTap ? s.turn : 0;
    const r = await read(ctx, "get_analytics", SIDES[first].input);
    if (!r) return;
    take(s, first, r, ctx.now);
    s.turn = 1 - first;
    // The second channel goes along, unless each read needs its own tap. If it fails, its last counts stay.
    if (!s.byTap) try { take(s, 1 - first, await connector.call("get_analytics", SIDES[1 - first].input), ctx.now); } catch (e) { console.log(e.message); }
    keepLog(s, ctx.now);
    if (!s.byTap) await feed(s);
  },
  timeline(ctx) {
    const s = ctx.state, oldest = Math.min(...s.got);
    return [s.tapUntil, oldest ? oldest + 2 * EVERY * 60000 + 1000 : 0].filter(at => at > ctx.now).sort((a, b) => a - b).map(at => ({ at, state: {} }));
  },
  actions: { async refresh(ctx) { ctx.isTap = true; return widget.load(ctx); },
    async show(ctx, args) { ctx.state[ctx.family === "large" ? "page" : "feed"] = args.to; } },
  render(ctx) {
    const v = view(ctx), f = ctx.family, W = ctx.width, H = ctx.height, s = ctx.state;
    const root = (...kids) => ZStack({ align: "topLeading", containerBackground: { linear: [GROUND, GROUND] }, tint: INK, color: INK, fullBleed: true, padding: 0, ...FULL }, kids);
    const block = (x, y, w, h, fill) => Rectangle({ fill, width: w, height: h, offset: { x, y } });
    if (f === "small") {
      const pending = s.tapUntil > ctx.now, tap = !!s.byTap, ready = s.got.every(Boolean), keyed = side => side === 0 && (pending || (tap && !ready));
      const line = (text, o) => t(text, 13, "regular", { color: GRAY, ...LEFT, ...o });
      const half = side => { const total = num(ctx, v.sum(s.n, side)), g = v.sum(v.gain, side);
        const words = VStack({ align: "leading", spacing: 4, height: 58, ...LEFT }, line(SIDES[side].name, { color: LOOK[1].gray }), keyed(side) ? loadKey(pending, 1) : [
          t(tap && g != null ? total + "  " + plus(ctx, g) : total, 15, "bold", { color: LOOK[1].ink, contentTransition: "numericText", accentable: true, ...LEFT }),
          tap && ready ? (side ? Text({ date: Math.min(...s.got), style: "relative" }, { font: 13, color: MUTED, lineLimit: 1, ...LEFT }) : line(v.caption, { color: LOOK[1].gray }))
            : line(g == null ? v.caption : plus(ctx, g) + " in " + v.time, { color: g > 0 ? LOOK[1].ink : LOOK[1].gray, contentTransition: "numericText" })]);
        return ZStack({ align: "bottomTrailing", height: 58, ...LEFT }, words, side === 0 && (tap || pending) ? null : photo(side, 34)); };
      return root(block(20, 81, W - 40, 1, "#FFFFFF40"),
        VStack({ align: "leading", spacing: 6, padding: 20, ...FULL }, half(0), half(1)),
        tap && ready && !pending ? HStack({ padding: { top: 33, trailing: 20 }, ...FULL, frameAlign: "topTrailing" }, refreshKey(1)) : null);
    }
    if (f === "medium") {
      // Dream Pickleball at the left, so that Refresh has the top right corner. The rows of both sides share their lines.
      const left = W - 40 - 136 - 24, net = 20 + left + 11;
      const column = (side, width, count, gain, top) => VStack({ align: "leading", spacing: 0, width, height: 122 }, top, Spacer({ minLength: 0 }), HStack({ spacing: 6, height: 24, ...LEFT }, photo(side, 24), t(SIDES[side].name, 13, "semibold", { color: LOOK[side].ink, ...LEFT })),
        rows(side, i => Link(ACCOUNTS[i].url, rowOf(ctx, v, i, 13, 32, count, gain))));
      return root(block(net, 0, W - net, H, LOOK[0].ground),
        HStack({ align: "top", spacing: 24, padding: 20, ...FULL }, column(1, left, 48, 34, null), column(0, 136, 46, 34, status(ctx, v, "leading"))));
    }
    const corner = HStack({ padding: { top: 16, trailing: 20 }, ...FULL, frameAlign: "topTrailing" }, HStack({ width: 100 }, status(ctx, v, "trailing", false)));
    // Each poster is 148 tall. The logo stands clear of Refresh and of the platform names.
    const wide = f === "extraWide", big = f === "large", P = 148, gaps = [14, 2, 8], foot = P - 16;
    const panel = (side, w) => poster(ctx, v, side, w, P, gaps, side ? { size: 76, x: w - 89, y: gaps[0] - 6 } : { size: 80, x: w - 100, y: foot - 80 });
    if (big) {
      const what = s.byTap || s.tapUntil > ctx.now ? "followers" : s.page, bar = HStack({ spacing: 8, maxWidth: "infinity" }, ["followers", "videos", "comments"].map(to => tab(to, what === to, { maxWidth: "infinity" })));
      const foot = VStack({ spacing: 0, padding: { bottom: 16, horizontal: 20 }, ...FULL, frameAlign: "bottom" }, bar);
      if (what === "followers") return root(VStack({ spacing: 0 }, panel(0, W), panel(1, W)), block(0, 2 * P, W, H - 2 * P, "#1E1E1E"), foot, corner);
      return root(block(0, 0, W, H, "#1E1E1E"), VStack({ spacing: 10, padding: { top: 12, horizontal: 20, bottom: 16 }, ...FULL },
        feedList(ctx, what, H - 70, 4, 32, t(what === "videos" ? "Recent videos" : "Recent comments", 15, "semibold", { minScale: 0.8, ...LEFT })), bar));
    }
    const top = wide ? P : 2 * P, what = s.feed;
    return root(VStack({ spacing: 0, align: "leading" }, wide ? HStack({ spacing: 0 }, panel(1, W / 2), panel(0, W / 2)) : [panel(0, W), panel(1, W)],
      VStack({ spacing: 0, width: W, height: H - top, padding: { top: 12, horizontal: 20, bottom: 14 }, background: "#1E1E1E" },
        feedList(ctx, what, H - top - 26, wide ? 3 : 4, 40, HStack({ spacing: 8, ...LEFT }, tab("videos", what === "videos", { width: 72 }), tab("comments", what === "comments", { width: 92 }))))), corner);
  },
  extraWide: ctx => widget.render(ctx),
  lockScreen: {
    circular: ctx => VStack({ spacing: 0 }, Icon("users", { font: 17, style: "fill", label: "Followers" }), t(ctx.state.got.some(Boolean) ? new Intl.NumberFormat(ctx.locale, { notation: "compact", maximumFractionDigits: 1 }).format(view(ctx).sum(ctx.state.n)) : "–", 15, "semibold", { color: undefined, minScale: 0.6 })),
    rectangular: ctx => { const v = view(ctx), row = (name, side) => HStack({ spacing: 4, ...LEFT }, Text(name, { font: 15, weight: "semibold", lineLimit: 1, ...LEFT }), Text(num(ctx, v.sum(ctx.state.n, side)), { font: 15, lineLimit: 1 }), Text(plus(ctx, v.sum(v.gain, side)), { font: 15, lineLimit: 1 }));
      return VStack({ align: "leading", spacing: 0, ...LEFT }, row("Nonny", 0), row("Dream", 1), Text(v.caption, { font: 15, color: "secondary", lineLimit: 1 })); },
    inline: ctx => { const v = view(ctx), all = v.sum(ctx.state.n), g = v.sum(v.gain); return Text(all == null ? "Followers" : num(ctx, all) + " followers" + (g ? " " + plus(ctx, g) : "")); },
  },
};
