import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import sharp from "sharp";
import subsetFont from "subset-font";
import * as icons from "simple-icons";
import { ART, FONT } from "./art.mjs";

const dir = new URL("./", import.meta.url);
const cfg = JSON.parse(await readFile(new URL("config.json", dir), "utf8"));
const data = await readFile(new URL("data/github.json", dir), "utf8").then(JSON.parse).catch(() => null);
const fontFile = (w) => readFile(new URL(`../node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-${w}-normal.woff2`, dir));
const fonts = { 500: await fontFile(500), 700: await fontFile(700) };

const THEMES = {
  dark: {
    bg: "#101214", border: "#272B2F", text: "#F3F1EC", sub: "#9EA1A5", road: "#1A1D20",
    sq: ["#1C1F22", "#49330F", "#8A5C0F", "#D68C10", "#FFB52B", "#FFDD96"], glow: "#FFF6E0",
    r: "#F0524F", y: "#FFC83D", g: "#3FC574", off: "#2C3034",
  },
  light: {
    bg: "#FCFBF8", border: "#DEDAD0", text: "#1B1D20", sub: "#5F6368", road: "#EFECE4",
    sq: ["#ECE9E1", "#F9DFAE", "#F2BC5C", "#DE8D0A", "#A96200", "#6B3D00"], glow: "#FFE3A6",
    r: "#D93A37", y: "#E5A100", g: "#23965A", off: "#D5D1C7",
  },
};
const LOOP = 14;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const n = (v) => +v.toFixed(2);

// Text is recorded so each card embeds only the letters it uses.
let used;
const text = (x, y, s, { size = 22, w = 500, fill, anchor = "start", d } = {}) => {
  used[w] += s;
  return `<text x="${n(x)}" y="${n(y)}" font-size="${size}" font-weight="${w}" fill="${fill}" text-anchor="${anchor}"${anim("a", d)}>${esc(s)}</text>`;
};
const anim = (cls, d) => (d === undefined ? "" : ` class="${cls}" style="animation-delay:${n(d)}s"`);
const sq = (x, y, s, fill, d, cls = "p") => `<rect x="${n(x)}" y="${n(y)}" width="${n(s)}" height="${n(s)}" rx="${n(s * 0.2)}" fill="${fill}"${anim(cls, d)}/>`;
const wrap = (s, max) => s.split(" ").reduce((lines, word) => {
  const last = lines.at(-1);
  if (last !== undefined && `${last} ${word}`.length <= max) lines[lines.length - 1] = `${last} ${word}`;
  else lines.push(word);
  return lines;
}, []);

async function card(name, width, height, label, draw) {
  for (const [theme, t] of Object.entries(THEMES)) {
    used = { 500: "", 700: "" };
    const body = draw(t, theme);
    const faces = await Promise.all([500, 700].filter((w) => used[w]).map(async (w) => {
      const font = await subsetFont(fonts[w], used[w], { targetFormat: "woff2" });
      return `@font-face{font-family:J;font-weight:${w};src:url(data:font/woff2;base64,${font.toString("base64")}) format("woff2")}`;
    }));
    const css = `${faces.join("")}text{font-family:J,ui-monospace,monospace}
.a{animation:a ${LOOP}s infinite both}.p{transform-box:fill-box;transform-origin:center;animation:p ${LOOP}s infinite both}.t{animation:t ${LOOP}s infinite both}.s{opacity:0;animation:s ${LOOP}s infinite both}
@keyframes a{0%{opacity:0}2.5%,92%{opacity:1}95%,100%{opacity:0}}
@keyframes p{0%{opacity:0;transform:scale(0)}2%{opacity:1;transform:scale(1.15)}3%,92%{opacity:1;transform:none}95%,100%{opacity:0;transform:scale(0)}}
@keyframes t{0%{opacity:0;transform:translateY(-60px)}3%,92%{opacity:1;transform:none}95%,100%{opacity:0;transform:none}}
@keyframes s{0%{opacity:0}1.5%{opacity:.9}5%,100%{opacity:0}}`;
    const reduce = "@media (prefers-reduced-motion:reduce){*{animation:none!important}}";
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${esc(label)}"><style>${css}${extraCss}${reduce}</style><rect x="1" y="1" width="${width - 2}" height="${height - 2}" rx="18" fill="${t.bg}" stroke="${t.border}" stroke-width="2"/>${body}</svg>`;
    await writeFile(new URL(`cards/${name}-${theme}.svg`, dir), svg);
  }
  extraCss = "";
}
let extraCss = "";

