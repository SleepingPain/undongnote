// 논문 작업실 화면. 틀 없이 순수 자바스크립트로 쓴다.
// 원고·이름·학교는 이 파일에 없다. 로그인한 뒤 서버에서만 받는다.
// 원고를 바꾸는 길은 '반영하기' 하나다(edit). AI 제안은 반영을 누르기 전까지 원고에 닿지 않는다.
"use strict";
(() => {
const API = window.API;
const TOKEN_KEY = window.API_IS_MOCK ? "un19.token.mock" : "un19.token";
const PREF_KEY = "un19.pref";
const ROLE = { prof: "교수", mj: "총연출" };
const MODEL = { claude: "Claude", gpt: "GPT" };

// ───────── 작은 도구 ─────────
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const PROPS = new Set(["value", "checked", "disabled", "hidden", "indeterminate"]);
function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "class") el.className = v;
    else if (PROPS.has(k)) el[k] = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  add(el, kids);
  return el;
}
function add(el, kids) {
  for (const c of [kids].flat(9)) if (c != null && c !== false && c !== "") el.append(c.nodeType ? c : document.createTextNode(String(c)));
  return el;
}
const ICON = {
  menu: "M4 7h16M4 12h16M4 17h16", close: "M6 6l12 12M18 6L6 18", chat: "M5 5h14v10H11l-4 4v-4H5z",
  lock: "M7 11V8a5 5 0 0 1 10 0v3M5.5 11h13v9h-13z", wide: "M9 6l6 6-6 6", narrow: "M15 6l-6 6 6 6",
};
function icon(name) {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("class", "ic"); s.setAttribute("aria-hidden", "true");
  const p = document.createElementNS("http://www.w3.org/2000/svg", "path"); p.setAttribute("d", ICON[name]); s.append(p);
  return s;
}
const btn = (label, onclick, cls = "", attrs = {}) => h("button", { type: "button", class: "btn " + cls, onclick, ...attrs }, label);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmt = (v) => { const d = new Date(v); return v && !isNaN(d) ? d.toLocaleString("ko-KR", { timeZone: "Asia/Seoul", month: "long", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }) : ""; };
const stamp = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Seoul" }).replaceAll("-", "");
const cut = (s, n) => { s = (s || "").replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n).trimEnd() + "…" : s; };
const plain = (t) => (t || "").replace(/\|?\s*:?-{3,}:?\s*(?=\|)/g, "").replace(/[*_`#]/g, "").replace(/\s*\|\s*/g, " ").replace(/\s+/g, " ").trim();
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch {} },
};
const say = (t) => { const l = $("#live"); l.textContent = ""; clearTimeout(say.tm); say.tm = setTimeout(() => (l.textContent = t), 30); };
function toast(msg, { ms = 4200, act, on } = {}) {
  const t = $("#toast");
  t.replaceChildren(h("span", {}, msg));
  if (act) t.append(h("button", { type: "button", onclick: () => { t.hidden = true; on(); } }, act));
  t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), act ? ms + 3000 : ms);
}
async function copy(text, done = "복사했습니다.") {
  try { await navigator.clipboard.writeText(text); }
  catch {
    const ta = h("textarea", { class: "sr", value: text }); (document.querySelector("dialog[open]") || document.body).append(ta); ta.select();
    let ok = false; try { ok = document.execCommand("copy"); } catch {} ta.remove();
    if (!ok) { toast("복사하지 못했습니다. 글자를 직접 골라 복사해 주세요."); return false; }
  }
  toast(done); return true;
}
function saveFile(name, text) {
  const a = h("a", { href: URL.createObjectURL(new Blob([text], { type: "text/markdown;charset=utf-8" })), download: name });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
// 안쪽을 다시 그려도 쓰던 칸의 초점과 커서를 지킨다
function swap(host, ...kids) {
  const a = document.activeElement; let keep = null;
  if (a && host.contains(a) && a.dataset.k) keep = { k: a.dataset.k, s: a.selectionStart, e: a.selectionEnd, t: a.scrollTop };
  host.replaceChildren(); add(host, kids);
  if (keep) {
    const n = host.querySelector(`[data-k="${CSS.escape(keep.k)}"]`);
    if (n) { n.focus({ preventScroll: true }); if (keep.s != null) try { n.setSelectionRange(keep.s, keep.e); } catch {} n.scrollTop = keep.t; }
  }
}
const grow = (ta, max = 560) => { ta.style.height = "auto"; ta.style.height = Math.min(max, ta.scrollHeight + 3) + "px"; };
const isSend = (e) => e.key === "Enter" && !e.shiftKey && !e.isComposing && e.keyCode !== 229; // 한글 조합 중 Enter 는 전송이 아니다
function seg(name, opts, value, on, label) {
  return h("div", { class: "seg", role: "radiogroup", "aria-label": label },
    opts.map(([v, l]) => h("label", {}, h("input", { type: "radio", name, value: v, checked: v === value, onchange: () => on(v), "data-k": name + v }), h("span", {}, l))));
}

// ───────── 서버와 말하기 ─────────
class ApiError extends Error { constructor(msg, status, body) { super(msg); this.status = status; this.body = body || {}; } }
const NOT_LOGOUT = new Set(["password", "newrecovery", "login", "recover", "invite", "signup"]);
async function post(op, body, signal) {
  const headers = { "content-type": "application/json" }, token = S.token;
  if (S.token) headers.authorization = "Bearer " + S.token;
  let r;
  try { r = await fetch(API, { method: "POST", headers, body: JSON.stringify({ op, ...body }), signal, cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer" }); }
  catch (e) { if (e.name === "AbortError") throw e; throw new ApiError("서버에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.", 0); }
  if (!r.ok) {
    const j = await r.json().catch(() => ({}));
    const err = new ApiError(j.error || "요청을 처리하지 못했습니다. 잠시 뒤 다시 해 주세요.", r.status, j);
    if (r.status === 401 && token && token === S.token && !NOT_LOGOUT.has(op)) expired();
    throw err;
  }
  return r;
}
const moved = () => new ApiError("로그인이 바뀌어 이 답은 버렸습니다.", 0); // 앞사람에게 갈 답이 다음 사람 화면에 나오지 않게 한다
async function api(op, body = {}) {
  const token = S.token, d = await (await post(op, body)).json();
  if (token !== S.token) throw moved();
  return d;
}
// AI 답은 한 줄에 하나씩 오는 JSON 이다. 마지막 done 줄을 돌려준다
async function aiCall(op, body, run, onDelta) {
  const ctl = (run.ctl = new AbortController()), token = S.token; let idle, slow = false;
  const beat = () => { clearTimeout(idle); idle = setTimeout(() => { slow = true; ctl.abort(); }, 75000); };
  try {
    beat();
    const r = await post(op, body, ctl.signal);
    const rd = r.body.getReader(), dec = new TextDecoder(); let buf = "", done = null;
    const line = (s) => {
      if (!s.trim()) return;
      let o; try { o = JSON.parse(s); } catch { return; }
      if (o.error) throw new ApiError(o.error, 500, o);
      if (o.d) onDelta(o.d);
      if (o.done) done = o;
    };
    for (;;) {
      const { value, done: end } = await rd.read();
      if (end) break;
      beat(); buf += dec.decode(value, { stream: true });
      let i; while ((i = buf.indexOf("\n")) >= 0) { const s = buf.slice(0, i); buf = buf.slice(i + 1); line(s); }
    }
    line(buf + dec.decode());
    if (token !== S.token) throw moved();
    if (!done) throw new ApiError("답이 중간에 끊겼습니다. 다시 시도해 주세요.", 0);
    return done;
  } catch (e) {
    if (slow) throw new ApiError("답이 오래 멈춰 있어 연결을 끊었습니다. 다시 시도해 주세요.", 0);
    if (run.stopped) throw Object.assign(new Error("멈췄습니다."), { stopped: true });
    if (e instanceof ApiError) throw e;
    throw new ApiError("답을 받다가 연결이 끊겼습니다. 다시 시도해 주세요.", 0);
  } finally { clearTimeout(idle); run.ctl = null; }
}
const stopRun = (run) => { run.stopped = true; run.ctl?.abort(); };

// ───────── 상태 ─────────
const S = { token: null, me: null, mjGate: null, meta: null, paras: new Map(), sec: {}, asks: [], route: "home", lastSec: "abs", sel: null, here: null, mut: 0, scroll: {}, byLink: false, late: false };
let W = freshWork(); // 쓰던 글. 장을 옮겨도, 다시 로그인해도 남는다(브라우저에 저장하지는 않는다)
function freshWork() { return { open: {}, edit: {}, imp: {}, rv: {}, ans: {}, send: null, owner: null }; }
const pref = Object.assign({ showChg: true, showDel: false, onlyChg: false, panel: true, model: "claude", imp: "claude", rv: "claude" }, (() => { try { return JSON.parse(store.get(PREF_KEY)) || {}; } catch { return {}; } })());
pref.onlyChg = false;
const savePref = () => store.set(PREF_KEY, JSON.stringify(pref));
const isMj = () => S.me?.id === "mj";
const who = (id) => (id === S.me?.id ? "나" : ROLE[id] || "처음 원고");
const aiName = (a) => (!a ? "직접 고침" : /claude/i.test(a) ? "Claude로 고도화" : /gpt/i.test(a) ? "GPT로 고도화" : a + "로 고도화");
const para = (id) => S.paras.get(id);
const isChg = (p) => !p.locked && p.orig != null && p.orig !== p.text;
const locked = (p) => p.locked === true;
const secMeta = (id) => S.meta?.sections.find((s) => s.id === id);
const secName = (id) => { const s = secMeta(id); return !s ? "" : /^\d+장$/.test(s.no) ? s.no + " " + s.title : /^부록/.test(s.no) ? s.no + ". " + s.title : s.title; };
const idsOf = (sec) => S.sec[sec] || [];
const chapters = () => { // 처음 읽는 순서: 본문 장, 덧붙임, 영문 초록
  const l = S.meta.sections.filter((s) => s.id !== "abs");
  const main = l.filter((s) => /^\d+장$/.test(s.no)), rest = l.filter((s) => !main.includes(s) && s.id !== "abs_en");
  return { main, rest: [...rest, ...l.filter((s) => s.id === "abs_en")] };
};
const wide = () => matchMedia("(min-width:1100px)").matches;
const newAsks = () => (isMj() ? S.asks.filter((a) => a.status === "done" && !a.seen_by_mj).length : S.asks.filter((a) => a.status === "open").length);

function takePara(p) {
  const old = para(p.id);
  if (old && p.rev < old.rev) return old;
  const n = { ...old, ...p };
  if (n.orig == null && old && !old.locked && n.rev > 0) n.orig = old.orig ?? (old.rev === 0 ? old.text : undefined);
  S.paras.set(n.id, n); return n;
}
async function refresh() {
  if (refresh.busy) return refresh.busy;
  refresh.busy = (async () => {
    for (let i = 0; i < 3; i++) { // 받는 사이 내가 무언가를 바꿨으면 그 답은 낡은 것이므로 다시 받는다
      const m = S.mut, d = await api("state");
      if (S.mut === m) return applyState(d);
    }
  })();
  const mine = refresh.busy; mine.catch(() => {}).finally(() => { if (refresh.busy === mine) refresh.busy = null; });
  return mine;
}
function applyState(d) {
  const first = !S.meta, before = S.paras, gate = S.me?.gate;
  const shape = JSON.stringify([S.meta, Object.values(S.sec)]);
  const asksBefore = JSON.stringify(S.asks);
  S.me = d.me; S.meta = d.meta; S.asks = d.asks || []; S.mjGate = d.mj_gate || null;
  if (W.owner && W.owner !== d.me.id) { W = freshWork(); resetPanel(); }
  W.owner = d.me.id;
  S.paras = new Map(); S.sec = {};
  const changed = [];
  for (const p of [...d.paras].sort((a, b) => a.ord - b.ord)) {
    const old = before.get(p.id), n = old && p.rev < old.rev ? old : { ...p };
    S.paras.set(p.id, n); (S.sec[p.sec] ||= []).push(p.id);
    if (old && (old.rev !== n.rev || old.text !== n.text || !!old.locked !== !!n.locked)) changed.push(n);
  }
  if (first) return;
  if (gate !== S.me.gate || shape !== JSON.stringify([S.meta, Object.values(S.sec)])) {
    if (typingInMain()) S.late = true; else renderPage({ keep: true });
  } else {
    changed.forEach((p) => updatePara(p.id));
    if (asksBefore !== JSON.stringify(S.asks) && S.route === "asks") drawAsks();
  }
  renderNav(); updateChgBar(); updateWhere();
  const others = changed.filter((p) => p.by && p.by !== S.me.id);
  if (others.length) toast(`${ROLE[others[0].by] || "상대"} 쪽에서 문단 ${others.length}곳을 고쳤습니다.`, { act: "보기", on: () => go(others[0].sec === "abs" ? "home" : others[0].sec, others[0].id) });
}
const typingInMain = () => { const a = document.activeElement; return a && /^(TEXTAREA|INPUT)$/.test(a.tagName) && a.type !== "checkbox" && a.type !== "radio" && !!a.closest("#main"); };
const mutate = async (op, body) => { S.mut++; try { return await api(op, body); } finally { S.mut++; } };

const dirtyBox = (id) => { const p = para(id), e = W.edit[id], m = W.imp[id]; return !!((e && p && e.text !== p.text) || (m && (m.ins.trim() || Object.values(m.runs).some((r) => r.status === "run" || r.status === "done")))); };
const dirtySec = (sec) => idsOf(sec).some(dirtyBox) || (W.rv[sec]?.items || []).some((r) => r.status === "done" && r.edited != null) || W.rv[sec]?.status === "run";
const dirtyAny = () => S.me && (Object.keys(S.sec).some(dirtySec) || P.q.trim() || P.run || W.send || Object.values(W.ans).some((t) => t.trim()));
addEventListener("beforeunload", (e) => { if (hold.recovery || dirtyAny()) e.preventDefault(); });

// ───────── 글 그리기 (원시 HTML 은 두 번 막는다: marked 에서 한 번, 허용 목록으로 한 번) ─────────
marked.use({
  gfm: true, breaks: false,
  renderer: { html: (t) => esc(typeof t === "string" ? t : t?.text || ""), image: (_h, _t, alt) => esc(alt || "그림") },
  tokenizer: { del() { return undefined; } }, // 16~18시 같은 물결표를 취소선으로 읽지 않게
});
const OK_TAG = new Set("P BR STRONG EM CODE PRE UL OL LI BLOCKQUOTE H1 H2 H3 H4 H5 H6 TABLE THEAD TBODY TR TH TD A HR SUP SUB".split(" "));
function clean(node) {
  for (const c of [...node.childNodes]) {
    if (c.nodeType === 3) continue;
    if (c.nodeType !== 1 || !OK_TAG.has(c.tagName)) { c.replaceWith(document.createTextNode(c.nodeType === 1 ? c.textContent : "")); continue; }
    clean(c);
    const href = c.tagName === "A" ? c.getAttribute("href") || "" : "", start = c.tagName === "OL" ? c.getAttribute("start") : null;
    for (const a of [...c.attributes]) c.removeAttribute(a.name);
    if (start && /^\d+$/.test(start)) c.setAttribute("start", start);
    if (c.tagName === "A") {
      if (/^(https?:|mailto:)/i.test(href)) { c.setAttribute("href", href); c.setAttribute("target", "_blank"); c.setAttribute("rel", "noopener noreferrer"); }
      else c.replaceWith(...c.childNodes);
    }
  }
}
function md(text, { inline = false, breaks = false, tag = "div" } = {}) {
  const src = String(text || "").replace(/\](?=\()/g, (m, i, s) => (/\[[^[\]]*확인 (?:Q\d|예정)[^\]]*$/.test(s.slice(0, i)) ? "]\u200b" : m));
  const doc = new DOMParser().parseFromString(inline ? marked.parseInline(src) : marked.parse(src, { breaks }), "text/html");
  clean(doc.body);
  const el = h(tag, { class: "md" }); el.append(...[...doc.body.childNodes].map((n) => document.importNode(n, true)));
  return el;
}
// 원고 속 표시를 누를 수 있는 칩으로. 글자는 그대로 두어 견주기·인용이 어긋나지 않게 한다
const MARKER = /\[[^[\]]*확인 (?:Q\d[^\]]*|예정)\]|\[독립 판정표[^\]]*\]|\[이 부분은[^\]]*가려[^\]]*\]/g;
function eachText(root, fn) {
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT), l = []; while (w.nextNode()) l.push(w.currentNode);
  l.forEach(fn);
}
function replaceIn(node, re, make) {
  const s = node.data; let at = 0, frag = null; re.lastIndex = 0;
  for (const m of s.matchAll(re)) {
    const el = make(m[0]); if (!el) continue;
    frag ||= document.createDocumentFragment(); frag.append(s.slice(at, m.index), el); at = m.index + m[0].length;
  }
  if (frag) { frag.append(s.slice(at)); node.replaceWith(frag); }
}
const qChip = (text, qs) => h("button", { type: "button", class: "qchip", "data-q": qs.join(","), title: "질문 원문 보기" }, text);
const hasQ = (q) => S.meta.questions?.some((x) => x.q === q);
function chips(root) {
  eachText(root, (n) => replaceIn(n, MARKER, (t) => {
    if (/가려/.test(t)) return h("button", { type: "button", class: "lockmark", "data-gate": "1", title: "안내 보기" }, "판정 결과라 가려 둔 곳");
    const qs = (t.match(/Q\d+/g) || []).filter(hasQ);
    return qs.length ? qChip(t, qs) : h("span", { class: "holdmark" }, t);
  }));
  return root;
}
const linkQ = (el) => { eachText(el, (n) => replaceIn(n, /Q\d{1,2}(?!\d)/g, (t) => (hasQ(t) ? qChip(t, [t]) : null))); return el; };

// ── 바뀐 글자 견주기: 어절로 맞춘 뒤 앞뒤로 같은 글자를 덜어 낸다
const TOK = /\s+|[0-9]+(?:[.,][0-9]+)*|[A-Za-z\u00C0-\u024F]+|[가-힣]+|[^\s]/gu;
function diffText(a, b) {
  const out = { ins: [], del: [] };
  if (a === b) return out;
  const A = a.match(TOK) || [], B = b.match(TOK) || [], same = (x) => (/^\s+$/.test(x) ? " " : x);
  const ops = []; let i = 0, j = 0;
  const push = (eq, x, y) => { const l = ops.at(-1); if (l && l.eq === eq) { l.a += x; l.b += y; } else ops.push({ eq, a: x, b: y }); };
  for (const q of Diff.diffArrays(A.map(same), B.map(same))) {
    const c = q.value.length;
    if (q.added) { push(false, "", B.slice(j, j + c).join("")); j += c; }
    else if (q.removed) { push(false, A.slice(i, i + c).join(""), ""); i += c; }
    else { push(true, A.slice(i, i + c).join(""), B.slice(j, j + c).join("")); i += c; j += c; }
  }
  for (let k = 1; k < ops.length - 1; k++) if (ops[k].eq && !/[^\s.,·'"()]/.test(ops[k].b) && ops[k].b.length < 3) { // 빈칸만 사이에 둔 두 변화는 하나로
    ops[k - 1].a += ops[k].a + ops[k + 1].a; ops[k - 1].b += ops[k].b + ops[k + 1].b; ops.splice(k, 2); k--;
  }
  let pos = 0; const word = /[0-9A-Za-z]/;
  for (const o of ops) {
    if (!o.eq) {
      let p = 0, s = 0; const n = Math.min(o.a.length, o.b.length);
      while (p < n && o.a[p] === o.b[p]) p++;
      while (p > 0 && word.test(o.b[p - 1])) p--;
      while (s < n - p && o.a[o.a.length - 1 - s] === o.b[o.b.length - 1 - s]) s++;
      while (s > 0 && word.test(o.b[o.b.length - s])) s--;
      if (o.a.length - p - s > 0) out.del.push({ at: pos + p, t: o.a.slice(p, o.a.length - s) });
      if (o.b.length - p - s > 0) out.ins.push([pos + p, pos + o.b.length - s]);
    }
    pos += o.b.length;
  }
  return out;
}
const STRUCT = new Set("DIV H2 UL OL TABLE THEAD TBODY TR BLOCKQUOTE".split(" "));
function flatten(root) {
  const nodes = []; let flat = "", last = null;
  const w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.nodeType === 3 ? 1 : n.tagName === "TABLE" || n.classList.contains("gone") ? 2 : 3) });
  while (w.nextNode()) {
    const n = w.currentNode;
    if (!n.data.trim() && n.parentNode !== root && STRUCT.has(n.parentNode.tagName)) continue;
    if (!n.data.trim() && n.parentNode === root && root.querySelector("p,ul,ol,table")) continue;
    const blk = n.parentElement.closest("p,li,h1,h2,h3,h4,h5,h6,blockquote,pre,div");
    if (last && blk !== last) flat += "\n"; last = blk;
    nodes.push({ n, s: flat.length, e: flat.length + n.data.length }); flat += n.data;
  }
  return { nodes, flat };
}
const goneEl = (t) => h("del", { class: "gone" }, t.replace(/\s*\n\s*/g, " "));
function paintText(root, oldRoot) {
  const N = flatten(root), O = flatten(oldRoot), d = diffText(O.flat, N.flat);
  let k = 0;
  N.nodes.forEach((x, xi) => {
    const next = N.nodes[xi + 1], dels = [];
    while (k < d.del.length && (d.del[k].at < x.e || (d.del[k].at === x.e && (!next || next.s > x.e)) || !next)) dels.push(d.del[k++]);
    const ins = d.ins.filter(([s, e]) => s < x.e && e > x.s);
    if (!dels.length && !ins.length) return;
    const cuts = [...new Set([x.s, x.e, ...ins.flat(), ...dels.map((v) => v.at)].map((v) => Math.min(x.e, Math.max(x.s, v))))].sort((p, q) => p - q);
    const frag = document.createDocumentFragment();
    cuts.forEach((c, ci) => {
      dels.filter((v) => Math.min(x.e, Math.max(x.s, v.at)) === c).forEach((v) => frag.append(goneEl(v.t)));
      const to = cuts[ci + 1]; if (to == null) return;
      const t = x.n.data.slice(c - x.s, to - x.s), hit = ins.some(([s, e]) => s <= c && e >= to);
      frag.append(hit ? h("mark", { class: "chg" }, t) : t);
    });
    x.n.replaceWith(frag);
  });
  return d.ins.length + d.del.length;
}
function paintTable(nt, ot) {
  const txt = (c) => c.textContent.replace(/\s+/g, " ").trim(), key = (r) => (r.cells[0] ? txt(r.cells[0]) : "");
  const nr = [...nt.rows], or = ot ? [...ot.rows] : []; let n = 0;
  const hit = (cell, old) => { cell.classList.add("chg-cell"); n++; if (old) cell.append(goneEl(old)); };
  const oh = or[0] ? [...or[0].cells].map(txt) : [], nh = nr[0] ? [...nr[0].cells].map(txt) : [];
  const col = nh.map((t, i) => (oh.length === nh.length ? i : oh.indexOf(t)));
  const pairs = []; let i = 0, j = 0, del = [], insr = [];
  const flush = () => { const m = Math.min(del.length, insr.length); for (let k = 0; k < m; k++) pairs.push([insr[k], del[k]]); insr.slice(m).forEach((r) => pairs.push([r, null])); del.slice(m).forEach((r) => pairs.push([null, r, j])); del = []; insr = []; };
  for (const q of Diff.diffArrays(or.map(key), nr.map(key))) for (let c = 0; c < q.value.length; c++) {
    if (q.added) insr.push(nr[j++]); else if (q.removed) del.push(or[i++]); else { flush(); pairs.push([nr[j++], or[i++]]); }
  }
  flush();
  for (const [r, o, at] of pairs) {
    if (!r) { // 사라진 줄은 '지운 글자도 보기'에서만 보인다
      const tr = document.importNode(o, true); tr.className = "gone"; n++;
      const ref = nr[at]; ref ? ref.before(tr) : nt.tBodies[0]?.append(tr); continue;
    }
    [...r.cells].forEach((c, ci) => { const oc = o?.cells[col[ci]]; if (!oc) hit(c); else if (txt(oc) !== txt(c)) hit(c, txt(oc)); });
  }
  return n;
}
function paintChanges(root, oldRoot) {
  const nt = $$("table", root), ot = $$("table", oldRoot);
  let n = paintText(root, oldRoot);
  nt.forEach((t, i) => (n += paintTable(t, ot[i])));
  return n;
}
// 표 너비: 칸마다 글 길이로 폭을 정하고, 화면보다 넓으면 표 안에서만 옆으로 민다
function fitTables(root) {
  const px = (s) => [...s].reduce((a, c) => a + (/[\u1100-\uFFDC]/.test(c) ? 13 : c === " " ? 4 : 7.4), 0);
  $$("table", root).forEach((t) => {
    if (t.closest(".tbl")) return;
    const cols = []; for (const r of t.rows) if (!r.classList.contains("gone")) [...r.cells].forEach((c, i) => (cols[i] = Math.max(cols[i] || 0, px(c.textContent))));
    const w = cols.map((L) => Math.round(L <= 120 ? Math.max(56, L + 29) : Math.min(300, Math.max(140, Math.sqrt(L * 56) + 28))));
    const total = w.reduce((a, b) => a + b, 0);
    const cg = h("colgroup"); w.forEach((x) => { const c = h("col"); c.style.width = (x / total) * 100 + "%"; cg.append(c); }); t.prepend(cg);
    t.style.minWidth = total + "px"; t.style.width = "100%";
    const box = h("div", { class: "tbl" }); t.replaceWith(box); box.append(t);
    tblSeen.observe(box);
  });
  return root;
}
const tblSeen = new ResizeObserver((es) => es.forEach(({ target: b }) => {
  const over = b.scrollWidth > b.clientWidth + 2; if (b.classList.contains("wide") === over) return;
  b.classList.toggle("wide", over);
  if (over) { b.tabIndex = 0; b.setAttribute("role", "region"); b.setAttribute("aria-label", "표. 좌우 화살표로 옆으로 밀 수 있습니다"); if (!b.previousElementSibling?.classList.contains("tbl-hint")) b.before(h("p", { class: "tbl-hint" }, "표가 넓습니다. 옆으로 밀면 나머지 칸이 보입니다.")); }
  else { b.removeAttribute("tabindex"); b.removeAttribute("role"); b.removeAttribute("aria-label"); if (b.previousElementSibling?.classList.contains("tbl-hint")) b.previousElementSibling.remove(); }
}));
const render = (text, kind) => chips(kind === "h3" ? md(text.replace(/^#{1,6}\s+/, ""), { inline: true, tag: "h2" }) : md(text));
// 두 글을 견준 그림. 형광은 새 글자, 줄 그은 글자는 빠지는 글자
function compare(a, b, kind) {
  const el = render(b, kind), n = paintChanges(el, render(a, kind));
  const box = h("div", { class: "cmp show-chg show-del" }, fitTables(el)); box.dataset.n = n; return box;
}
const legend = () => h("p", { class: "legend" }, h("span", { class: "show-chg" }, h("mark", { class: "chg" }, "형광"), " 새로 들어가는 글자"), h("span", { class: "show-del" }, h("del", { class: "gone" }, "줄 그은 글자"), " 빠지는 글자"));

// 손으로 고친 글에서 숫자·인용·표시가 사라지거나 새로 생겼는지 본다(AI 제안은 서버가 같은 것을 본다)
const FACTS = [[/\d+(?:[.,]\d+)*/g, "숫자"], [/\([^()]*(?:19|20)\d\d[a-z]?[^()]*\)/g, "인용"], [/[①-⑦]/g, "원칙 번호"], [/C\d\d[a-z]?/g, "레코드"], [/「[^」]*」/g, "인용문"], [/\[[^[\]]*확인 (?:Q\d[^\]]*|예정)\]/g, "확인 표시"]];
function factWarn(a, b) {
  const out = [];
  for (const [re, name] of FACTS) {
    const A = a.match(re) || [], B = b.match(re) || [], rest = [...B], lost = [];
    for (const x of A) { const i = rest.indexOf(x); if (i >= 0) rest.splice(i, 1); else lost.push(x); }
    if (lost.length) out.push(`사라진 ${name}: ${[...new Set(lost)].slice(0, 6).join(", ")}`);
    if (rest.length) out.push(`새로 생긴 ${name}: ${[...new Set(rest)].slice(0, 6).join(", ")}`);
  }
  return out;
}
const warnEl = (l) => (l?.length ? h("div", { class: "warn" }, h("b", {}, "반영하기 전에 확인해 주세요"), h("ul", {}, l.map((w) => h("li", {}, typeof w === "string" ? w : w?.msg || w?.text || JSON.stringify(w))))) : null);

// ───────── 대화상자 ─────────
function dialog({ title, body, acts = [], stack = false, firm = false, onclose }) { // firm: 다시 볼 수 없는 내용이라 실수로 닫히지 않게 한다
  const id = "dg" + Math.random().toString(36).slice(2, 8);
  const d = h("dialog", { "aria-labelledby": id });
  const close = () => d.close();
  d.append(h("div", { class: "dg" }, h("div", { class: "dg-head" }, h("h2", { id, tabindex: "-1" }, title), firm ? null : h("button", { type: "button", class: "icon-btn", "aria-label": "닫기", onclick: close }, icon("close"))), body,
    acts.length ? h("div", { class: "dg-acts" + (stack ? " stack" : "") }, acts) : null));
  if (firm) d.addEventListener("keydown", (e) => { if (e.key === "Escape") e.preventDefault(); });
  d.addEventListener("cancel", (e) => { if (firm) e.preventDefault(); });
  d.addEventListener("click", (e) => { if (e.target === d && !firm) close(); });
  d.addEventListener("close", () => { d.remove(); onclose?.(); });
  document.body.append(d); d.showModal(); $("h2", d).focus();
  d.shut = close; return d;
}
function confirmBox(title, text, yes, run, { no = "그만두기" } = {}) {
  const err = h("p", { class: "err", role: "alert" });
  const b = btn(yes, async () => { b.disabled = true; err.textContent = ""; try { await run(); d.shut(); } catch (e) { err.textContent = e.message; b.disabled = false; } }, "dark");
  const d = dialog({ title, body: [[text].flat().map((t) => h("p", {}, t)), err], acts: [b, btn(no, () => d.shut())] });
  return d;
}

// ───────── 들어오기 ─────────
const hold = { code: null, token: null, recovery: null, me: null };
function gatehouse(title, sub, ...body) {
  document.documentElement.className = ""; document.title = "논문 작업실";
  $("#app").replaceChildren(h("div", { class: "gatehouse" },
    h("header", { class: "gh-side" }, h("h1", {}, "논문 작업실"), h("p", {}, "원고를 장별로 읽고, 궁금한 것은 AI에게 묻고, 고친 곳은 함께 봅니다.")),
    h("main", { class: "gh-main" }, h("div", { class: "gh-box" }, h("h2", { tabindex: "-1" }, title), sub ? h("p", {}, sub) : null, ...body))));
}
const pwField = (label, name, auto, k) => h("label", { class: "field" }, h("span", {}, label), h("input", { class: "inp", type: "password", name, autocomplete: auto, required: true, "data-k": k || name }));
const whoField = (v) => h("fieldset", { class: "field", role: "radiogroup" }, h("legend", { class: "lab" }, "누구로 들어오시나요?"),
  h("div", { class: "who" }, ["mj", "prof"].map((u) => h("label", {}, h("input", { type: "radio", name: "user", value: u, checked: u === v, required: true }), h("span", {}, ROLE[u])))));
function form(fields, label, run) {
  const err = h("p", { class: "err", role: "alert" }), b = h("button", { type: "submit", class: "btn dark big" }, label);
  return h("form", { onsubmit: async (e) => {
    e.preventDefault(); if (b.disabled) return;
    const v = Object.fromEntries(new FormData(e.target)); err.textContent = ""; b.disabled = true; b.classList.add("busy");
    try { await run(v); } catch (x) { err.textContent = x.message; } finally { b.disabled = false; b.classList.remove("busy"); }
  } }, fields, err, b);
}
const checkPw = (v) => { if (v.password.length < 8) throw new Error("비밀번호는 8자 이상으로 만들어 주세요."); if (v.password !== v.again) throw new Error("두 번 쓴 비밀번호가 서로 다릅니다."); };
function showLogin(note) {
  gatehouse("들어가기", note || "",
    form([whoField(store.get("un19.user")), pwField("비밀번호", "password", "current-password")], "들어가기", async (v) => {
      if (!v.user) throw new Error("교수와 총연출 가운데 하나를 골라 주세요.");
      const r = await api("login", { user: v.user, password: v.password });
      store.set("un19.user", v.user); await enter(r.token);
    }),
    h("div", { class: "gh-links" }, btn("비밀번호를 잊었어요", showRecover, "plain")),
    h("p", { class: "help" }, "처음이라면 받은 초대 링크로 들어와 비밀번호를 먼저 만들어 주세요."));
}
function showRecover() {
  gatehouse("비밀번호 다시 만들기", "처음 들어올 때 저장해 둔 복구 코드가 필요합니다. 지난 질문 기록은 그대로 남습니다.",
    form([whoField(store.get("un19.user")), h("label", { class: "field" }, h("span", {}, "복구 코드"), h("input", { class: "inp", name: "recovery", autocomplete: "off", spellcheck: "false", required: true })),
      pwField("새 비밀번호 (8자 이상)", "password", "new-password"), pwField("새 비밀번호 한 번 더", "again", "new-password")], "비밀번호 바꾸고 들어가기", async (v) => {
      if (!v.user) throw new Error("교수와 총연출 가운데 하나를 골라 주세요."); checkPw(v);
      const r = await api("recover", { user: v.user, recovery: v.recovery.trim(), password: v.password });
      store.set("un19.user", v.user); Object.assign(hold, { token: r.token, recovery: r.recovery }); showRecovery(true);
    }),
    h("div", { class: "gh-links" }, btn("로그인으로 돌아가기", () => showLogin(), "plain")),
    h("p", { class: "help" }, "총연출이 복구 코드도 잃어버렸다면 교수님께 초대를 다시 받아야 합니다. 이때 지난 질문 기록은 지워집니다."));
}
async function showInvite(code) {
  hold.code = code;
  gatehouse("초대를 확인하는 중입니다", "잠시만 기다려 주세요.");
  try { await api("invite", { code }); }
  catch (e) {
    gatehouse("이 초대 링크는 쓸 수 없습니다", e.message, h("p", { class: "help" }, "이미 비밀번호를 만들었다면 로그인해 주세요. 아니라면 초대를 다시 받아야 합니다."),
      btn("로그인으로 가기", () => (S.token ? enter(S.token) : showLogin()), "dark big")); return;
  }
  gatehouse("비밀번호 만들기", "이 작업실에서 쓸 비밀번호를 정해 주세요. 초대 링크는 한 번만 쓸 수 있습니다.",
    form([pwField("비밀번호 (8자 이상)", "password", "new-password"), pwField("한 번 더", "again", "new-password")], "비밀번호 만들기", async (v) => {
      checkPw(v);
      const r = await api("signup", { code: hold.code, password: v.password });
      hold.code = null; if (r.me?.id) store.set("un19.user", r.me.id);
      Object.assign(hold, { token: r.token, recovery: r.recovery }); showRecovery(false);
    }),
    S.token ? h("div", { class: "gh-links" }, btn("지금 로그인한 채로 계속하기", () => enter(S.token), "plain")) : null);
}
const recoveryBody = (code) => [h("div", { class: "codebox" }, code.match(/.{1,4}/g).map((t) => h("span", {}, t))),
  h("div", { class: "row dg-acts" }, btn("복사하기", () => copy(code, "복구 코드를 복사했습니다.")), btn("파일로 저장", () => saveFile("작업실_복구코드.txt", `논문 작업실 복구 코드\n\n${code}\n\n비밀번호를 잊었을 때만 씁니다. 다른 사람에게 보내지 마세요.\n`)))];
function showRecovery(again) {
  const go1 = h("button", { type: "button", class: "btn dark big", disabled: true, onclick: async () => { go1.disabled = true; const t = hold.token; Object.assign(hold, { token: null, recovery: null }); await enter(t); } }, "작업실로 들어가기");
  gatehouse("복구 코드를 저장해 주세요", again ? "새 복구 코드입니다. 예전 코드는 이제 쓸 수 없습니다." : "비밀번호를 잊었을 때 필요한 코드입니다. 지금 한 번만 보여 드립니다.",
    recoveryBody(hold.recovery),
    h("label", { class: "check" }, h("input", { type: "checkbox", onchange: (e) => (go1.disabled = !e.target.checked) }), h("span", {}, "복사하거나 저장했습니다")), go1);
}
async function enter(token) {
  S.token = token; store.set(TOKEN_KEY, token);
  S.meta = null; S.paras = new Map(); S.sec = {}; S.asks = [];
  await refresh(); shell();
}
function clearAll() {
  if (P.run) stopRun(P.run);
  for (const m of Object.values(W.imp)) Object.values(m.runs).forEach(stopRun);
  Object.values(W.rv).forEach(stopRun);
  if (store.get(TOKEN_KEY) === S.token) store.set(TOKEN_KEY, null); // 다른 탭에서 새로 들어온 사람의 로그인은 지우지 않는다
  S.token = null; refresh.busy = null; clearTimeout(say.tm); $("#live").textContent = ""; $("#toast").hidden = true;
  $$("dialog").forEach((d) => d.close()); hideSel();
}
function logout() { clearAll(); S.me = S.meta = null; S.paras = new Map(); S.sec = {}; S.asks = []; W = freshWork(); resetPanel(); history.replaceState(null, "", location.pathname + location.search); showLogin("로그아웃했습니다."); }
function expired() { // 다른 곳에서 비밀번호를 바꿨거나 기한이 지났다. 쓰던 글은 같은 사람이 다시 들어오면 살아 있다
  if (!S.token) return; clearAll(); S.meta = null; resetPanel(); // AI 대화는 누가 다시 들어올지 모르므로 비운다
  showLogin(dirtyAny() ? "다시 로그인해 주세요. 쓰던 글은 이 창에 남아 있습니다." : "다시 로그인해 주세요.");
}

// ───────── 뼈대 ─────────
const root = document.documentElement;
function shell() {
  $("#app").replaceChildren(
    h("a", { class: "skip", href: "#main", onclick: (e) => { e.preventDefault(); $("#main").focus(); } }, "본문으로 건너뛰기"),
    h("header", { class: "top", id: "top" },
      h("button", { type: "button", class: "icon-btn menu-btn", "aria-label": "목차 열기", "aria-controls": "nav", onclick: () => openNav(true) }, icon("menu")),
      h("a", { class: "brand", href: "#/home" }, "논문 작업실"), h("div", { class: "here", id: "crumb" }),
      h("div", { class: "me" }, `${S.me.name || ""} ${ROLE[S.me.id] || ""}`.trim()),
      h("button", { type: "button", class: "ask-open", id: "askopen", "aria-controls": "panel", onclick: () => setPanel(!root.classList.contains("panel-open"), true) }, icon("chat"), h("span", {}, "AI에게 묻기"))),
    h("div", { class: "shell" },
      h("nav", { class: "nav", id: "nav", "aria-label": "목차" }),
      h("main", { class: "main", id: "main", tabindex: "-1" }),
      h("aside", { class: "panel", id: "panel", "aria-label": "AI에게 묻기" })),
    h("div", { class: "scrim", onclick: closeDrawers }));
  root.classList.toggle("show-chg", pref.showChg); root.classList.toggle("show-del", pref.showDel);
  buildPanel(); setPanel(wide() && pref.panel, false);
  S.route = null; onRoute();
  if (isMj() && S.me.gate === "pending" && store.get("un19.gate.seen") !== "1") gateDialog();
}
function inertRest(on, keep) { for (const id of ["top", "nav", "main", "panel"]) { const el = document.getElementById(id); if (el) el.inert = on && id !== keep; } }
function openNav(on) {
  root.classList.toggle("nav-open", on); inertRest(on, "nav");
  if (on) $("#nav a[aria-current]")?.focus(); else $(".menu-btn")?.focus();
}
function setPanel(on, byUser) {
  root.classList.toggle("panel-open", on); $("#askopen")?.setAttribute("aria-expanded", String(on));
  if (!on) root.classList.remove("nav-wide");
  if (wide()) { if (byUser) { pref.panel = on; savePref(); } inertRest(false); }
  else { inertRest(on, "panel"); if (!on && byUser) $("#askopen")?.focus(); }
  if (on) { loadThreads(); updateWhere(); if (byUser) wide() ? $("#q")?.focus({ preventScroll: true }) : $("#pnclose")?.focus(); }
}
function closeDrawers() { if (root.classList.contains("nav-open")) openNav(false); if (!wide() && root.classList.contains("panel-open")) setPanel(false, true); }
matchMedia("(min-width:1100px)").addEventListener("change", () => { if (!S.me || !$("#panel")) return; root.classList.remove("nav-open", "nav-wide"); setPanel(wide() && pref.panel, false); });
// 휴대폰 자판이 올라와도 묻는 칸이 가려지지 않게
visualViewport?.addEventListener("resize", vv); visualViewport?.addEventListener("scroll", vv);
function vv() { root.style.setProperty("--vv-h", visualViewport.height + "px"); root.style.setProperty("--vv-top", visualViewport.offsetTop + "px"); }

function renderNav() {
  const nav = $("#nav"); if (!nav || !S.meta) return;
  const { main, rest } = chapters(), y = $(".nav-list", nav)?.scrollTop || 0;
  const item = (id, no, title, short, tags) => h("li", {}, h("a", { href: "#/" + id, "aria-current": S.route === id ? "page" : null, title: short ? title : null, "data-k": "nav" + id }, no ? h("span", { class: "no" }, no) : h("span", { class: "short", "aria-hidden": "true" }, short), h("span", { class: "tt" }, title), tags));
  const tags = (sec) => { const n = idsOf(sec).filter((i) => isChg(para(i))).length; return [n ? h("span", { class: "tag cnt", title: `바뀐 문단 ${n}곳` }, n, h("span", { class: "sr" }, "곳 바뀜")) : null, dirtySec(sec) ? h("span", { class: "tag draft", title: "아직 반영하지 않은 글이 있습니다" }, "쓰던 글") : null]; };
  const na = newAsks(), left = openQs().length;
  swap(nav,
    h("div", { class: "nav-list" },
      h("button", { type: "button", class: "nav-expand", "aria-expanded": String(root.classList.contains("nav-wide")), onclick: () => { root.classList.toggle("nav-wide"); renderNav(); } }, root.classList.contains("nav-wide") ? ["목차 접기", icon("narrow")] : [h("span", {}, "목차"), h("span", { class: "sr" }, "펼치기")]),
      h("ul", {}, item("home", "", "한눈에 보기", "요약", tags("abs"))),
      h("p", { class: "grp" }, "본문"), h("ul", {}, main.map((s) => item(s.id, s.no, s.title, "", tags(s.id)))),
      h("p", { class: "grp" }, "덧붙임"), h("ul", {}, rest.map((s) => item(s.id, s.id === "abs_en" ? "영문" : s.no, s.id === "abs_en" ? "Abstract" : s.title, "", tags(s.id))))),
    h("div", { class: "nav-foot" }, h("ul", {},
      item("asks", "", isMj() ? "교수님께 보낸 질문" : "받은 질문", isMj() ? "보낸 질문" : "받은 질문", na ? h("span", { class: "tag new" }, h("span", { class: "w" }, isMj() ? "새 답 " : "답할 것 "), na) : null),
      item("questions", "", "남은 질문", "남은 질문", left ? h("span", { class: "tag draft" }, left) : null),
      item("settings", "", "설정", "설정"))));
  $(".nav-list", nav).scrollTop = y;
}

// ───────── 길 찾기 ─────────
const PAGES = { home: pageHome, asks: pageAsks, questions: pageQuestions, settings: pageSettings };
const pageTitle = (r) => ({ home: "한눈에 보기", asks: isMj() ? "교수님께 보낸 질문" : "받은 질문", questions: "남은 질문", settings: "설정" }[r] || secName(r));
function go(route, pid) { const t = "#/" + route + (pid ? "/" + pid : ""); S.byLink = true; if (location.hash === t) onRoute(true); else location.hash = t; }
document.addEventListener("click", (e) => { const a = e.target.closest?.('a[href^="#/"]'); if (a) { S.byLink = true; if (a.getAttribute("href") === location.hash) { e.preventDefault(); onRoute(true); } } });
addEventListener("hashchange", () => { const c = inviteCode(); if (c) return showInvite(c); if (S.me && S.meta) onRoute(); });
function inviteCode() {
  const m = /^#i=(.+)$/.exec(location.hash); if (!m) return null;
  history.replaceState(null, "", location.pathname + location.search); // 코드는 주소창과 방문 기록에 남기지 않는다
  let c = m[1]; try { c = decodeURIComponent(c); } catch {} return c.trim();
}
function onRoute(again) {
  let [, r, pid] = location.hash.split("/"); r = r || "home";
  if (r === "abs") r = "home";
  if (!PAGES[r] && !secMeta(r)) r = "home";
  const link = S.byLink; S.byLink = false;
  if (S.route && S.route !== r) S.scroll[S.route] = S.lastY || 0;
  const same = S.route === r;
  if (!same || again) {
    const leaving = S.route && !same && dirtySec(S.route === "home" ? "abs" : S.route);
    $("#toast").hidden = true;
    S.route = r; S.sel = null; S.here = null; P.pin = null; pref.onlyChg = false; root.classList.remove("only-chg", "nav-wide");
    if (!PAGES[r]) S.lastSec = r;
    if (root.classList.contains("nav-open")) openNav(false);
    renderPage({});
    if (leaving) toast("쓰던 글은 그대로 두었습니다. 그 장으로 돌아가면 이어 쓸 수 있습니다.");
    if (!pid) { scrollTo(0, link || again ? 0 : S.scroll[r] || 0); $("#main h1")?.focus({ preventScroll: true }); }
  }
  if (pid) jump(pid);
}
function jump(pid) {
  const el = document.getElementById("p-" + pid) || $(`[data-ids~="${CSS.escape(pid)}"]`); if (!el) return;
  root.classList.remove("only-chg"); pref.onlyChg = false; updateChgBar();
  el.scrollIntoView({ block: "center" }); el.classList.remove("flash"); void el.offsetWidth; el.classList.add("flash");
  if (el.classList.contains("para")) el.focus({ preventScroll: true });
}
function renderPage({ keep }) {
  const m = $("#main"); if (!m) return; const y = scrollY;
  S.late = false; $("#crumb").textContent = pageTitle(S.route); document.title = pageTitle(S.route) + " · 논문 작업실";
  const page = h("div", { class: "page" }, gateBar(), (PAGES[S.route] || pageChapter)(S.route));
  keep ? swap(m, page) : m.replaceChildren(page);
  renderNav(); updateChgBar(); drawExamples();
  if (keep) scrollTo(0, y);
  track(); updateWhere();
}
function gateBar() {
  if (!isMj() || S.me.gate !== "pending" || !["home"].includes(S.route) && !idsOf(S.route).some((i) => locked(para(i)))) return null;
  return h("div", { class: "gatebar" }, h("span", {}, "독립 판정 전이라 판정 결과가 든 곳만 가려 두었습니다. 나머지는 모두 읽을 수 있습니다."), btn("안내 보기", gateDialog));
}

// ───────── 한눈에 보기 ─────────
function pageHome() {
  const m = S.meta, o = m.home || {}, me = ROLE[S.me.id];
  const abs = secMeta("abs");
  return [
    h("header", { class: "home-head" }, h("p", { class: "st" }, m.status), h("h1", { tabindex: "-1" }, m.title), m.subtitle ? h("p", { class: "sub" }, m.subtitle) : null),
    h("section", { class: "abs-block" }, h("h2", { class: "sec-t" }, abs?.title || "초록"), chgHost(), docEl("abs")),
    o.lead ? h("div", { class: "lead" }, h("small", {}, "한 문장으로 말하면"), h("p", {}, o.lead)) : null,
    o.cards?.length ? [h("h2", { class: "sec-t" }, "왜, 무엇을 향해 쓰는 논문인가"), h("div", { class: "bases" }, o.cards.map((c) => h("article", {}, h("div", { class: "k" }, c.k), h("div", {}, h("h3", {}, c.head), h("p", {}, c.body)))))] : null,
    o.flow?.length ? [h("h2", { class: "sec-t" }, "논문의 흐름"), h("ol", { class: "flow" }, o.flow.map((f) => h("li", {}, h("span", { class: "t" }, f.t), h("b", {}, f.h), h("p", {}, f.b))))] : null,
    o.claim ? h("div", { class: "claim" }, h("div", { class: "yes" }, h("h2", {}, "이 논문이 주장하는 것"), h("h3", {}, o.claim.h), h("p", {}, o.claim.b)),
      o.notclaim?.length ? h("div", { class: "no" }, h("h2", {}, "주장하지 않는 것"), h("ul", {}, o.notclaim.map((t) => h("li", {}, t)))) : null) : null,
    o.now?.length ? [h("h2", { class: "sec-t" }, "지금 할 일"), h("ul", { class: "now" }, o.now.map((n) => h("li", { class: n.who === me || n.who === "함께" ? "mine" : "" }, h("div", { class: "w" }, n.who), h("div", {}, h("b", {}, n.t), linkQ(h("p", {}, n.b))))))] : null,
    pager("home"),
  ];
}
function pager(r) {
  const { main, rest } = chapters(), l = ["home", ...main.map((s) => s.id), ...rest.map((s) => s.id)], i = l.indexOf(r);
  const a = (id, cls, t) => (id ? h("a", { href: "#/" + id, class: cls }, h("small", {}, t), pageTitle(id)) : null);
  return h("nav", { class: "pager", "aria-label": "장 넘기기" }, a(l[i - 1], "prev", "이전"), a(l[i + 1], "next", "다음"));
}

// ───────── 장 ─────────
function ctxBox(s) {
  const c = s.ctx || {}, cell = (t, v, cls) => h("div", { class: cls }, h("dt", {}, t), linkQ(h("dd", {}, v || "아직 적지 않았습니다.")));
  return h("section", { class: "ctx", "aria-label": "이 장의 맥락" },
    h("div", { class: "ctx-head" }, h("h2", {}, "이 장의 맥락"), h("p", {}, "원고가 아니라 읽기를 돕는 안내입니다.")),
    h("dl", { class: "ctx-grid" }, cell("이 장이 하는 일", c.why), cell("앞뒤 연결", c.link), cell("근거 자료", c.basis), cell("아직 비어 있는 것", c.gap, "gap")),
    s.qs?.length ? h("div", { class: "ctx-qs" }, "이 장과 이어진 질문", s.qs.filter(hasQ).map((q) => qChip(q, [q]))) : null);
}
function pageChapter(id) {
  const s = secMeta(id);
  return [
    h("header", { class: "ch-head" }, /^(\d+장|부록)/.test(s.no) ? h("p", { class: "no" }, s.no) : null, h("h1", { tabindex: "-1" }, s.title)),
    ctxBox(s), h("div", { class: "review", id: "review" }, reviewBox(id)), chgHost(), docEl(id), pager(id),
  ];
}
function docEl(sec) {
  const doc = h("div", { class: "doc", id: "doc", "data-sec": sec }), subs = secMeta(sec)?.subs || {}, ids = idsOf(sec);
  let group = null, prev = null;
  ids.forEach((id, i) => {
    const p = para(id), full = locked(p) && !p.text.replace(MARKER, "").trim();
    if (full) { // 통째로 가려진 문단이 이어지면 한 상자로 묶는다
      if (!group) { group = []; doc.append(h("section", { class: "lockbox", id: "p-" + id })); }
      group.push(p); const box = doc.lastElementChild; box.dataset.ids = group.map((x) => x.id).join(" "); swap(box, lockBody(group)); prev = null;
    } else {
      group = null;
      const el = paraEl(p, i + 1);
      if (/^(Table|Figure|표|그림)\s*\d+\./.test(p.text) && p.kind !== "table" && /table/.test(para(ids[i + 1])?.kind || "")) el.classList.add("cap");
      if (prev?.classList.contains("cap")) el.classList.add("after-cap");
      if (p.kind === "note" && prev?.classList.contains("k-table")) el.classList.add("after-table");
      doc.append(el); prev = el;
    }
    if (subs[id]) doc.append(h("aside", { class: "subctx", "aria-label": "이 절의 맥락" }, h("b", {}, "이 절의 맥락 (원고 아님)"), linkQ(h("div", {}, subs[id].why)), subs[id].gap ? linkQ(h("div", { class: "g" }, h("strong", {}, "비어 있는 것 "), subs[id].gap)) : null));
  });
  if (!ids.length) doc.append(h("p", { class: "empty" }, "아직 원고가 올라오지 않았습니다."));
  return doc;
}
function lockBody(g) {
  const n = (k) => g.filter((p) => k.includes(p.kind)).length, t = n(["table"]), note = n(["note"]), txt = g.length - t - note;
  return [h("h3", {}, icon("lock"), `판정 결과가 든 ${[txt && `글 ${txt}개`, t && `표 ${t}개`, note && `주 ${note}개`].filter(Boolean).join(", ")}를 가려 두었습니다`),
    h("p", {}, "독립 판정표를 이 내용보다 먼저 작성해야 두 사람의 판정이 서로 영향을 받지 않습니다. 판정을 마치면 바로 열립니다."), btn("안내 보기", gateDialog)];
}

// ── 문단 하나: 글·표시·도구·작업 상자가 따로 있어서, 새 원고가 와도 쓰던 상자는 건드리지 않는다
function paraEl(p, no) {
  const el = h("section", { class: `para k-${p.kind}`, id: "p-" + p.id, "data-id": p.id, tabindex: "0", role: "group", "aria-label": p.kind === "h3" ? "절 제목" : p.kind === "table" ? "표" : `문단 ${no}`, "aria-describedby": "para-help" },
    h("div", { class: "p-body" }), h("div", { class: "p-meta", hidden: true }), h("div", { class: "tools", role: "toolbar", "aria-label": "문단 도구" }), h("div", { class: "p-box" }));
  drawPara(el, p); drawBox(p.id, $(".p-box", el));
  return el;
}
const ABS_LAB = /^(연구배경|연구방법|연구결과|결론|주제어|Background|Methods|Results|Conclusion|Keywords)(?=[:\s])/;
function drawPara(el, p) {
  const body = render(p.text, p.kind), chg = isChg(p), sel = S.sel === p.id;
  if (chg) paintChanges(body, render(p.orig, p.kind));
  if (p.kind === "abs") { const t = document.createTreeWalker(body, NodeFilter.SHOW_TEXT).nextNode(), m = t && ABS_LAB.exec(t.data); if (m) { const r = t.splitText(m[0].length); r.data = r.data.replace(/^:?\s+/, ""); t.replaceWith(h("span", { class: "abs-lab" }, m[0])); } }
  fitTables(body);
  $(".p-body", el).replaceChildren(body);
  el.classList.toggle("is-chg", chg); el.classList.toggle("sel", sel);
  const meta = $(".p-meta", el); meta.hidden = !chg;
  if (chg) swap(meta, h("i", { "aria-hidden": "true" }), h("span", {}, `${who(p.by)} · ${aiName(p.ai)} · ${fmt(p.edited_at)}`), btn("원래대로", () => revert(p.id), "plain", { "data-k": "rv" + p.id }));
  const open = W.open[p.id], t = (name, k, on) => h("button", { type: "button", tabindex: sel ? "0" : "-1", "aria-pressed": k ? String(open === k) : null, "data-k": "t" + (k || "ask") + p.id, onclick: on }, name);
  swap($(".tools", el), locked(p)
    ? t("질문하기", null, () => askAbout(p.id))
    : [t("AI로 고도화", "imp", () => openBox(p.id, "imp")), t("직접 고치기", "edit", () => openBox(p.id, "edit")), t("이력", "revs", () => openBox(p.id, "revs")), t("질문하기", null, () => askAbout(p.id))]);
}
const paraDom = (id) => { const e = document.getElementById("p-" + id); return e?.classList.contains("para") ? e : null; };
function keepSpot(fn) { // 위쪽 문단 높이가 달라져도 읽던 자리가 밀리지 않게
  const a = S.here && document.getElementById("p-" + S.here), t = a?.getBoundingClientRect().top; fn();
  if (a?.isConnected) { const d = a.getBoundingClientRect().top - t; if (Math.abs(d) > 1) scrollBy(0, d); }
}
function updatePara(id) {
  const el = paraDom(id); if (!el) return;
  keepSpot(() => { drawPara(el, para(id)); boxStale(id); updateChgBar(); });
  renderNav();
}
function select(id, { pin = true } = {}) {
  const old = S.sel; S.sel = id; const at = id && paraDom(id), y = at?.getBoundingClientRect().top;
  for (const x of new Set([old, id])) { const el = x && paraDom(x); if (el) { const on = x === id; el.classList.toggle("sel", on); $$(".tools button", el).forEach((b) => (b.tabIndex = on ? 0 : -1)); } }
  if (at) { const d = at.getBoundingClientRect().top - y; if (Math.abs(d) > 1) scrollBy(0, d); } // 위 문단의 도구가 접혀도 누른 문단이 그 자리에 있게
  if (pin) { P.pin = id ? { para_id: id, quote: "" } : null; updateWhere(); }
}
document.addEventListener("click", (e) => {
  const t = e.target; if (!S.me || !t.closest) return;
  const q = t.closest("[data-q]"); if (q) return questionDialog(q.dataset.q.split(","));
  if (t.closest("[data-gate]")) return gateDialog();
  const el = t.closest(".para"); if (!el || t.closest("a,button,textarea,input,label,.p-box,.tools,summary") || !getSelection().isCollapsed) return;
  select(S.sel === el.dataset.id ? null : el.dataset.id);
});
document.addEventListener("keydown", (e) => {
  if (!S.me || !S.meta || e.defaultPrevented) return;
  const el = e.target;
  if ((e.key === "Enter" || e.key === " ") && el.classList?.contains("para")) { e.preventDefault(); select(el.dataset.id); $(".tools button", el)?.focus(); }
  if (e.key === "Escape" && !document.querySelector("dialog[open]")) {
    if (!$("#selmenu")?.hidden && $("#selmenu")) return hideSel();
    if (root.classList.contains("nav-open") || (!wide() && root.classList.contains("panel-open"))) return closeDrawers();
    if (root.classList.contains("nav-wide")) { root.classList.remove("nav-wide"); return renderNav(); }
    if (el.closest?.(".tools")) { const p = el.closest(".para"); select(null); p.focus(); }
    else if (S.sel && !/^(TEXTAREA|INPUT)$/.test(el.tagName)) select(null);
  }
});

// ── 바뀐 곳 막대
const chgHost = () => h("div", { id: "chg" });
function updateChgBar() {
  const host = $("#chg"); if (!host) return;
  const sec = $("#doc")?.dataset.sec, ids = idsOf(sec).filter((i) => isChg(para(i)));
  if (!ids.length) { root.classList.remove("only-chg"); host.className = ""; swap(host, S.route === "home" ? null : h("p", { class: "nochg" }, "이 장에는 아직 바뀐 곳이 없습니다. 문단을 누르면 고치거나 물을 수 있습니다."), help()); return; }
  const tick = (label, v, on) => h("label", {}, h("input", { type: "checkbox", checked: v, "data-k": label, onchange: (e) => keepSpot(() => on(e.target.checked)) }), label);
  host.className = "chgbar";
  swap(host, h("b", {}, "바뀐 문단 ", h("span", {}, ids.length)),
    tick("바뀐 곳 표시", pref.showChg, (v) => { pref.showChg = v; savePref(); root.classList.toggle("show-chg", v); }),
    tick("지운 글자도 보기", pref.showDel, (v) => { pref.showDel = v; savePref(); root.classList.toggle("show-del", v); }),
    tick("바뀐 문단만 보기", pref.onlyChg, (v) => { pref.onlyChg = v; root.classList.toggle("only-chg", v); }),
    h("div", { class: "mv" }, btn("이전", () => moveChg(-1), "", { "aria-label": "이전 바뀐 곳", "data-k": "cprev" }), btn("다음", () => moveChg(1), "", { "aria-label": "다음 바뀐 곳", "data-k": "cnext" })), help());
}
const help = () => h("span", { class: "sr", id: "para-help" }, "Enter를 누르면 고치기와 질문하기 도구가 열립니다.");
function moveChg(dir) {
  const l = $$(".para.is-chg"), mid = innerHeight / 2, top = (e) => { const r = e.getBoundingClientRect(); return r.top + Math.min(r.height, innerHeight * 0.6) / 2; };
  if (!l.length) return;
  const cur = l.findIndex((e) => e.dataset.id === moveChg.at && Math.abs(top(e) - mid) < innerHeight * 0.5);
  const next = cur >= 0 ? l[(cur + dir + l.length) % l.length] : dir > 0 ? l.find((e) => top(e) > mid) || l[0] : l.filter((e) => top(e) < mid).pop() || l.at(-1);
  moveChg.at = next.dataset.id; next.scrollIntoView({ block: "center" }); next.classList.remove("flash"); void next.offsetWidth; next.classList.add("flash");
}

// ───────── 문단 아래 작업 상자 ─────────
function openBox(id, type) {
  const same = W.open[id] === type; if (same) delete W.open[id]; else W.open[id] = type;
  const el = paraDom(id); select(id);
  if (el) { drawPara(el, para(id)); drawBox(id); if (!same) { const b = $(".p-box", el), f = $("textarea", b); if (f) f.focus({ preventScroll: true }); $(".box", b)?.scrollIntoView({ block: "nearest" }); } }
  renderNav();
}
function closeBox(id) { delete W.open[id]; const el = paraDom(id); if (el) { drawPara(el, para(id)); drawBox(id); el.focus({ preventScroll: true }); } renderNav(); }
function drawBox(id, host) {
  host ||= paraDom(id) && $(".p-box", paraDom(id)); if (!host) return;
  const t = W.open[id], p = para(id); if (t && locked(p)) delete W.open[id];
  host.replaceChildren(); host.closest(".para")?.classList.toggle("has-box", !!W.open[id]);
  if (W.open[id]) host.append({ imp: improveBox, edit: editBox, revs: revsBox }[t](p));
}
const boxHead = (id, title) => h("div", { class: "box-head" }, h("h3", {}, title), h("button", { type: "button", class: "icon-btn", "aria-label": "상자 닫기", onclick: () => closeBox(id) }, icon("close")));
const quoteEl = (q, off) => (q ? h("div", { class: "quote" }, h("span", {}, "“" + q + "”"), off ? btn("빼기", off, "plain") : null) : null);

// 원고에 넣는다. 그사이 바뀌었으면(409) 최신본을 받아 다시 견주게 한다
async function apply(id, base, text, why, ai) {
  const body = { id, base_rev: base, text }; if (why) body.why = why.slice(0, 500); if (ai) body.ai = ai.slice(0, 40);
  try { const r = await mutate("edit", body); const p = takePara(r.para); updatePara(id); return p; }
  catch (e) { if (e.status === 409 && e.body.para) { e.para = takePara(e.body.para); updatePara(id); } throw e; }
}
const done = (id, msg) => { toast(msg, { act: "이력 보기", on: () => { const p = para(id); go(p.sec === "abs" ? "home" : p.sec, id); if (W.open[id] !== "revs") openBox(id, "revs"); } }); const el = paraDom(id); if (el) { el.classList.remove("flash"); void el.offsetWidth; el.classList.add("flash"); } };

// 제안 한 장(고도화·검토가 함께 쓴다)
// r = {status:'run'|'done'|'err'|'stop', live, text, why, warn, model, base, edited, editing, note, err}
function proposal(r, id, redraw, { onDone, onDrop, retry }) {
  if (r.status === "run") { r.liveEl = h("div", { class: "live" }, r.live); return [r.liveEl, h("div", { class: "row" }, h("span", { class: "help busy" }, r.live ? "쓰는 중" : "원고와 맥락을 읽는 중"), btn("멈추기", () => stopRun(r)))]; }
  if (r.status === "err" || r.status === "stop") return [r.live ? h("div", { class: "live" }, r.live) : null, h("p", { class: r.status === "err" ? "err" : "help", role: "alert" }, r.status === "err" ? r.err : "멈췄습니다. 여기까지 나온 글은 반영할 수 없습니다."), h("div", { class: "row" }, retry ? btn("다시 받기", retry) : null, btn("치우기", onDrop, "plain"))];
  const p = para(id), text = r.edited ?? r.text, cmp = h("div"), warn = h("div"), err = h("p", { class: "err", role: "alert" });
  const yes = btn("반영하기", async () => {
    yes.disabled = true; err.textContent = ""; const t = r.edited ?? r.text;
    try { const lock = r.editing && $(`[data-k="pe${id}${r.m || ""}"]`); if (lock) lock.readOnly = true; await apply(id, r.base, t, (r.why || "") + (r.edited != null && r.edited !== r.text ? " (손으로 다듬음)" : ""), r.model); onDone(); done(id, "원고에 반영했습니다."); }
    catch (e) { if (e.para) { r.base = e.para.rev; r.note = conflictText(e.para, "제안"); redraw(); } else { err.textContent = e.message; yes.disabled = false; if (ta) ta.readOnly = false; } }
  }, "apply");
  const fill = () => { const t = r.edited ?? r.text, c = compare(p.text, t, p.kind), same = t.trim() === p.text.trim(); swap(cmp, same ? h("p", { class: "help" }, "지금 원고와 같은 글입니다.") : [c, legend()]); yes.disabled = same || !t.trim(); swap(warn, warnEl(r.edited != null || r.note ? factWarn(p.text, t) : r.warn)); };
  fill();
  let ta = null;
  if (r.editing) { ta = h("textarea", { "aria-label": "제안을 손으로 고치기", "data-k": "pe" + id + (r.m || ""), value: text, oninput: (e) => { r.edited = e.target.value; grow(e.target); clearTimeout(r.tm); r.tm = setTimeout(fill, 250); } }); setTimeout(() => grow(ta)); }
  return [r.note ? h("div", { class: "stale", role: "alert" }, r.note) : null, ta ? [h("span", { class: "lab" }, "제안을 고쳐 쓰기"), ta, h("span", { class: "lab field" }, "지금 원고와 견준 모습")] : null, cmp,
    r.why ? h("p", { class: "why" }, h("b", {}, "이유 "), r.why) : null, warn, err,
    h("div", { class: "row" }, yes, btn(r.editing ? "손질 칸 닫기" : "손으로 고치기", () => { r.editing = !r.editing; redraw(); }), btn("치우기", onDrop, "plain"))];
}
const conflictText = (p, what) => `그사이 ${who(p.by) === "나" ? "다른 창에서" : who(p.by) + " 쪽에서"} 이 문단을 고쳤습니다. 아래는 최신 원고와 ${what}을 다시 견준 것입니다. 그대로 반영하면 먼저 고친 부분이 이 글로 바뀝니다.`;

// 손으로 다듬은 제안을 버리게 될 때는 한 번 묻는다
const keepEdits = (rs, go) => (rs.some((r) => r?.status === "done" && r.edited != null) ? confirmBox("손질한 제안을 버릴까요?", "반영하지 않은 글이 사라집니다.", "버리기", async () => { go(); }, { no: "그대로 두기" }) : go());
function improveBox(p) {
  const id = p.id, st = (W.imp[id] ||= { ins: "", quote: "", runs: {} });
  const hosts = {}, out = h("div", { class: "props" });
  const draw = (m) => { const r = st.runs[m]; if (!r) { hosts[m]?.remove(); delete hosts[m]; return; } hosts[m] ||= out.appendChild(h("section", { class: "prop", "aria-label": MODEL[m] + " 제안" }));
    swap(hosts[m], h("div", { class: "prop-head" }, h("b", {}, MODEL[m] + " 제안"), r.model ? h("span", {}, r.model) : null),
      proposal(r, id, () => draw(m), { retry: () => start([m]), onDrop: () => { delete st.runs[m]; draw(m); renderNav(); }, onDone: () => { delete W.imp[id]; closeBox(id); } })); };
  st.draw = (m) => (m ? draw(m) : Object.keys(st.runs).forEach(draw));
  const start = (ms) => keepEdits(ms.map((m) => st.runs[m]), () => { for (const m of ms) runImprove(id, m); go1.textContent = "다시 받기"; });
  const ta = h("textarea", { id: "ins-" + id, rows: "2", "data-k": "ins" + id, value: st.ins, placeholder: "비워 두면 AI가 알아서 다듬습니다.", oninput: (e) => { st.ins = e.target.value; grow(e.target); }, onkeydown: (e) => { if (isSend(e)) { e.preventDefault(); go1.click(); } } });
  const go1 = btn(Object.keys(st.runs).length ? "다시 받기" : "제안 받기", () => { const ms = pref.imp === "both" ? ["claude", "gpt"] : [pref.imp]; if (ms.some((m) => st.runs[m]?.status === "run")) return toast("지금 제안을 받는 중입니다."); start(ms); }, "dark");
  const box = h("div", { class: "box" }, boxHead(id, "AI로 고도화"),
    st.quote ? quoteEl(st.quote, () => { st.quote = ""; drawBox(id); }) : null,
    h("label", { class: "lab", for: "ins-" + id }, "어떻게 고칠까요?"), ta,
    h("div", { class: "hints" }, ["문장을 짧게", "앞 문단과 자연스럽게 잇기", "근거를 더 분명하게", "말을 쉽게"].map((t) => h("button", { type: "button", onclick: () => { st.ins = ta.value = (ta.value.trim() ? ta.value.trim() + ", " : "") + t; ta.focus(); } }, t))),
    h("div", { class: "row" }, seg("impm-" + id, [["claude", "Claude"], ["gpt", "GPT"], ["both", "둘 다 나란히"]], pref.imp, (v) => { pref.imp = v; savePref(); }, "쓸 AI"), go1),
    h("p", { class: "help" }, "제안은 반영하기를 눌러야 원고에 들어갑니다."), out);
  ["claude", "gpt"].forEach((m) => st.runs[m] && draw(m));
  return box;
}
async function runImprove(id, m) {
  const st = W.imp[id], base = para(id).rev, r = (st.runs[m] = { m, status: "run", live: "", base });
  const redraw = () => { if (W.imp[id] === st && st.runs[m] === r && W.open[id] === "imp" && paraDom(id)) st.draw(m); renderNav(); };
  redraw();
  try {
    const d = await aiCall("ai_improve", { model: m, para_id: id, ...(st.ins.trim() ? { instruction: st.ins.trim() } : {}), ...(st.quote ? { quote: st.quote } : {}) }, r, (t) => { r.live += t; if (r.liveEl?.isConnected) r.liveEl.textContent = r.live; });
    Object.assign(r, { status: "done", text: d.text, why: d.why, warn: d.warn || [], model: d.model || m, base: d.base_rev ?? base });
    const p = para(id); if (p.rev !== r.base) { r.base = p.rev; r.note = conflictText(p, "제안"); }
    say(MODEL[m] + " 제안이 도착했습니다.");
    if (!paraDom(id)) toast(MODEL[m] + " 제안이 도착했습니다.", { act: "보기", on: () => go(p.sec === "abs" ? "home" : p.sec, id) });
  } catch (e) { r.status = e.stopped ? "stop" : "err"; r.err = e.message; }
  redraw();
}
function boxStale(id) { // 상자를 연 사이 문단이 새로 바뀌었다
  const p = para(id), t = W.open[id];
  if (locked(p)) return drawBox(id);
  for (const r of Object.values(W.imp[id]?.runs || {})) if (r.status === "done" && r.base !== p.rev) { r.base = p.rev; r.note = conflictText(p, "제안"); }
  if (t === "imp") W.imp[id]?.draw?.();
  if (t === "edit") W.edit[id]?.stale?.();
  if (t === "revs") drawBox(id);
  for (const it of W.rv[p.sec]?.items || []) if (it.para_id === id && it.status === "done" && it.base !== p.rev) { it.base = p.rev; it.note = conflictText(p, "제안"); drawReview(p.sec); }
}
function editBox(p) {
  const id = p.id, st = (W.edit[id] ||= { text: p.text, why: "", base: p.rev, from: p.text });
  if (st.text === st.from && st.base !== p.rev) Object.assign(st, { text: p.text, from: p.text, base: p.rev });
  const note = h("div"), view = h("div"), err = h("p", { class: "err", role: "alert" });
  const ta = h("textarea", { "data-k": "ed" + id, "aria-label": "문단 고치기", value: st.text, spellcheck: "false", oninput: (e) => { st.text = e.target.value; grow(ta); clearTimeout(st.tm); st.tm = setTimeout(fill, 250); } });
  const yes = btn("반영하기", async () => {
    yes.disabled = true; err.textContent = ""; ta.readOnly = true; // 보내는 동안 쓴 글이 사라지지 않게 잠근다
    try { await apply(id, st.base, st.text, st.why.trim()); delete W.edit[id]; closeBox(id); done(id, "원고에 반영했습니다."); }
    catch (e) { ta.readOnly = false; if (e.para) st.stale(); else err.textContent = e.message; fill(); }
  }, "apply");
  const fill = () => { const c = para(id), same = st.text === c.text; yes.disabled = same || !st.text.trim(); swap(view, same ? null : [h("span", { class: "lab field" }, "지금 원고와 견준 모습"), h("div", { class: "prop" }, compare(c.text, st.text, c.kind), legend()), warnEl(factWarn(c.text, st.text))]); renderNav(); };
  st.stale = () => { const c = para(id); if (st.base === c.rev) return; if (st.text === st.from) { Object.assign(st, { text: c.text, from: c.text, base: c.rev }); ta.value = c.text; grow(ta); return fill(); }
    st.base = c.rev; st.from = c.text; swap(note, h("div", { class: "stale", role: "alert" }, conflictText(c, "내 글"), h("br"), btn("내 글을 버리고 최신 원고에서 다시 쓰기", () => { st.text = ta.value = c.text; grow(ta); swap(note); fill(); }))); fill(); };
  setTimeout(() => { grow(ta); st.stale(); fill(); });
  return h("div", { class: "box" }, boxHead(id, "직접 고치기"), note, ta,
    p.kind === "table" ? h("p", { class: "help" }, "표는 세로 막대(|)로 칸을 나눕니다. 막대 수를 줄마다 같게 지켜 주세요.") : null,
    h("label", { class: "field" }, h("span", {}, "고친 이유 (비워도 됩니다)"), h("input", { class: "inp", "data-k": "ew" + id, value: st.why, maxlength: "200", oninput: (e) => (st.why = e.target.value) })),
    view, err, h("div", { class: "row" }, yes, btn("고치기 그만두기", () => { const quit = () => { delete W.edit[id]; closeBox(id); }; if (st.text === para(id).text) return quit(); confirmBox("쓰던 글을 버릴까요?", "반영하지 않은 글이 사라집니다.", "버리기", async () => quit(), { no: "이어서 쓰기" }); }, "plain")));
}
function revsBox(p) {
  const host = h("div", {}, h("p", { class: "help busy" }, "이력을 불러오는 중입니다"));
  api("revs", { id: p.id }).then(({ revs }) => {
    const l = [...revs].sort((a, b) => new Date(b.at) - new Date(a.at) || b.rev - a.rev);
    if (!l.length) return host.replaceChildren(h("p", { class: "help" }, "아직 고친 적이 없는 문단입니다."));
    host.replaceChildren(...l.map((r) => h("article", { class: "rev" }, h("p", { class: "meta" }, h("b", {}, who(r.by)), ` · ${aiName(r.ai)} · ${fmt(r.at)}`), r.why ? h("p", { class: "why" }, h("b", {}, "이유 "), r.why) : null, compare(r.before || "", r.after || "", p.kind),
      r.before && r.before !== para(p.id).text ? btn("이 수정 전 글로 되돌리기", () => confirmBox("이 수정 전 글로 되돌릴까요?", "지금 글은 이력에 남습니다.", "되돌리기", async () => { await apply(p.id, para(p.id).rev, r.before, "이력에서 되돌림"); toast("되돌렸습니다."); }), "plain") : null)));
  }).catch((e) => host.replaceChildren(h("p", { class: "err" }, e.message)));
  return h("div", { class: "box" }, boxHead(p.id, "고친 이력"), host, isChg(p) ? h("div", { class: "row" }, btn("처음 원고로 되돌리기", () => revert(p.id))) : null);
}
function revert(id) {
  confirmBox("처음 원고로 되돌릴까요?", "지금 글은 지워지지 않고 이력에 남습니다.", "되돌리기", async () => {
    try { const r = await mutate("revert", { id, base_rev: para(id).rev }); takePara(r.para); updatePara(id); toast("처음 원고로 되돌렸습니다."); }
    catch (e) { if (e.status === 409 && e.body.para) { takePara(e.body.para); updatePara(id); throw new Error("그사이 문단이 바뀌었습니다. 최신 글을 확인한 뒤 다시 눌러 주세요."); } throw e; }
  });
}

// ───────── 이 장에서 고도화할 곳 찾기 ─────────
function reviewBox(sec) {
  const r = W.rv[sec];
  if (!r) return btn("이 장에서 고도화할 곳 찾기", () => { W.rv[sec] = { open: true, items: [] }; drawReview(sec); $("#review .btn.dark")?.focus(); });
  const start = () => keepEdits(r.items, () => runReview(sec)), head = h("div", { class: "box-head" }, h("h3", {}, "이 장에서 고도화할 곳"), h("button", { type: "button", class: "icon-btn", "aria-label": "상자 닫기", onclick: () => keepEdits(r.items, () => { stopRun(r); delete W.rv[sec]; drawReview(sec); renderNav(); }) }, icon("close")));
  if (r.status === "run") return h("div", { class: "box" }, head, h("p", { class: "help busy" }, `${MODEL[r.m]}가 이 장을 처음부터 읽고 있습니다. 1분 넘게 걸릴 수 있고, 그동안 다른 장을 읽어도 됩니다`), h("div", { class: "row" }, btn("멈추기", () => stopRun(r))));
  const left = r.items.filter((x) => x.status === "done").length;
  return h("div", { class: "box" }, head,
    r.status === "done" ? h("p", { class: "help" }, r.items.length ? `${r.items.length}곳을 찾았습니다. 남은 제안 ${left}곳. 하나씩 보고 반영할 것만 고르세요.` : "지금 꼭 고칠 곳은 찾지 못했습니다.") : h("p", { class: "help" }, "AI가 이 장을 읽고 고칠 만한 문단을 최대 다섯 곳 골라 제안합니다. 원고는 바뀌지 않습니다."),
    r.err ? h("p", { class: "err", role: "alert" }, r.err) : null,
    r.items.map((it, i) => { const p = para(it.para_id); if (!p) return null;
      return h("section", { class: "prop rv-item", "aria-label": `제안 ${i + 1}` }, h("div", { class: "prop-head" }, h("b", {}, `제안 ${i + 1}`), btn("문단으로 가기", () => jump(it.para_id), "plain")), h("p", { class: "problem" }, it.problem),
        it.status === "applied" ? h("p", { class: "help" }, "반영했습니다.") : it.status === "drop" ? h("p", { class: "help" }, "넘겼습니다.") : proposal(it, it.para_id, () => drawReview(sec), { onDone: () => { it.status = "applied"; drawReview(sec); }, onDrop: () => { it.status = "drop"; drawReview(sec); } })); }),
    h("div", { class: "row" }, seg("rvm-" + sec, [["claude", "Claude"], ["gpt", "GPT"]], pref.rv, (v) => { pref.rv = v; savePref(); }, "쓸 AI"), btn(r.status ? "다시 찾기" : "찾기", start, "dark")));
}
function drawReview(sec) { const host = $("#review"); if (host && S.route === sec) swap(host, reviewBox(sec)); }
async function runReview(sec) {
  const base = new Map(idsOf(sec).map((i) => [i, para(i).rev]));
  const r = (W.rv[sec] = { m: pref.rv, status: "run", items: [], open: true }); drawReview(sec); renderNav();
  try {
    const d = await aiCall("ai_review", { model: r.m, sec }, r, () => {});
    r.items = (d.items || []).filter((x) => base.has(x.para_id)).map((x, i) => ({ ...x, m: "rv" + i, status: "done", model: d.model || r.m, base: base.get(x.para_id) }));
    r.items.forEach((it) => { const p = para(it.para_id); if (p.rev !== it.base) { it.base = p.rev; it.note = conflictText(p, "제안"); } });
    r.status = "done"; say("고도화할 곳을 찾았습니다.");
    if (S.route !== sec) toast(`${secName(sec)}에서 고도화할 곳을 찾았습니다.`, { act: "보기", on: () => go(sec) });
  } catch (e) { r.status = null; r.err = e.stopped ? "" : e.message; }
  if (W.rv[sec] === r) drawReview(sec); renderNav();
}

// ───────── 질문 목록(Q) ─────────
const spotsOf = (q) => [...S.paras.values()].filter((p) => new RegExp(`\\[[^[\\]]*확인 (?:Q[^\\]]*)?${q}(?!\\d)[^\\]]*\\]`).test(p.text));
const openQs = () => (S.meta.questions || []).filter((q) => spotsOf(q.q).length || !q.secs?.length);
function tidyWithAI(q, sure) {
  $$("dialog").forEach((d) => d.close());
  if (!sure && P.q.trim()) return confirmBox("쓰던 질문을 지울까요?", "AI에게 묻기 칸에 아직 보내지 않은 글이 있습니다.", "지우고 정리하기", async () => { setTimeout(() => tidyWithAI(q, true)); }, { no: "그대로 두기" });
  const spot = spotsOf(q.q)[0]; P.pin = spot && S.route === (spot.sec === "abs" ? "home" : spot.sec) ? { para_id: spot.id, quote: "" } : null;
  if (P.run) return toast("답을 받는 중입니다. 끝난 뒤 다시 눌러 주세요.");
  newThread(); P.view = "chat"; P.q = `${q.q}. ${q.title}\n이 질문의 답을 같이 정리해 주세요. 제가 아는 것은 이렇습니다: `;
  setPanel(true, false); drawPanel(); const t = $("#q"); t.focus({ preventScroll: true }); t.setSelectionRange(t.value.length, t.value.length);
}
function questionDialog(qs) {
  const l = qs.map((x) => S.meta.questions.find((q) => q.q === x)).filter(Boolean); if (!l.length) return;
  dialog({ title: l.length > 1 ? "이 자리에 필요한 질문" : `남은 질문 ${l[0].q}`, body: l.map((q) => h("div", { class: "dg-q" }, h("h3", {}, l.length > 1 ? q.q + ". " : "", q.title), h("p", {}, q.body), h("p", { class: "help" }, "원고 위치: " + q.where), h("div", { class: "dg-acts" }, btn("이 질문 AI와 정리하기", () => tidyWithAI(q), "dark")))) });
}
function pageQuestions() {
  const all = S.meta.questions || [], first = all.filter((q) => q.first), rest = all.filter((q) => !q.first);
  const row = (q) => { const sp = spotsOf(q.q); return h("article", {}, h("div", { class: "qn" }, q.q), h("div", {}, h("h3", {}, q.title), h("p", {}, q.body),
    h("div", { class: "spots" }, h("span", {}, "원고 위치: " + q.where), sp.map((p) => h("a", { href: `#/${p.sec === "abs" ? "home" : p.sec}/${p.id}` }, secName(p.sec) + "의 표시 보기")), !sp.length && q.secs?.length ? h("span", {}, "원고에 남은 표시 없음") : null),
    h("div", { class: "row" }, btn("이 질문 AI와 정리하기", () => tidyWithAI(q))))); };
  return [h("header", { class: "pg-head" }, h("h1", { tabindex: "-1" }, "남은 질문"), h("p", {}, "원고의 확인 표시와 이어지는 질문입니다. 아는 것부터 적으면 됩니다. 기억으로 답한 것은 기억이라고 밝히고, 모르는 것은 기록 없음으로 둡니다.")),
    first.length ? [h("h2", { class: "sec-t" }, `먼저 답할 것 ${first.length}개`), h("div", { class: "ql" }, first.map(row))] : null,
    rest.length ? [h("h2", { class: "sec-t" }, `그다음 ${rest.length}개`), h("div", { class: "ql" }, rest.map(row))] : null];
}

