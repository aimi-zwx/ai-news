"use strict";

const CATS = ["全部", "手机数码", "大模型", "芯片硬件", "开源工具", "行业动态"];
const HUE = {"大模型": [235, 285], "芯片硬件": [175, 215], "手机数码": [330, 15], "开源工具": [140, 185], "行业动态": [25, 50]};
const HOT_WORDS = ["大模型", "AI", "芯片", "开源", "智能体", "手机", "iPhone", "华为", "小米", "笔记本", "影像", "折叠屏", "多模态", "OpenAI", "DeepSeek", "英伟达"];
const GLYPH = {"大模型": "✦", "芯片硬件": "⚙", "手机数码": "▣", "开源工具": "</>", "行业动态": "◈"};

const $ = id => document.getElementById(id);
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
const safeUrl = u => /^https?:\/\//i.test(u || "") ? u : "";

const store = {
  get(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
};

const state = {day: null, cat: "全部", src: "全部", q: "", saved: false};
let days = [], GH = [], marks = store.get("ainews-marks", {}), reads = store.get("ainews-reads", {});
const cache = {};

async function getJSON(path) {
  const r = await fetch(path, {cache: "no-cache"});
  if (!r.ok) throw new Error(path + " " + r.status);
  return r.json();
}

async function loadDay(date) {
  if (!cache[date]) {
    try { cache[date] = await getJSON(`data/${date}.json`); }
    catch (e) { cache[date] = {date, digest: "", articles: []}; }
  }
  return cache[date];
}

const fmtDay = d => {
  const p = d.split("-");
  return {m: +p[1] + " 月", d: +p[2], w: "周" + "日一二三四五六"[new Date(d + "T00:00:00").getDay()]};
};

function cover(a, cls) {
  const c = HUE[a.category] ? a.category : "行业动态", id = a.id || a.title;
  let s = 0;
  for (let i = 0; i < id.length; i++) s += id.charCodeAt(i) * (i + 1);
  const r = k => { const x = Math.sin(s * 97 + k * 13.7) * 10000; return x - Math.floor(x); };
  const [h1, h2] = HUE[c];
  const span = ((h2 - h1 + 360) % 360) || 60;
  const hue = Math.round(h1 + r(0) * span) % 360;
  let dots = "";
  for (let i = 0; i < 7; i++) {
    dots += `<circle cx="${(20 + r(i) * 260).toFixed(1)}" cy="${(18 + r(i + 7) * 124).toFixed(1)}" r="${(2 + r(i + 3) * 4).toFixed(1)}" fill="hsla(${(hue + r(i + 5) * 50) | 0},70%,62%,0.4)"/>`;
  }
  const gid = "g" + s;
  return `<div class="cover ${cls}"><svg viewBox="0 0 300 160" preserveAspectRatio="xMidYMid slice" role="img" aria-label="${esc(a.category)}">
    <defs><linearGradient id="${gid}" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="hsl(${hue},62%,52%)"/><stop offset="1" stop-color="hsl(${(hue + 46) % 360},68%,38%)"/>
    </linearGradient></defs>
    <rect width="300" height="160" fill="url(#${gid})"/>${dots}
    <text x="150" y="98" text-anchor="middle" font-size="46" fill="rgba(255,255,255,0.92)">${GLYPH[c] || "◈"}</text>
  </svg></div>`;
}

function picture(a, cls) {
  const u = safeUrl(a.image);
  return u ? `<div class="cover ${cls}"><img src="${esc(u)}" alt="" loading="lazy" data-id="${esc(a.id)}"></div>` : cover(a, cls);
}

const star = a => `${marks[a.id] ? "★" : "☆"}`;
const when = a => (a.time || "").slice(11, 16);

function findArticle(id) {
  for (const d of Object.values(cache)) {
    const a = (d.articles || []).find(x => x.id === id);
    if (a) return a;
  }
  return marks[id] || null;
}

function toggleStar(id) {
  if (marks[id]) { delete marks[id]; }
  else {
    const a = findArticle(id);
    if (!a) return false;
    marks[id] = a;
  }
  store.set("ainews-marks", marks);
  return true;
}

async function pool() {
  if (state.saved) return Object.values(marks).sort((a, b) => (b.time || "").localeCompare(a.time || ""));
  if (state.q.trim()) {
    const all = await Promise.all(days.map(d => loadDay(d.date)));
    return all.flatMap(d => d.articles);
  }
  return state.day ? (await loadDay(state.day)).articles : [];
}

function hot(list) {
  const t = list.map(a => a.title + a.summary).join("");
  return HOT_WORDS.map(w => [w, t.split(w).length - 1]).filter(x => x[1] > 0)
    .sort((a, b) => b[1] - a[1]).slice(0, 6);
}

function ghHtml() {
  if (!GH.length) return "";
  const n = Math.floor(Date.parse(state.day + "T00:00:00Z") / 86400000);
  let h = '<section class="gh"><h2>今日 GitHub 推荐</h2><div class="ghgrid">';
  for (let k = 0; k < Math.min(3, GH.length); k++) {
    const p = GH[(n * 3 + k) % GH.length];
    h += `<a class="ghcard" href="https://github.com/${esc(p.name)}" target="_blank" rel="noopener">
      <span class="ghname">${esc(p.name)}</span><span class="ghtag">${esc(p.tag)}</span>
      <span class="ghdesc">${esc(p.desc)}</span></a>`;
  }
  return h + "</div></section>";
}

function hero(a) {
  const d = (a.time || "").slice(5, 10);
  return `<article class="card hero" data-reader="${esc(a.id)}">
    ${picture(a, "cover")}
    <div class="cbody">
      <h3 class="t${reads[a.id] ? " read" : ""}" data-read="${esc(a.id)}">${esc(a.title)}</h3>
      ${a.ai_summary ? `<p class="ai"><b>AI 摘要</b>${esc(a.ai_summary)}</p>` : `<p class="sum">${esc(a.summary)}</p>`}
      <div class="meta"><span class="tag">头条 · ${esc(a.category)}</span><span class="m">${esc(a.source)} ${when(a)} · ${d}</span><span class="grow"></span><a class="go" href="${esc(safeUrl(a.url))}" target="_blank" rel="noopener">原文 ↗</a><button class="save" data-id="${esc(a.id)}" title="收藏">${star(a)}</button></div>
    </div>
  </article>`;
}

function card(a) {
  const d = state.saved || state.q.trim() ? " · " + (a.time || "").slice(5, 10) : "";
  return `<article class="card" data-reader="${esc(a.id)}">
    ${picture(a, "cover")}
    <div class="cbody">
      <h3 class="t${reads[a.id] ? " read" : ""}" data-read="${esc(a.id)}">${esc(a.title)}</h3>
      ${a.ai_summary ? `<p class="ai"><b>AI 摘要</b>${esc(a.ai_summary)}</p>` : `<p class="sum">${esc(a.summary)}</p>`}
      <div class="meta"><span class="tag">${esc(a.category)}</span><span class="m">${esc(a.source)} ${when(a)}${d}</span><span class="grow"></span><a class="go" href="${esc(safeUrl(a.url))}" target="_blank" rel="noopener">原文 ↗</a><button class="save" data-id="${esc(a.id)}" title="收藏">${star(a)}</button></div>
    </div>
  </article>`;
}

/* ---- 页内阅读弹窗：展示整理后的内容，不再直接跳转原站 ---- */
function openReader(a) {
  const u = safeUrl(a.url);
  const body = (a.body && a.body.length > (a.summary || "").length) ? a.body : (a.summary || "");
  $("reader").innerHTML = `<div class="rback"></div><div class="rpanel" role="dialog" aria-modal="true">
    ${picture(a, "rcover")}
    <div class="rhead"><span class="tag">${esc(a.category)}</span><span class="m">${esc(a.source)} · ${esc(a.time || "")}</span><span class="grow"></span><button class="rclose" title="关闭">✕</button></div>
    <div class="rbody">
      <h2>${esc(a.title)}</h2>
      ${a.ai_summary ? `<div class="raibox"><b>AI 摘要</b><p>${esc(a.ai_summary)}</p></div>` : ""}
      <p class="rtext">${esc(body) || "（暂无正文摘要，请查看原文。）"}</p>
      ${!a.ai_summary ? `<p class="rhint">配置 AI 摘要后，这里会显示一段 40~70 字的中文总结（见仓库 README 的开启方法）。</p>` : ""}
    </div>
    <div class="rfoot">
      ${u ? `<a class="rlink" href="${esc(u)}" target="_blank" rel="noopener">查看原文 ↗</a>` : ""}
      <button class="save big" data-id="${esc(a.id)}">${marks[a.id] ? "★ 已收藏" : "☆ 收藏"}</button>
    </div>
  </div>`;
  $("reader").hidden = false;
  document.body.style.overflow = "hidden";
  if (!reads[a.id]) {
    reads[a.id] = 1;
    store.set("ainews-reads", reads);
    document.querySelectorAll(`.t[data-read="${a.id}"]`).forEach(n => n.classList.add("read"));
  }
}

function closeReader() {
  $("reader").hidden = true;
  $("reader").innerHTML = "";
  document.body.style.overflow = "";
}

let renderSeq = 0;

async function render() {
  const my = ++renderSeq;
  const base = await pool(), q = state.q.trim().toLowerCase();
  if (my !== renderSeq) return;

  const srcs = [...new Set(base.map(a => a.source))];
  $("src").innerHTML = '<option value="全部">全部来源</option>' + srcs.map(s => `<option${state.src === s ? " selected" : ""}>${esc(s)}</option>`).join("");
  if (state.src !== "全部" && !srcs.includes(state.src)) state.src = "全部";

  const bySrc = base.filter(a => state.src === "全部" || a.source === state.src);
  const nSaved = Object.keys(marks).length;
  $("cats").innerHTML = CATS.map(c => `<button class="chip${state.cat === c && !state.saved ? " on" : ""}" data-c="${esc(c)}">${esc(c)}<i>${c === "全部" ? bySrc.length : bySrc.filter(a => a.category === c).length}</i></button>`).join("")
    + `<button class="chip${state.saved ? " on" : ""}" data-saved="1">★ 收藏<i>${nSaved}</i></button>`;

  $("rail").innerHTML = days.map(d => {
    const f = fmtDay(d.date);
    return `<button class="day${state.day === d.date && !state.saved ? " on" : ""}" data-d="${esc(d.date)}"><b>${f.d}</b><span>${f.m} ${f.w} · ${d.count} 条</span></button>`;
  }).join("");

  let items = bySrc.filter(a => (state.cat === "全部" || a.category === state.cat) && (!q || (a.title + a.summary).toLowerCase().includes(q)));

  let title = state.saved ? "我的收藏" : q ? `搜索“${esc(state.q.trim())}”` : state.day ? (f => `${f.m} ${f.d} 日 ${f.w}`)(fmtDay(state.day)) : "暂无内容";
  let h = `<div class="sechead"><h2>${title}</h2><span>共 ${items.length} 条${state.cat !== "全部" ? "（" + esc(state.cat) + "）" : ""}</span></div>`;

  const plain = !state.saved && !q && state.cat === "全部" && state.src === "全部" && state.day;
  if (plain) {
    const day = await loadDay(state.day);
    if (my !== renderSeq) return;
    if (day.digest) h += `<p class="digest"><b>今日简报</b>${esc(day.digest)}</p>`;
    const hw = hot(base);
    if (hw.length) h += `<p class="hotrow">今日热词 ${hw.map(x => `<button class="hw" data-w="${esc(x[0])}">${esc(x[0])} ${x[1]}</button>`).join("")}</p>`;
    h += ghHtml();
  }

  if (!days.length) {
    h += '<p class="empty">还没有新闻数据。请先到 GitHub 的 Actions 页面手动运行一次“每日更新新闻”，等它跑完再刷新本页。</p>';
  } else if (!items.length) {
    h += `<p class="empty">${state.saved ? "还没有收藏。点新闻卡片右下角的星标，就会保存在这里。" : "没有符合条件的新闻。试试清空搜索词，或切换到“全部”分类和来源。"}</p>`;
  } else {
    if (plain) {
      // 头条优先从“手机数码 / 大模型”里挑，突出数码和 AI 内容
      let hi = items.findIndex(a => a.category === "手机数码" || a.category === "大模型");
      if (hi < 0) hi = 0;
      h += hero(items.splice(hi, 1)[0]);
    }
    h += `<div class="grid">${items.map(card).join("")}</div>`;
  }
  $("feed").innerHTML = h;
}

$("cats").addEventListener("click", e => {
  const b = e.target.closest(".chip");
  if (!b) return;
  if (b.dataset.saved) state.saved = !state.saved;
  else { state.cat = b.dataset.c; state.saved = false; }
  render();
});

$("rail").addEventListener("click", e => {
  const b = e.target.closest(".day");
  if (!b) return;
  state.day = b.dataset.d;
  state.saved = false;
  state.q = "";
  $("q").value = "";
  render();
});

$("src").addEventListener("change", e => { state.src = e.target.value; render(); });

let qTimer;
$("q").addEventListener("input", e => {
  clearTimeout(qTimer);
  qTimer = setTimeout(() => {
    state.q = e.target.value;
    if (state.q.trim()) state.saved = false;
    render();
  }, 200);
});

$("feed").addEventListener("click", e => {
  const w = e.target.closest(".hw");
  if (w) { state.q = w.dataset.w; state.saved = false; $("q").value = state.q; render(); return; }
  const s = e.target.closest(".save");
  if (s) { toggleStar(s.dataset.id); render(); return; }
  const c = e.target.closest("[data-reader]");
  if (c) { const a = findArticle(c.dataset.reader); if (a) openReader(a); }
});

/* 原文链接照常打开新标签页，同时标记已读 */
$("feed").addEventListener("click", e => {
  const g = e.target.closest("a.go");
  if (!g) return;
  const card = g.closest("[data-reader]");
  if (!card) return;
  const id = card.dataset.reader;
  reads[id] = 1;
  store.set("ainews-reads", reads);
  document.querySelectorAll(`.t[data-read="${id}"]`).forEach(n => n.classList.add("read"));
});

$("feed").addEventListener("error", e => {
  const img = e.target;
  if (img.tagName !== "IMG") return;
  const a = {id: img.dataset.id, category: (img.closest("article").querySelector(".tag") || {}).textContent.replace("头条 · ", "")};
  img.closest(".cover").outerHTML = cover(a, "cover");
}, true);

$("reader").addEventListener("click", e => {
  if (e.target.classList.contains("rback") || e.target.closest(".rclose")) { closeReader(); return; }
  const s = e.target.closest(".save");
  if (s) {
    toggleStar(s.dataset.id);
    s.textContent = marks[s.dataset.id] ? "★ 已收藏" : "☆ 收藏";
    render();
  }
});

document.addEventListener("keydown", e => { if (e.key === "Escape") closeReader(); });

$("theme").addEventListener("click", function () {
  const r = document.documentElement;
  const dark = r.dataset.theme === "dark" || (!r.dataset.theme && matchMedia("(prefers-color-scheme: dark)").matches);
  r.dataset.theme = dark ? "light" : "dark";
  this.textContent = dark ? "切换深色" : "切换浅色";
});

(async function init() {
  try { GH = await getJSON("data/github_pool.json"); } catch (e) {}
  try { days = (await getJSON("data/index.json")).days || []; } catch (e) {}
  state.day = days.length ? days[0].date : null;
  if (days.length) $("updated").textContent = "每天自动汇总中文科技媒体的 AI 与数码新闻 · 最近更新：" + days[0].date;
  render();
})();