const heading = (t, title, note, width) => {
  const marks = [1, 2, 3, 4].map((l, i) => sq(36 + (i % 2) * 14, 31 + (i >> 1) * 14, 11, t.sq[l])).join("");
  return marks + text(78, 52, title, { size: 26, w: 700, fill: t.text })
    + (note ? text(width - 36, 51, note, { size: 19, fill: t.sub, anchor: "end" }) : "");
};
const sample = (note) => (data ? note : "Sample data");
const art = (t, name, x, y, pitch, d0) => ART[name].flatMap((row, r) => [...row].map((c, i) => {
  const lit = c !== ".";
  const fill = lit ? (t[c] ?? t.sq[c]) : t.sq[0];
  return sq(x + i * pitch, y + r * pitch, pitch - 2, fill, lit ? d0 + (r + i) * 0.05 : undefined);
})).join("");
const tags = (t, list, x, y) => {
  let cx = x;
  return list.map((tag) => {
    const w = tag.length * 10.8 + 24;
    const out = `<rect x="${n(cx)}" y="${y}" width="${n(w)}" height="32" rx="7" fill="${t.sq[0]}"/>${text(cx + 12, y + 22, tag, { size: 18, fill: t.sub })}`;
    cx += w + 10;
    return out;
  }).join("");
};

// Portrait: shade 0 is background. Dark mode maps bright to bright, light mode maps dark to dark.
const GRID = 60;
async function portrait() {
  const { data: px } = await sharp(new URL("avatar.jpg", dir).pathname.replace(/^\/([A-Z]:)/i, "$1"))
    .extract({ left: cfg.avatarCrop.left, top: cfg.avatarCrop.top, width: cfg.avatarCrop.size, height: cfg.avatarCrop.size })
    .resize(GRID, GRID, { kernel: "lanczos3" }).sharpen({ sigma: 1, m1: 1.5, m2: 3 }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const cells = Array.from({ length: GRID * GRID }, (_, i) => {
    const [r, g, b] = px.subarray(i * 3, i * 3 + 3);
    return { l: 0.3 * r + 0.59 * g + 0.11 * b, bg: g >= r - 1 && 0.3 * r + 0.59 * g + 0.11 * b > 45 };
  });
  const lums = cells.filter((c) => !c.bg).map((c) => c.l).sort((a, b) => a - b);
  const lo = lums[Math.floor(lums.length * 0.03)], hi = lums[Math.floor(lums.length * 0.97)];
  return cells.map((c) => (c.bg ? null : Math.max(0, Math.min(1, (c.l - lo) / (hi - lo)))));
}
const mix = (a, b, k) => "#" + [1, 3, 5].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k).toString(16).padStart(2, "0")).join("");
// Cells sharing a shade and a diagonal become one path; the stroke rounds the corners.
const drawPortrait = (t, theme, cells, x0, y0, pitch) => {
  const ramp = theme === "dark" ? [t.sq[1], t.sq[2], mix(t.sq[2], t.sq[3], 0.5), t.sq[3], t.sq[4], mix(t.sq[4], t.sq[5], 0.5), t.sq[5]]
    : [t.sq[5], mix(t.sq[5], t.sq[4], 0.5), t.sq[4], t.sq[3], mix(t.sq[3], t.sq[2], 0.5), t.sq[2], t.sq[1]];
  const groups = new Map();
  cells.forEach((v, i) => {
    const c = i % GRID, r = Math.floor(i / GRID);
    const shade = v === null ? -1 : Math.min(6, Math.floor(v * 7));
    const key = `${shade}|${shade < 0 ? 0 : Math.floor((c + r) / 3)}`;
    groups.set(key, (groups.get(key) ?? "") + `M${n(x0 + c * pitch + 0.8)} ${n(y0 + r * pitch + 0.8)}h3.6v3.6h-3.6z`);
  });
  return [...groups].map(([key, d]) => {
    const [shade, diag] = key.split("|").map(Number);
    const fill = shade < 0 ? t.sq[0] : ramp[shade];
    return `<path d="${d}" fill="${fill}" stroke="${fill}" stroke-width="1.4" stroke-linejoin="round"${anim("a", shade < 0 ? undefined : 0.2 + diag * 0.05)}/>`;
  }).join("");
};