// ───────── 교수님께 보낸 질문 ─────────
const askPlace = (a) => { const p = a.para_id && para(a.para_id), r = a.sec === "abs" ? "home" : a.sec; return a.sec && secMeta(a.sec) ? h("a", { href: "#/" + r + (p ? "/" + p.id : "") }, secName(a.sec) + (p ? " 문단 보기" : "")) : h("span", {}, "논문 전체"); };
function pageAsks() {
  const host = h("div", { class: "cards", id: "asks" });
  setTimeout(drawAsks);
  return [h("header", { class: "pg-head" }, h("h1", { tabindex: "-1" }, pageTitle("asks")),
    isMj() ? [h("p", {}, "직접 보내기를 누른 글만 교수님께 갑니다. AI와 나눈 대화는 가지 않습니다."), h("div", { class: "row" }, btn("교수님께 질문 쓰기", () => sendDialog({}), "dark"))]
      : h("p", {}, "총연출이 직접 보낸 질문입니다. 여기에 쓴 답은 총연출에게 보입니다.")), host];
}
function drawAsks() {
  const host = $("#asks"); if (!host) return;
  const l = [...S.asks].sort((a, b) => (isMj() ? 0 : (a.status === "done") - (b.status === "done")) || new Date(b.at) - new Date(a.at));
  if (!l.length) return host.replaceChildren(h("p", { class: "empty" }, isMj() ? "아직 보낸 질문이 없습니다. AI와 이야기하다가 교수님의 결정이 필요한 것이 나오면 보내 보세요." : "아직 받은 질문이 없습니다."));
  swap(host, l.map(isMj() ? sentCard : gotCard));
  if (isMj()) { const fresh = l.filter((a) => a.status === "done" && !a.seen_by_mj && !drawAsks.sent?.has(a.id)); // 화면에 보인 답은 읽음으로 돌린다
    if (fresh.length) setTimeout(() => { if (document.hidden || S.route !== "asks") return; fresh.forEach((a) => { (drawAsks.sent ||= new Set()).add(a.id); mutate("ask_seen", { id: a.id }).then(() => { a.seen_by_mj = true; a.fresh = true; renderNav(); }).catch(() => {}).finally(() => drawAsks.sent.delete(a.id)); }); }, 1500); }
}
const askTop = (a, state) => [h("div", { class: "meta" }, state, h("span", {}, fmt(a.at)), askPlace(a)), h("p", { class: "q" }, a.question), quoteEl(a.quote)];
function sentCard(a) {
  const ok = a.status === "done";
  return h("article", { class: "askc" }, askTop(a, ok ? (!a.seen_by_mj || a.fresh ? h("span", { class: "tag new" }, "새 답") : h("span", { class: "tag draft" }, "답 받음")) : h("span", { class: "tag draft" }, "답 기다리는 중")),
    ok ? h("div", { class: "ans" }, h("small", {}, `교수님의 답 · ${fmt(a.answered_at)}`), h("div", { class: "txt" }, a.answer)) : h("div", { class: "row" }, btn("보낸 질문 거두기", () => confirmBox("보낸 질문을 거둘까요?", "교수님 화면에서도 사라집니다.", "거두기", async () => { await mutate("ask_del", { id: a.id }); S.asks = S.asks.filter((x) => x.id !== a.id); drawAsks(); renderNav(); toast("질문을 거두었습니다."); }), "plain")));
}
function gotCard(a) {
  const ok = a.status === "done", open = !ok || W.ans[a.id] != null, err = h("p", { class: "err", role: "alert" });
  const ta = open ? h("textarea", { rows: "4", "data-k": "an" + a.id, "aria-label": "답 쓰기", placeholder: "답을 써 주세요.", value: W.ans[a.id] ?? "", oninput: (e) => { W.ans[a.id] = e.target.value; b.disabled = !e.target.value.trim(); } }) : null;
  const b = btn(ok ? "고친 답 보내기" : "답 보내기", async () => { b.disabled = true; ta.readOnly = true; try { const r = await mutate("ask_answer", { id: a.id, answer: ta.value.trim() }); delete W.ans[a.id]; Object.assign(S.asks.find((x) => x.id === a.id) || a, r.ask); drawAsks(); renderNav(); toast("답을 보냈습니다."); } catch (e) { err.textContent = e.message; b.disabled = false; ta.readOnly = false; } }, "dark", { disabled: !(W.ans[a.id] || "").trim() });
  return h("article", { class: "askc" }, askTop(a, h("span", { class: "tag " + (ok ? "draft" : "new") }, ok ? "답 보냄" : "답할 것")),
    ok && !open ? [h("div", { class: "ans" }, h("small", {}, `내 답 · ${fmt(a.answered_at)}`), h("div", { class: "txt" }, a.answer)), h("div", { class: "row" }, btn("답 고치기", () => { W.ans[a.id] = a.answer; drawAsks(); $(`[data-k="an${a.id}"]`)?.focus(); }, "plain"))] : null,
    open ? [ta, err, h("div", { class: "row" }, b, ok ? btn("고치지 않기", () => { delete W.ans[a.id]; drawAsks(); }, "plain") : null)] : null);
}
// 보내기 전에 교수에게 실제로 가는 글을 그대로 보여 준다
function sendDialog({ question, sec, para_id, quote, onSent }) {
  const st = question == null && W.send ? W.send : { question: question || "", sec: sec || null, para_id: para_id || null, quote: quote || "" };
  let sent = false;
  const err = h("p", { class: "err", role: "alert" }), ta = h("textarea", { id: "sendq", rows: "5", value: st.question, placeholder: "교수님께 여쭤볼 것을 써 주세요.", oninput: (e) => { st.question = e.target.value; b.disabled = !st.question.trim(); } });
  const loc = h("div"), drawLoc = () => { const p = st.para_id && para(st.para_id); swap(loc, st.sec ? h("p", { class: "help" }, `함께 가는 위치: ${secName(st.sec)}${p ? ` · 문단 “${cut(plain(p.text), 36)}”` : ""}`) : h("p", { class: "help" }, "함께 가는 위치: 논문 전체"), quoteEl(st.quote, () => { st.quote = ""; drawLoc(); })); };
  const b = btn("교수님께 보내기", async () => {
    b.disabled = true; err.textContent = ""; ta.readOnly = true;
    try { const r = await mutate("ask_prof", { sec: st.sec || "home", ...(st.para_id ? { para_id: st.para_id } : {}), ...(st.quote ? { quote: st.quote } : {}), question: st.question.trim() }); S.asks = [r.ask, ...S.asks.filter((x) => x.id !== r.ask.id)]; sent = true; W.send = null; d.shut(); onSent?.(); drawAsks(); renderNav(); toast("교수님께 보냈습니다. 답이 오면 목차에 표시됩니다."); }
    catch (e) { err.textContent = e.message; b.disabled = false; ta.readOnly = false; }
  }, "dark", { disabled: !st.question.trim() });
  drawLoc();
  const d = dialog({ title: "교수님께 보낼 글", body: [h("p", {}, "아래 칸의 글과 위치만 전달됩니다. AI와 나눈 대화는 전달되지 않습니다."), h("label", { class: "field", for: "sendq" }, h("span", {}, "교수님이 받는 글 (고칠 수 있습니다)"), ta), loc, err], acts: [b, btn("보내지 않기", () => d.shut())], onclose: () => { W.send = !sent && st.question.trim() && st.question !== (question || "") ? st : null; } });
  setTimeout(() => ta.focus());
}

// ───────── 독립 판정 안내 ─────────
function gateDialog() {
  const seen = () => { store.set("un19.gate.seen", "1"); d.shut(); };
  const sure = (value, title, text, yes) => { d.shut(); confirmBox(title, [text, "한 번 고르면 되돌릴 수 없습니다."], yes, async () => { await mutate("gate", { value }); store.set("un19.gate.seen", "1"); await refresh(); toast("가려 둔 곳을 모두 열었습니다."); }, { no: "돌아가기" }); };
  const d = dialog({ title: "독립 판정표를 먼저 써 주세요", stack: true, onclose: () => store.set("un19.gate.seen", "1"), body: [
    h("p", {}, "이 논문은 두 사람이 따로 판정한 결과를 견줍니다. 그래서 원고에 적힌 앞선 판정을 보기 전에 독립 판정표를 먼저 작성해야 합니다."),
    h("p", {}, "판정 결과가 든 문장과 표만 가려 두었습니다. 나머지는 모두 읽을 수 있습니다.")],
    acts: [btn("아직 안 했어요 (가린 채로 읽기)", seen, "dark"),
      btn("판정표를 다 작성했어요", () => sure("done", "판정표를 다 작성하셨나요?", "가려 둔 판정 결과가 모두 열립니다. 판정표를 끝까지 채우고 저장한 뒤에 눌러 주세요.", "네, 다 작성했습니다")),
      btn("이미 원고를 읽었어요", () => sure("read", "원고를 이미 읽으셨나요?", "가려 둔 곳이 모두 열리고, 원고를 먼저 읽은 것으로 남습니다. 논문에는 그 사실대로 적게 됩니다.", "네, 이미 읽었습니다"))] });
}