const signal = (t, x, y, s) => ["r", "y", "g"].map((c, i) => `${sq(x + i * (s + 6), y, s, t.off)}<rect class="l${c}" x="${x + i * (s + 6)}" y="${y}" width="${s}" height="${s}" rx="${n(s * 0.2)}" fill="${t[c]}"/>`).join("");
const signalCss = (greenAt) => `.lr{opacity:0;animation:lr ${LOOP}s infinite both}.ly{opacity:0;animation:ly ${LOOP}s infinite both}.lg{animation:lg ${LOOP}s infinite both}
@keyframes lr{0%,${greenAt - 7}%{opacity:1}${greenAt - 6}%,96%{opacity:0}97%,100%{opacity:1}}@keyframes ly{0%,${greenAt - 7}%{opacity:0}${greenAt - 6}%,${greenAt - 1}%{opacity:1}${greenAt}%,100%{opacity:0}}@keyframes lg{0%,${greenAt - 1}%{opacity:0}${greenAt}%,96%{opacity:1}97%,100%{opacity:0}}`;

await rm(new URL("cards/", dir), { recursive: true, force: true });
await mkdir(new URL("cards/", dir), { recursive: true });

// Header
const face = await portrait();
const CARS = [[3, 4], [2, 3], [5, 5], [2, 4], [3, 3]]; // [length in squares, shade]
extraCss = `.n{opacity:.4;animation:n ${LOOP}s infinite both}@keyframes n{0%,8%{opacity:1}20%,92%{opacity:.4}98%,100%{opacity:1}}` + signalCss(52) + CARS.map((_, i) => `.c${i}{animation:c${i} ${LOOP}s infinite both}@keyframes c${i}{0%{transform:translateX(-1240px);animation-timing-function:cubic-bezier(.2,.6,.3,1)}${28 + i * 3}%,${52 + i * 2}%{transform:none;animation-timing-function:cubic-bezier(.6,0,.8,.5)}${74 + i * 3}%,100%{transform:translateX(1300px)}}`).join("");
await card("header", 1280, 496, `${cfg.fullName}. ${cfg.role}. ${cfg.location}.`, (t, theme) => {
  const x0 = 444, y0 = 88, pitch = 18, cols = 44, rows = 9;
  const lit = new Map();
  let col = Math.floor((cols - ([...cfg.pixelName].reduce((w, c) => w + (c === " " ? 3 : 6), 0) - 1)) / 2);
  for (const ch of cfg.pixelName) {
    if (ch === " ") { col += 3; continue; }
    FONT[ch].forEach((row, r) => [...row].forEach((b, i) => b === "1" && lit.set(`${col + i},${r + 1}`, true)));
    col += 6;
  }
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  let grid = "";
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const x = x0 + c * pitch, y = y0 + r * pitch, v = rnd();
    grid += sq(x, y, 15, t.sq[0]);
    if (v > 0.6) grid += `<rect class="n" x="${x}" y="${y}" width="15" height="15" rx="3" fill="${t.sq[v > 0.88 ? 3 : v > 0.75 ? 2 : 1]}"/>`;
    if (lit.has(`${c},${r}`)) grid += sq(x, y, 15, t.sq[4], 1.3 + c * 0.035) + sq(x, y, 15, t.glow, 4 + c * 0.04 + r * 0.03, "s");
  }
  let lane = `<rect x="36" y="420" width="1208" height="48" rx="8" fill="${t.road}"/>`;
  for (let x = 52; x < 1090; x += 44) lane += `<rect x="${x}" y="442" width="20" height="4" rx="2" fill="${t.off}"/>`;
  lane += `<rect x="1106" y="424" width="5" height="40" rx="2" fill="${t.sub}"/>`;
  let nose = 1092;
  lane += `<clipPath id="k"><rect x="36" y="420" width="1090" height="48" rx="8"/></clipPath><g clip-path="url(#k)">` + CARS.map(([len, shade], i) => {
    let g = "";
    for (let a = 0; a < len; a++) for (let b = 0; b < 2; b++) g += sq(nose - (a + 1) * 15, 430 + b * 15, 13, a === 1 ? t.sq[2] : t.sq[shade]);
    nose -= len * 15 + 24;
    return `<g class="c${i}">${g}</g>`;
  }).join("") + "</g>" + signal(t, 1144, 432, 24);
  return drawPortrait(t, theme, face, 40, 36, 6) + text(x0, 62, `>_ @${cfg.username}`, { size: 22, fill: t.sub })
    + grid + text(x0, 298, cfg.fullName, { size: 32, w: 700, fill: t.text }) + text(x0, 336, cfg.role, { size: 23, fill: t.text })
    + text(x0, 372, cfg.tagline, { size: 23, fill: t.sub })
    + text(1236, 298, cfg.location, { size: 21, fill: t.sub, anchor: "end" }) + lane;
});