// ───────── 설정 ─────────
function pageSettings() {
  const ok = (f) => f.closest("form")?.reset();
  const pw = form([h("input", { type: "text", name: "username", autocomplete: "username", value: S.me.id, hidden: true }), pwField("지금 비밀번호", "current", "current-password", "cur1"), pwField("새 비밀번호 (8자 이상)", "password", "new-password", "npw"), pwField("새 비밀번호 한 번 더", "again", "new-password", "npw2")], "비밀번호 바꾸기", async (v) => {
    checkPw(v); const r = await mutate("password", { current: v.current, password: v.password }); S.token = r.token; store.set(TOKEN_KEY, r.token); ok($("[name=again]", pw)); toast("비밀번호를 바꿨습니다. 다른 기기에서는 다시 로그인해야 합니다.");
  });
  const rec = form([pwField("지금 비밀번호", "current", "current-password", "cur2")], "새 복구 코드 받기", async (v) => {
    const r = await mutate("newrecovery", { current: v.current }); ok($("[name=current]", rec));
    const d = dialog({ title: "새 복구 코드", firm: true, body: [h("p", {}, "지금 한 번만 보여 드립니다. 예전 코드는 이제 쓸 수 없습니다."), recoveryBody(r.recovery)], acts: [btn("복사하거나 저장했습니다", () => d.shut(), "dark")] });
  });
  $$(".btn.big", pw).concat($$(".btn.big", rec)).forEach((b) => b.classList.remove("big"));
  return [h("header", { class: "pg-head" }, h("h1", { tabindex: "-1" }, "설정")), h("div", { class: "sets" },
    h("section", {}, h("div", { class: "privacy" }, isMj()
      ? "AI에게 물은 질문과 답은 본인만 볼 수 있습니다. 교수님께는 직접 보내기를 누른 글만 갑니다."
      : "총연출의 AI 질문은 교수님께 보이지 않습니다. 내용은 물론 질문을 했는지, 몇 개인지도 이 작업실 어디에도 나오지 않습니다. 교수님의 AI 질문도 총연출에게 보이지 않습니다.")),
    !isMj() && S.mjGate ? h("section", {}, h("h2", {}, "총연출의 독립 판정"), h("p", {}, { pending: "아직 판정 전입니다. 총연출 화면에서는 판정 결과가 든 곳을 가려 두었습니다.", done: "판정표를 먼저 다 쓴 뒤에 원고 전체를 열었습니다.", read: "판정표보다 원고를 먼저 읽었다고 답했습니다. 논문에 그 사실을 적어야 합니다." }[S.mjGate] || "")) : null,
    h("section", {}, h("h2", {}, "원고 내려받기"), h("p", {}, "지금 화면의 최신 원고를 글 파일(.md)로 받습니다."), h("div", { class: "row" }, btn("현재본 받기", () => saveFile(`논문_현재본_${stamp()}.md`, exportAll())), btn("바뀐 문단 목록 받기", () => { const t = exportChanged(); t ? saveFile(`논문_바뀐문단_${stamp()}.md`, t) : toast("아직 바뀐 문단이 없습니다."); }))),
    h("section", {}, h("h2", {}, "비밀번호 바꾸기"), pw),
    h("section", {}, h("h2", {}, "새 복구 코드 받기"), h("p", {}, "복구 코드를 잃어버렸거나 다른 사람이 봤을 때 새로 받습니다."), rec),
    isMj() ? null : h("section", {}, h("h2", {}, "총연출 초대 다시 만들기"), h("p", {}, "총연출이 비밀번호와 복구 코드를 모두 잃어버렸을 때만 씁니다. 총연출의 지난 질문 기록이 있다면 모두 지워지고 되살릴 수 없습니다."), btn("초대 다시 만들기", () => confirmBox("총연출 초대를 다시 만들까요?", ["총연출의 지금 비밀번호는 바로 쓸 수 없게 됩니다.", "이전 질문 기록이 지워집니다. 누구도 되살리거나 볼 수 없습니다."], "지우고 새로 만들기", async () => {
      const r = await mutate("reinvite"), link = location.origin + location.pathname + location.search + "#i=" + encodeURIComponent(r.code);
      setTimeout(() => { const d = dialog({ title: "새 초대 링크", firm: true, body: [h("p", {}, "이 링크를 총연출에게만 보내 주세요. 한 번 쓰면 끝나고, 이 창을 닫으면 다시 볼 수 없습니다."), h("div", { class: "codebox link" }, link)], acts: [btn("링크 복사하기", () => copy(link, "초대 링크를 복사했습니다."), "dark"), btn("닫기", () => d.shut())] }); });
    }))),
    h("section", {}, h("h2", {}, "로그아웃"), h("p", {}, "함께 쓰는 컴퓨터라면 꼭 로그아웃해 주세요."), btn("로그아웃", () => (dirtyAny() ? confirmBox("로그아웃할까요?", "아직 반영하거나 보내지 않은 글이 사라집니다.", "로그아웃", async () => setTimeout(logout)) : logout()))))];
}
const secHead = (s) => (/^\d+장$/.test(s.no) ? `## ${s.no.replace("장", ".")} ${s.title}` : /^부록/.test(s.no) ? `## ${s.no}. ${s.title}` : `## ${s.title}`);
function exportAll() {
  const m = S.meta, out = [`# ${m.title}`, m.subtitle, `> 내려받은 때: ${fmt(Date.now())}${[...S.paras.values()].some(locked) ? " · 독립 판정 전이라 가려진 곳이 있습니다" : ""}`];
  for (const s of m.sections) { out.push(secHead(s)); for (const i of idsOf(s.id)) { const p = para(i); out.push(p.kind === "h3" ? "### " + p.text.replace(/^#+\s*/, "") : p.text); } }
  return out.filter(Boolean).join("\n\n") + "\n";
}
function exportChanged() {
  const l = S.meta.sections.flatMap((s) => idsOf(s.id).map(para).filter(isChg)); if (!l.length) return "";
  return [`# 바뀐 문단 ${l.length}곳`, `> 내려받은 때: ${fmt(Date.now())}`, ...l.flatMap((p, i) => [`## ${i + 1}. ${secName(p.sec)} (${p.id})`, `${ROLE[p.by] || ""} · ${aiName(p.ai)} · ${fmt(p.edited_at)}`, "### 처음 원고", p.orig, "### 지금 원고", p.text])].join("\n\n") + "\n";
}

// ───────── 오른쪽 AI 패널 ─────────
const P = { q: "", msgs: [], tid: null, title: "", threads: null, view: "chat", pin: null, run: null };
function resetPanel() { Object.assign(P, { q: "", msgs: [], tid: null, title: "", threads: null, view: "chat", pin: null, run: null }); loadThreads.p = null; }
function newThread() { Object.assign(P, { msgs: [], tid: null, title: "" }); }
const curSec = () => (PAGES[S.route] && S.route !== "home" ? null : S.route === "home" ? "abs" : S.route);
function where() {
  const pid = P.pin?.para_id || (curSec() && S.here), p = pid && para(pid);
  return { sec: p?.sec || curSec() || "home", para_id: p?.id || null, quote: P.pin?.quote || "", p };
}
async function loadThreads(force) {
  if (loadThreads.p && !force) return loadThreads.p;
  loadThreads.p = api("threads").then((r) => { P.threads = (r.threads || []).sort((a, b) => new Date(b.updated_at) - new Date(a.updated_at)); if (P.view === "list") drawMsgs(); }).catch((e) => { loadThreads.p = null; if (P.view === "list") toast(e.message); });
  return loadThreads.p;
}
const busyMsg = () => { if (P.run) toast("답을 받는 중입니다. 멈추거나 끝난 뒤에 옮겨 주세요."); return !!P.run; };
function buildPanel() {
  $("#panel").replaceChildren(
    h("div", { class: "pn-head" }, h("h2", {}, "AI에게 묻기"), btn("이전 대화", () => { if (busyMsg()) return; P.view = P.view === "list" ? "chat" : "list"; if (P.view === "list") loadThreads(true); drawPanel(); }, "plain", { id: "thrbtn" }), btn("새 대화", () => { if (busyMsg()) return; newThread(); P.view = "chat"; drawPanel(); $("#q").focus(); }, "plain"),
      h("button", { type: "button", class: "icon-btn", id: "pnclose", "aria-label": "패널 닫기", onclick: () => setPanel(false, true) }, icon("close"))),
    h("div", { class: "where", id: "where" }),
    h("p", { class: "only-me" }, icon("lock"), "이 질문과 답은 본인만 볼 수 있습니다."),
    h("div", { class: "msgs", id: "msgs", tabindex: "0", role: "log", "aria-label": "대화", "aria-live": "off" }),
    h("div", { class: "ex", id: "ex", role: "group", "aria-label": "예시 질문" }),
    h("div", { class: "composer", id: "composer" }));
  drawPanel();
}
function drawPanel() { drawMsgs(); drawComposer(); drawExamples(); updateWhere(); }
function updateWhere() {
  const box = $("#where"); if (!box) return; const w = where(), pinned = !!P.pin, noDoc = !curSec() && !pinned;
  $$(".para.here").forEach((e) => e.classList.remove("here")); if (S.here && !pinned) paraDom(S.here)?.classList.add("here");
  const sig = [w.sec, w.para_id, w.quote, pinned, noDoc, w.p?.rev].join("|"); if (box.dataset.sig === sig) return; box.dataset.sig = sig;
  box.classList.toggle("pin", pinned);
  const head = w.p && idsOf(w.sec).slice(0, idsOf(w.sec).indexOf(w.para_id) + 1).filter((i) => para(i).kind === "h3").pop();
  swap(box, h("div", { class: "l" }, h("span", {}, pinned ? (w.quote ? "고른 글에 대해 묻습니다" : "고른 문단에 대해 묻습니다") : "지금 보고 있는 곳"), pinned ? btn("고정 풀기", () => { select(null); }, "plain") : null),
    noDoc ? h("b", {}, "논문 전체") : [h("b", {}, secName(w.sec), head ? " · " + cut(plain(para(head).text), 24) : ""), w.quote ? h("span", { class: "sn" }, "“" + cut(w.quote, 120) + "”") : w.p && w.p.kind !== "h3" ? h("span", { class: "sn" }, cut(plain(w.p.text), 90)) : null]);
}
function drawExamples() {
  const ex = $("#ex"); if (!ex) return; const l = P.view === "chat" ? secMeta(curSec() || "abs")?.chips || [] : [];
  ex.hidden = !l.length; ex.classList.toggle("strip", P.msgs.length > 0);
  swap(ex, l.map((t) => h("button", { type: "button", onclick: () => ask(t) }, t)));
}
function drawComposer() {
  const c = $("#composer"); c.hidden = P.view === "list"; if (c.hidden) return;
  const ta = h("textarea", { id: "q", rows: "2", "data-k": "q", "aria-label": "AI에게 물을 것", placeholder: "이 부분에서 궁금한 것을 물어보세요.", value: P.q, oninput: (e) => { P.q = e.target.value; grow(ta, 180); }, onkeydown: (e) => { if (isSend(e)) { e.preventDefault(); ask(); } } });
  swap(c, ta, h("div", { class: "row" }, seg("pmodel", [["claude", "Claude"], ["gpt", "GPT"]], pref.model, (v) => { pref.model = v; savePref(); }, "답할 AI"), P.run ? btn("멈추기", () => stopRun(P.run), "", { "data-k": "send" }) : btn("묻기", () => ask(), "dark", { "data-k": "send" })),
    h("div", { class: "tail" }, h("span", {}, "Enter 전송, Shift+Enter 줄바꿈"), isMj() ? btn("교수님께 직접 쓰기", () => { const w = where(); sendDialog(W.send ? {} : { question: "", sec: curSec() || P.pin ? w.sec : null, para_id: P.pin?.para_id, quote: w.quote }); }, "plain") : null));
  setTimeout(() => grow(ta, 180));
}
function drawMsgs() {
  const m = $("#msgs"); if (!m) return;
  $("#thrbtn").textContent = P.view === "list" ? "대화로 돌아가기" : "이전 대화";
  if (P.view === "list") {
    if (!P.threads) return m.replaceChildren(h("p", { class: "help busy" }, "지난 대화를 불러오는 중입니다"));
    if (!P.threads.length) return m.replaceChildren(h("p", { class: "m-empty" }, "지난 대화가 없습니다."));
    return m.replaceChildren(h("ul", { class: "thr" }, P.threads.map((t) => h("li", {}, h("button", { type: "button", class: "t", onclick: () => { Object.assign(P, { tid: t.id, title: t.title, msgs: t.msgs.map((x, i) => ({ ...x, sec: x.sec ?? t.msgs[i - 1]?.sec })), view: "chat" }); drawPanel(); m.scrollTop = m.scrollHeight; } }, t.title || "제목 없는 대화", h("small", {}, [secName(t.sec), fmt(t.updated_at)].filter(Boolean).join(" · "))),
      btn("지우기", () => confirmBox("이 대화를 지울까요?", "지운 대화는 되살릴 수 없습니다.", "지우기", async () => { await api("thread_del", { id: t.id }); P.threads = P.threads.filter((x) => x.id !== t.id); if (P.tid === t.id) newThread(); drawMsgs(); toast("대화를 지웠습니다."); }), "plain", { "aria-label": `${t.title || "대화"} 지우기` })))));
  }
  m.replaceChildren(...(P.msgs.length ? P.msgs.map(msgEl) : [h("div", { class: "m-empty" }, h("b", {}, "읽다가 궁금한 것을 바로 물어보세요"), "논문의 배경과 자료를 아는 AI가 답합니다. 문단을 누르거나 글자를 드래그하면 그 부분을 두고 묻습니다.")]));
}
function msgEl(x) {
  if (x.r === "u") return (x.el = h("div", { class: "m-u" }, x.quote ? h("small", {}, "“" + cut(x.quote, 100) + "”") : x.sec && secMeta(x.sec) ? h("small", {}, secName(x.sec)) : null, x.t));
  const body = x.busy && !x.t ? h("p", { class: "help busy" }, "원고와 맥락을 읽는 중") : fitTables(md(x.t, { breaks: true }));
  const name = x.model ? (/gpt/i.test(x.model) ? "GPT" : /claude/i.test(x.model) ? "Claude" : x.model) : "AI";
  const el = h("div", { class: "m-a" }, x.t || x.busy ? body : null, x.err ? h("p", { class: "err", role: "alert" }, x.err) : null, x.stopped ? h("p", { class: "help" }, "중간에 멈춘 답입니다.") : null,
    x.retry ? h("div", { class: "row" }, btn("다시 묻기", x.retry)) : null,
    x.busy ? null : x.t ? h("div", { class: "foot" }, h("span", {}, isMj() ? `${name}의 답입니다. 교수님의 공식 답변이 아닙니다.` : `${name}의 답입니다. 원고에 쓰기 전에 확인해 주세요.`), btn("복사", () => copy(x.t), "plain")) : null,
    x.need && isMj() ? h("div", { class: "need" }, h("b", {}, "교수님께 직접 여쭤볼 내용이에요"), h("p", {}, x.need), x.sent ? "교수님께 보냈습니다." : btn("교수님께 보내기", () => sendDialog({ question: x.need, sec: x.sec, para_id: x.para_id, quote: "", onSent: () => { x.sent = true; const n = msgEl(x); n && drawMsgs(); } }))) : null);
  return (x.el = el);
}
async function ask(text) {
  const q = (text ?? P.q).trim(); if (!q) return $("#q")?.focus(); if (busyMsg()) return;
  const w = where(), u = { r: "u", t: q, quote: w.quote, sec: w.sec, at: Date.now() }, a = { r: "a", t: "", busy: true, model: pref.model, sec: w.sec, para_id: w.para_id };
  if (P.msgs.at(-1)?.err) P.msgs.splice(-2); // 실패한 물음은 새 물음으로 바꾼다
  P.view = "chat"; P.msgs.push(u, a); if (text == null) P.q = ""; const run = (P.run = {}), tid = P.tid;
  drawPanel(); const box = $("#msgs"); box.scrollTop = box.scrollHeight;
  let tm = 0; const paint = () => { tm = 0; const old = a.el; if (!old?.isConnected) return; const stick = box.scrollHeight - box.scrollTop - box.clientHeight < 60; old.replaceWith(msgEl(a)); if (stick) box.scrollTop = box.scrollHeight; };
  try {
    const d = await aiCall("ai_ask", { model: pref.model, q, sec: w.sec, ...(w.para_id ? { para_id: w.para_id } : {}), ...(w.quote ? { quote: w.quote } : {}), ...(tid ? { thread_id: tid } : {}) }, run, (t) => { a.t += t; if (!tm) tm = setTimeout(paint, 90); });
    a.model = d.model || a.model; a.need = d.need || null;
    if (d.thread) { P.tid = d.thread.id; P.title = d.thread.title; const t = { id: P.tid, title: P.title, sec: d.thread.sec || w.sec, updated_at: d.thread.updated_at || Date.now(), msgs: d.thread.msgs || P.msgs.map(({ r, t, model, quote, sec, at }) => ({ r, t, model, quote, sec, at })) }; if (P.threads) P.threads = [t, ...P.threads.filter((x) => x.id !== t.id)]; }
    say("답이 도착했습니다.");
  } catch (e) { if (e.stopped) a.stopped = true; else { a.err = e.message; a.retry = () => { P.msgs.splice(-2); ask(q); }; } }
  clearTimeout(tm); a.busy = false; if (P.run === run) P.run = null; if (!S.me || !$("#panel")) return;
  paint(); if (a.need) box.scrollTop = box.scrollHeight; drawComposer();
}
function askAbout(id, quote = "") { select(id, { pin: false }); P.pin = { para_id: id, quote }; P.view = "chat"; setPanel(true, false); drawPanel(); $("#q")?.focus({ preventScroll: true }); }

// ───────── 스크롤로 지금 보는 문단 찾기 ─────────
function track() {
  const line = innerHeight * 0.36; let best = null;
  if ($("#doc")) for (const el of $$("#doc > .para")) { const r = el.getBoundingClientRect(); if (!r.height) continue; if (r.top <= line) best = el; else { best ||= el; break; } }
  const id = best?.dataset.id || null; if (id !== S.here) { S.here = id; updateWhere(); }
}
addEventListener("scroll", () => { S.lastY = scrollY; hideSel(); if (track.f) return; track.f = requestAnimationFrame(() => { track.f = 0; if (S.meta && $("#doc")) track(); }); }, { passive: true });
addEventListener("resize", () => { hideSel(); if (S.meta && $("#doc")) track(); });

// ───────── 글자를 고르면 뜨는 메뉴 ─────────
function hideSel() { const m = $("#selmenu"); if (m) m.hidden = true; root.classList.remove("picking"); }
function picked() {
  const s = getSelection(); if (!s || s.isCollapsed || !s.rangeCount) return null;
  const r = s.getRangeAt(0).cloneRange(), at = (n) => (n.nodeType === 1 ? n : n.parentElement)?.closest(".p-body");
  const body = at(r.startContainer); if (!body) return null;
  if (at(r.endContainer) !== body) r.setEnd(body, body.childNodes.length);
  const f = r.cloneContents(); f.querySelectorAll(".gone").forEach((x) => x.remove());
  const quote = f.textContent.replace(/\s+/g, " ").trim().slice(0, 1200); if (quote.length < 2) return null;
  return { id: body.closest(".para").dataset.id, quote, rect: r.getBoundingClientRect() };
}
function onPick(touch) {
  if (!S.meta || document.querySelector("dialog[open]")) return; const k = picked(); if (!k) return hideSel();
  if (P.pin?.quote !== k.quote || P.pin?.para_id !== k.id) { select(k.id, { pin: false }); P.pin = { para_id: k.id, quote: k.quote }; updateWhere(); }
  let m = $("#selmenu"); if (!m) document.body.append((m = h("div", { id: "selmenu", role: "toolbar", "aria-label": "고른 글로 할 일" })));
  m.className = "selmenu" + (touch ? " touch" : ""); const off = () => { hideSel(); getSelection().removeAllRanges(); };
  swap(m, h("button", { type: "button", onclick: () => { off(); askAbout(k.id, k.quote); } }, "질문하기"),
    locked(para(k.id)) ? null : h("button", { type: "button", onclick: () => { off(); (W.imp[k.id] ||= { ins: "", quote: "", runs: {} }).quote = k.quote; delete W.open[k.id]; openBox(k.id, "imp"); } }, "AI로 고도화"),
    isMj() ? h("button", { type: "button", onclick: () => { off(); sendDialog({ question: "", sec: para(k.id).sec, para_id: k.id, quote: k.quote }); } }, "교수님께 묻기") : null);
  m.hidden = false; root.classList.add("picking");
  if (!touch) { const w = m.offsetWidth, below = k.rect.bottom + 8 + 44 < innerHeight; m.style.left = Math.max(8, Math.min(k.rect.left, innerWidth - w - 8)) + "px"; m.style.top = (below ? k.rect.bottom + 8 : Math.max(64, k.rect.top - 50)) + "px"; }
}
document.addEventListener("pointerup", (e) => { if (e.target.closest?.("#selmenu") || e.pointerType === "touch") return; setTimeout(() => onPick(false)); });
document.addEventListener("selectionchange", () => { if (!matchMedia("(hover:none)").matches) return; clearTimeout(onPick.t); onPick.t = setTimeout(() => onPick(true), 450); });

// ───────── 시작 ─────────
// 다른 탭에서 로그아웃하거나 다른 사람이 들어오면 이 탭도 닫는다
store.set("un19.t", "1"); const keeps = store.get("un19.t") === "1"; // 저장이 막힌 브라우저에서는 견줄 것이 없다
const sync = () => { if (keeps && S.token && store.get(TOKEN_KEY) !== S.token) expired(); };
addEventListener("storage", sync); addEventListener("pageshow", sync); addEventListener("focus", sync);
history.scrollRestoration = "manual";
const poll = () => { if (!document.hidden && S.token && S.meta && $("#main")) refresh().catch(() => {}); };
document.addEventListener("visibilitychange", poll); setInterval(poll, 45000);
document.addEventListener("focusout", () => setTimeout(() => { if (S.late && !typingInMain()) renderPage({ keep: true }); }, 200));
(async () => {
  const code = inviteCode(); S.token = store.get(TOKEN_KEY);
  if (code) return showInvite(code);
  if (!S.token) return showLogin();
  try { await enter(S.token); }
  catch (e) { if (e.status === 401 || !S.token) return; gatehouse("작업실을 열지 못했습니다", e.message, btn("다시 열기", () => location.reload(), "dark big"), h("div", { class: "gh-links" }, btn("로그인 화면으로", () => { S.token = null; store.set(TOKEN_KEY, null); showLogin(); }, "plain"))); }
})();
})();