// Log
const shortHash = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return (h >>> 0).toString(16).padStart(8, "0").slice(0, 7); };
const log = cfg.log;
await card("log", 1280, 100 + log.length * 46, `Timeline: ${log.map((l) => `${l.date}, ${l.text}`).join("; ")}`, (t) => {
  const y = (i) => 112 + i * 46;
  return heading(t, "What I have been building", "$ git log --graph", 1280)
    + log.slice(1).map((_, i) => `<rect x="49" y="${y(i) + 7}" width="4" height="32" rx="2" fill="${t.sq[2]}"${anim("a", 0.45 + i * 0.22)}/>`).join("")
    + log.map((l, i) => sq(42, y(i) - 16, 18, i ? t.sq[3] : t.sq[5], 0.3 + i * 0.22)
      + text(84, y(i), shortHash(l.date + l.text), { size: 21, fill: t.sq[4], d: 0.35 + i * 0.22 })
      + text(196, y(i), l.text, { size: 21, fill: t.text, d: 0.4 + i * 0.22 })
      + (i ? "" : text(196 + (l.text.length + 1) * 12.6, y(i), "(HEAD -> main)", { size: 21, w: 700, fill: t.g, d: 0.5 }))
      + text(1244, y(i), l.date, { size: 20, fill: t.sub, anchor: "end", d: 0.45 + i * 0.22 })).join("");
});

// Stack
await card("stack", 1280, 362, `Tools: ${cfg.stack.map((s) => s[0]).join(", ")}`, (t) => heading(t, "Tools I work with", null, 1280)
  + cfg.stack.map(([label, slug], i) => {
    const icon = icons[`si${slug[0].toUpperCase()}${slug.slice(1)}`];
    if (!icon) throw new Error(`No logo for ${slug}`);
    const x = 36 + (i % 8) * 152, y = 82 + (i >> 3) * 130;
    return `<rect x="${x}" y="${y}" width="142" height="120" rx="14" fill="${t.sq[0]}"/><g${anim("p", 0.2 + i * 0.09)}><path transform="translate(${x + 49} ${y + 20}) scale(1.8333)" fill="${t.sq[4]}" d="${icon.path}"/>${text(x + 71, y + 98, label, { size: 19, fill: t.text, anchor: "middle" })}</g>`;
  }).join(""));

// Stats and languages
const stats = Object.entries(data?.stats ?? { Contribs: 40, "Active days": 12, Repos: 7, Languages: 6, Stars: 3 });
await card("stats", 630, 384, sample("") + stats.map(([k, v]) => `${k}: ${v}`).join(", "), (t) => heading(t, "GitHub stats", sample("public"), 630)
  + stats.map(([k, v], i) => {
    const x = 36 + i * 115, h = v ? Math.min(9, Math.max(1, Math.round(Math.log2(v + 1) * 1.35))) : 0;
    let g = "";
    for (let r = 0; r < 9; r++) for (let c = 0; c < 4; c++) {
      const px = x + 8 + c * 21, py = 310 - r * 21;
      g += sq(px, py, 18, t.sq[0]);
      if (r < h) g += sq(px, py, 18, t.sq[Math.min(4, 2 + Math.floor((r / h) * 3))], 0.2 + i * 0.18 + r * 0.09 + c * 0.02, "t");
    }
    return g + text(x + 48, 126, String(v), { size: 28, w: 700, fill: t.text, anchor: "middle", d: 1.1 + i * 0.18 })
      + text(x + 48, 358, k, { size: 16, fill: t.sub, anchor: "middle" });
  }).join(""));

const rawLangs = Object.entries(data?.languages ?? { Python: 40, JavaScript: 30, TypeScript: 20, "C++": 10 }).sort((a, b) => b[1] - a[1]);
const kept = rawLangs.slice(0, 5);
if (rawLangs.length > 5) kept.push(["Other", rawLangs.slice(5).reduce((s, l) => s + l[1], 0)]);
const sum = kept.reduce((s, l) => s + l[1], 0);
const share = kept.map(([name, v]) => ({ name, exact: (v / sum) * 100, pct: Math.floor((v / sum) * 100) }));
// Largest remainders make the squares add up to exactly 100.
[...share].sort((a, b) => b.exact % 1 - a.exact % 1).slice(0, 100 - share.reduce((s, l) => s + l.pct, 0)).forEach((l) => l.pct++);
await card("languages", 630, 384, sample("") + share.map((l) => `${l.name} ${l.pct}%`).join(", "), (t) => {
  const tones = [t.sq[4], t.sq[2], t.sq[5], t.sq[3], t.sub, t.off];
  const cells = share.flatMap((l, i) => Array(l.pct).fill(tones[i]));
  return heading(t, "Languages", sample("public repos"), 630)
    + cells.map((c, i) => sq(36 + (i % 10) * 27, 84 + Math.floor(i / 10) * 27, 23, t.sq[0]) + sq(36 + (i % 10) * 27, 84 + Math.floor(i / 10) * 27, 23, c, 0.2 + i * 0.018)).join("")
    + share.map((l, i) => sq(336, 98 + i * 42, 18, tones[i]) + text(366, 114 + i * 42, l.name, { size: 20, fill: t.text }) + text(594, 114 + i * 42, `${l.pct}%`, { size: 20, w: 700, fill: t.text, anchor: "end" })).join("");
});

// Contribution year
const fakeWeeks = () => Array.from({ length: 53 }, (_, w) => Array.from({ length: 7 }, (_, d) => ({ date: new Date(Date.UTC(2026, 0, 4 + w * 7 + d)).toISOString().slice(0, 10), weekday: d, count: (w * 5 + d * 3) % 7 === 0 ? 2 : 0, level: (w * 5 + d * 3) % 7 === 0 ? 2 : 0 })));
const weeks = data?.weeks ?? fakeWeeks();
const days = weeks.flat();
let run = [], longest = [];
for (const d of days) { run = d.count ? [...run, d.date] : []; if (run.length > longest.length) longest = run; }
let end = days.length - 1;
if (!days[end].count) end--; // today may not have a contribution yet
let current = 0;
while (end - current >= 0 && days[end - current].count) current++;
const nice = (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const plural = (v) => `${v} day${v === 1 ? "" : "s"}`;
const yearTotal = data?.yearTotal ?? days.reduce((s, d) => s + d.count, 0);
await card("streak", 1280, 262, `${sample("")}${yearTotal} contributions in the last year. Current streak ${plural(current)}, longest ${plural(longest.length)}.`, (t) => {
  let out = heading(t, "A year in squares", sample("last 12 months"), 1280), month = "", lastLabel = -9;
  weeks.forEach((week, w) => {
    const m = week[0].date.slice(0, 7);
    if (m !== month) {
      month = m;
      if (w - lastLabel > 2 && w < 51) { out += text(36 + w * 17, 94, new Date(`${week[0].date}T00:00:00Z`).toLocaleDateString("en", { month: "short", timeZone: "UTC" }), { size: 16, fill: t.sub }); lastLabel = w; }
    }
    for (const d of week) {
      const x = 36 + w * 17, y = 106 + d.weekday * 17;
      out += sq(x, y, 14, t.sq[0]);
      if (d.count) out += sq(x, y, 14, longest.includes(d.date) ? t.sq[5] : t.sq[Math.max(2, d.level)], longest.includes(d.date) ? 2.2 + longest.indexOf(d.date) * 0.15 : 0.2 + w * 0.03);
    }
  });
  const rows = [["Contributions", String(yearTotal)], ["Current streak", plural(current)], ["Longest streak", plural(longest.length)]];
  rows.forEach(([k, v], i) => { out += text(972, 124 + i * 42, k, { size: 20, fill: t.sub }) + text(1244, 124 + i * 42, v, { size: 24, w: 700, fill: t.text, anchor: "end" }); });
  if (longest.length) out += text(972, 238, longest.length > 1 ? `${nice(longest[0])} - ${nice(longest.at(-1))}`.replace(/ \d{4} -/, " -") : nice(longest[0]), { size: 17, fill: t.sub });
  return out;
});

// Projects
const f = cfg.featured;
await card("utcorbit", 1280, 330, `${f.name}: ${f.text} Built as ${f.tags.join(", ")}.`, (t) => {
  let out = text(40, 92, f.name, { size: 52, w: 700, fill: t.text });
  wrap(f.text, 44).forEach((l, i) => { out += text(40, 142 + i * 34, l, { size: 23, fill: t.sub }); });
  out += tags(t, f.tags, 40, 258);
  // A timetable week: [day, first period, length, shade]
  const blocks = [[0, 0, 3, 3], [0, 5, 2, 2], [1, 2, 3, 4], [2, 0, 2, 2], [2, 4, 3, 3], [3, 1, 3, 5], [4, 0, 3, 2], [4, 6, 2, 4], [5, 3, 3, 3]];
  const names = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  for (let d = 0; d < 7; d++) {
    const x = 722 + d * 75;
    out += text(x + 34, 48, names[d], { size: 17, fill: t.sub, anchor: "middle" });
    for (let r = 0; r < 8; r++) for (let c = 0; c < 3; c++) {
      const b = blocks.find((b) => b[0] === d && r >= b[1] && r < b[1] + b[2]);
      out += sq(x + c * 23, 62 + r * 30, 20, t.sq[0]);
      if (b) out += sq(x + c * 23, 62 + r * 30, 20, t.sq[b[3]], 0.3 + d * 0.22 + (r - b[1]) * 0.08 + c * 0.03);
    }
  }
  return out;
});
for (const p of cfg.projects) {
  await card(`project-${p.id}`, 630, 280, `${p.name}: ${p.text} ${p.tags.join(", ")}.${p.private ? " Private repository." : ""}`, (t) => {
    let out = art(t, p.art, 32, 36, 14, 0.2) + text(226, 62, p.name, { size: 27, w: 700, fill: t.text });
    wrap(p.text, 32).forEach((l, i) => { out += text(226, 98 + i * 28, l, { size: 19, fill: t.sub }); });
    return out + tags(t, p.tags, 32, 224) + text(598, 246, p.private ? "private" : "open repo", { size: 17, fill: p.private ? t.sub : t.sq[4], anchor: "end" });
  });
}

// Footer
extraCss = signalCss(26);
await card("footer", 1280, 128, "git push origin main. Everything up-to-date.", (t) => {
  let out = text(36, 48, "$ git push origin main", { size: 22, fill: t.text }) + text(1244, 48, "Everything up-to-date", { size: 22, w: 700, fill: t.g, anchor: "end", d: 3.6 });
  for (let i = 0; i < 58; i++) out += sq(36 + i * 19, 78, 16, t.sq[0]) + sq(36 + i * 19, 78, 16, t.sq[2 + Math.floor(i / 20)], 0.4 + i * 0.05);
  return out + signal(t, 1154, 74, 24);
});

// README
const img = (name, alt, width) => `<picture><source media="(prefers-color-scheme: dark)" srcset="profile/cards/${name}-dark.svg"><img src="profile/cards/${name}-light.svg" width="${width}" alt="${esc(alt)}"></picture>`;
const link = (url, html) => (url ? `<a href="${esc(url)}">${html}</a>` : html);
const full = (name, alt, url) => `<p align="center">${link(url, img(name, alt, "100%"))}</p>`;
const pairs = [];
for (let i = 0; i < cfg.projects.length; i += 2) pairs.push(`<p align="center">${cfg.projects.slice(i, i + 2).map((p) => link(p.url, img(`project-${p.id}`, `${p.name}: ${p.text}`, "49%"))).join("\n")}</p>`);
await writeFile(new URL("../README.md", dir), [
  "<!-- Written by profile/render.mjs. Edit profile/config.json instead. -->",
  full("header", `${cfg.fullName}. ${cfg.role}. ${cfg.location}.`),
  full("log", `Timeline: ${log.map((l) => `${l.date}, ${l.text}`).join("; ")}`),
  full("utcorbit", `${f.name}: ${f.text}`, f.url),
  ...pairs,
  full("stack", `Tools: ${cfg.stack.map((s) => s[0]).join(", ")}`),
  `<p align="center">${img("stats", stats.map(([k, v]) => `${k}: ${v}`).join(", "), "49%")}\n${img("languages", share.map((l) => `${l.name} ${l.pct}%`).join(", "), "49%")}</p>`,
  full("streak", `${yearTotal} contributions in the last year`),
  full("footer", "git push origin main. Everything up-to-date."),
].join("\n\n") + "\n");
console.log("Cards and README.md written", data ? "with real data" : "with sample data");
