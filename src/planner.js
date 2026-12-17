// Journey day planner: a calendar-style timeline of the whole trip.
// Times are absolute minutes from midnight of the departure day (so 1500 = 01:00 the next day).
// Columns: clock gutter · the train's timetable (stations with arrival times) · my plan (blocks I draw).
// Fixed things — meals served by the conductor, lights-out 23:00–07:00 — are shown as bands behind the plan.
import { STAFF } from './data.js';

export const PT = {
  focus: { zh: '专注', ru: 'Работа', ico: '💻', col: '#d71920' },
  read: { zh: '阅读', ru: 'Чтение', ico: '📖', col: '#2f6fd0' },
  view: { zh: '看风景', ru: 'Пейзаж', ico: '🌲', col: '#23915f' },
  nap: { zh: '午睡', ru: 'Сон', ico: '😴', col: '#6c58c9' },
  wash: { zh: '洗漱', ru: 'Умывание', ico: '🪥', col: '#1f9dbd' },
  free: { zh: '自由', ru: 'Отдых', ico: '☕', col: '#7d848c' },
  study: { zh: '学习', ru: 'Учёба', ico: '📚', col: '#e0861e' },
  daze: { zh: '发呆', ru: 'Задумался', ico: '😶', col: '#4f9aa6' },
};
export const PT_INFO = {
  focus: '番茄钟只在这段时间里走。',
  read: '桌上会摆一本书，安安静静看一会儿。',
  view: '拉开窗帘，看窗外的风景。',
  nap: '到点自动小睡，时间一到自己醒来。不想睡就点「跳过这项」。',
  wash: '到点会提醒你。按 G（或点提示里的「去洗漱」）去洗手间洗漱；有洗漱用品效果更好，晚上夜间小推车（22:00）上可以买。',
  free: '自由时间：喝茶、聊天、走走、吃点零食。',
  study: '学习时间：笔记本留在桌上，安心学一会儿。',
  daze: '发呆：拉开窗帘，合上笔记本，什么也不做，看着窗外放空。',
};
export const fmtHM = m => { const r = ((Math.round(m) % 1440) + 1440) % 1440; return String(r / 60 | 0).padStart(2, '0') + ':' + String(r % 60).padStart(2, '0'); };
const dayWord = (m, dep) => { const d = Math.floor(m / 1440) - Math.floor(dep / 1440); return d === 0 ? '今天' : d === 1 ? '明天' : d === 2 ? '后天' : `第 ${d + 1} 天`; };
export const blockAt = (blocks, m) => blocks.find(b => m >= b.s && m < b.e) || null;
export const nextBlock = (blocks, m) => blocks.filter(b => b.s > m).sort((a, b) => a.s - b.s)[0] || null;
const snap = (m, q = 5) => Math.round(m / q) * q;
// stable ids: the same routine regenerated after a restart keeps its ids
const mk = (type, s, e, title = '') => ({ id: 'b' + type + snap(s), type, s: snap(s), e: snap(e), title, tasks: [], done: null });

export function fixedItems(a, b) {
  const out = [];
  for (let d = Math.floor(a / 1440) - 1; d <= Math.floor(b / 1440); d++) {
    const base = d * 1440;
    out.push({ kind: 'sleep', s: base + 23 * 60, e: base + 31 * 60, zh: '熄灯睡觉', ico: '🌙' });
    for (const st of STAFF) {
      if (st.id === 'night') continue;
      const [h, m] = st.t.split(':').map(Number), dur = st.menu ? 40 : st.id === 'tea' ? 15 : 10;
      out.push({ kind: 'meal', id: st.id, s: base + h * 60 + m, e: base + h * 60 + m + dur, zh: st.zh.replace(/（.*?）/, ''), ico: st.menu ? '🍽' : st.id === 'tea' ? '🍵' : '🛏' });
    }
  }
  return out.filter(f => f.e > a && f.s < b);
}

// The automatic routine of a long train day: scenery in the fresh morning, a nap after lunch, free time between,
// reading in the evening, a walk on the platform at long stops; never over meals or the night.
export function autoPlan(ctx) {
  const a = snap(ctx.dep + 15), b = snap(ctx.dep + ctx.dur - 20);
  const fixed = fixedItems(a, b).map(f => [Math.max(a, f.s), Math.min(b, f.e)]);
  const blocks = [];
  for (const st of ctx.stations) {
    if (!st.stop || st.dwell < 15 || st.t < a || st.t + st.dwell > b) continue;
    if (fixed.some(([s, e]) => st.t < e && st.t + st.dwell > s)) continue;
    blocks.push(mk('free', st.t, st.t + st.dwell, `站台散步 · ${st.zh}`)); fixed.push([st.t, st.t + st.dwell]);
  }
  fixed.sort((x, y) => x[0] - y[0]);
  const free = []; let t = a;
  for (const [s, e] of fixed) { if (s > t) free.push([t, s]); t = Math.max(t, e); }
  if (b > t) free.push([t, b]);
  for (const [s, e] of free) {
    let t = snap(s), k = 0;
    while (e - t >= 12) {
      const hod = ((t % 1440) + 1440) % 1440 / 60;
      let type, len, title = '';
      if (hod >= 7 && hod < 7.5) { type = 'wash'; len = Math.round((7.5 - hod) * 60); title = '早晨洗漱 · 叠被子'; }
      else if (hod >= 13 && hod < 14 && ctx.dur > 360) { type = 'nap'; len = 45; }
      else if (hod >= 22.5 && hod < 23.2) { type = 'wash'; len = Math.min(25, e - t); title = '睡前洗漱 · 刷牙'; }
      else if (hod >= 21) { type = 'free'; len = e - t; title = hod < 22 ? '整理床铺 · 等夜宵' : '聊天 · 听歌 · 发呆'; }
      else if (hod >= 19) { if (k % 2 === 0) { type = 'read'; len = 60; } else { type = 'view'; len = 25; title = '傍晚的窗外'; } }
      else if (k % 2 === 0) { type = 'view'; len = 40; title = hod < 10 ? '晨光' : '窗外风景'; }
      else { type = 'free'; len = 45; title = hod < 12 ? '喝茶 · 听歌' : '车厢里走走 · 吃点零食'; }
      len = Math.min(len, e - t); if (len < (type === 'wash' ? 12 : 20)) break;
      blocks.push(mk(type, t, t + len, title)); t = snap(t + len); k++;
    }
  }
  return blocks.sort((x, y) => x.s - y.s);
}

const CSS = `
#dlgPlan .box{width:min(1100px,96vw);height:min(860px,92vh);padding:0;display:flex;flex-direction:column;overflow:hidden}
.pl-head{display:flex;align-items:center;gap:14px;padding:16px 20px 12px;border-bottom:1px solid #ffffff14}
.pl-head h3{margin:0;font-size:17px}.pl-head .s{color:#9aa3ad;font-size:12.5px;margin-top:2px}
.pl-head .sp{flex:1}.pl-head button{padding:6px 12px}
.pl-brush{display:flex;gap:6px;padding:10px 20px;border-bottom:1px solid #ffffff10;align-items:center;font-size:12px;color:#9aa3ad;flex-wrap:wrap}
.pl-brush button{padding:4px 10px;border-radius:99px;font-size:12.5px}
.pl-brush button.on{background:var(--c);border-color:var(--c);color:#fff}
.pl-main{flex:1;display:flex;min-height:0}
.pl-body{flex:1;overflow:auto;position:relative;overscroll-behavior:contain}
.pl-grid{position:relative;margin:0 14px 30px 0}
.pl-hr{position:absolute;left:58px;right:0;border-top:1px solid #ffffff10}
.pl-hr.d{border-top:1px solid #f2c14e66}
.pl-tl{position:absolute;left:0;width:52px;text-align:right;font:500 11px "SF Mono",Menlo,monospace;color:#8b949d;transform:translateY(-7px)}
.pl-day{position:absolute;left:62px;font-size:11px;color:#f2c14e;transform:translateY(2px);font-weight:600;letter-spacing:.05em}
.pl-trk{position:absolute;left:64px;width:156px;top:0;bottom:0}
.pl-trk:before{content:"";position:absolute;left:7px;top:0;bottom:0;border-left:3px solid var(--line,#c62828);opacity:.55}
.pl-st{position:absolute;left:0;right:0;display:flex;align-items:center;gap:6px;font-size:11.5px;color:#cfd6dd;transform:translateY(-8px);white-space:nowrap}
.pl-st i{width:17px;height:17px;flex:none;display:grid;place-items:center}
.pl-st i:after{content:"";width:9px;height:9px;border-radius:50%;background:#fff;border:2px solid var(--line,#c62828)}
.pl-st.pass{color:#7c858e;font-size:10.5px}.pl-st.pass i:after{width:5px;height:5px;border:none;background:#7c858e}
.pl-st.big b{color:#fff}.pl-st em{font-style:normal;color:#9aa3ad;font-size:10.5px}
.pl-col{position:absolute;left:232px;right:0;top:0;bottom:0;cursor:crosshair;border-left:1px solid #ffffff10}
.pl-out{position:absolute;left:58px;right:0;background:repeating-linear-gradient(135deg,#ffffff06 0 6px,transparent 6px 12px);pointer-events:none}
.pl-fx{position:absolute;left:0;right:0;pointer-events:none;font-size:11px;color:#c9d0d7;padding:2px 8px;overflow:hidden}
.pl-fx.meal{background:#f2c14e14;border-left:3px solid #f2c14e88}
.pl-fx.sleep{background:linear-gradient(180deg,#1b2a55aa,#1b2a5588);border-left:3px solid #5a74c8;color:#aebde8}
.pl-b{position:absolute;left:6px;right:8px;border-radius:9px;background:color-mix(in srgb,var(--c) 30%,#14181e);border:1px solid color-mix(in srgb,var(--c) 70%,transparent);border-left:4px solid var(--c);padding:4px 8px;font-size:12px;cursor:grab;overflow:hidden;box-shadow:0 2px 8px #0005;touch-action:none}
.pl-b.sel{outline:2px solid #fff;outline-offset:1px}
.pl-b .t{font-weight:650;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.pl-b .m{color:#c3cad1;font-size:11px}
.pl-b .h{position:absolute;left:0;right:0;bottom:0;height:8px;cursor:ns-resize}
.pl-b.skip{opacity:.45;text-decoration:line-through}
.pl-b.past{opacity:.55;cursor:default}.pl-b.now{box-shadow:0 0 0 2px #f2c14e,0 4px 14px #0008}
.pl-b .ok{position:absolute;right:6px;top:4px;font-size:12px}
.pl-draft{position:absolute;left:6px;right:8px;border-radius:9px;border:2px dashed #fff8;background:#ffffff12;pointer-events:none;font-size:11px;padding:3px 8px;color:#fff}
.pl-now{position:absolute;left:58px;right:0;border-top:2px solid #ff4d4f;pointer-events:none;z-index:3}
.pl-now:before{content:"现在";position:absolute;left:-2px;top:-9px;font-size:10px;background:#ff4d4f;color:#fff;padding:0 4px;border-radius:4px}
.pl-ed{width:300px;flex:none;border-left:1px solid #ffffff14;padding:16px 18px;overflow:auto;font-size:13px}
.pl-ed h4{margin:0 0 10px;font-size:14px;color:#f2c14e}
.pl-ed .types{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px}
.pl-ed .types button{padding:4px 10px;border-radius:99px;font-size:12.5px}
.pl-ed .types button.on{background:var(--c);border-color:var(--c);color:#fff}
.pl-ed .tm{display:flex;align-items:center;gap:6px;margin:8px 0}
.pl-ed .tm b{font:600 15px "SF Mono",Menlo,monospace;min-width:52px;text-align:center}
.pl-ed .tm button{padding:2px 8px}
.pl-ed .task{display:flex;align-items:center;gap:8px;padding:4px 0;border-bottom:1px solid #ffffff0d}
.pl-ed .task input[type=checkbox]{width:auto}.pl-ed .task span{flex:1}.pl-ed .task.done span{text-decoration:line-through;color:#8b949d}
.pl-ed .task button{padding:0 6px;border:none;background:none;color:#8b949d}
.pl-ed .stat{display:grid;grid-template-columns:1fr auto;gap:4px 10px;margin:8px 0 14px}.pl-ed .stat b{text-align:right}
.pl-ed .tip{color:#8b949d;font-size:12px;line-height:1.6}
.pl-ed .del{margin-top:16px;color:#ff8a8a}
`;

export class Planner {
  // o.ctx() → { key, title, dep, dur, stations:[{zh, name, t, stop, dwell, major}], now|null, focus, brk, line }
  // o.load(ctx) → blocks[] | null ; o.save(blocks) ; o.onClose()
  constructor(o) {
    this.o = o; this.PX = 54; this.types = (o.types || Object.keys(PT)).filter(k => PT[k]); this.brush = this.types[0]; this.sel = null;
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    const d = document.createElement('dialog'); d.id = 'dlgPlan';
    d.innerHTML = `<div class="box glass">
      <div class="pl-head"><div><h3 id="plT">旅途日程</h3><div class="s" id="plS"></div></div><div class="sp"></div>
        <button id="plNow" title="滚动到现在的时间">⏱ 现在</button><button id="plAuto" title="按作息自动排：上午专注、饭后午睡、晚上阅读、长时间停站下车走走">✨ 智能排程</button><button id="plClr">清空</button><button class="primary" id="plX">完成</button></div>
      <div class="pl-brush" id="plBrush"></div>
      <div class="pl-main"><div class="pl-body" id="plBody"><div class="pl-grid" id="plGrid"></div></div><div class="pl-ed" id="plEd"></div></div>
    </div>`;
    document.body.appendChild(d); this.dlg = d;
    const $ = s => d.querySelector(s); this.$ = $;
    $('#plX').onclick = () => this.close();
    $('#plNow').onclick = () => { const m = this.ctx.now ?? this.ctx.dep; this.$('#plBody').scrollTo({ top: Math.max(0, this.y(m) - 120), behavior: 'smooth' }); };
    d.oncancel = e => { e.preventDefault(); if (this.o.readOnly && this.sel) { this.sel = null; this.render(); return; } this.close(); };
    const ask = (t, ok) => (window.askBox ? window.askBox(t, ok) : Promise.resolve(confirm(t)));
    $('#plAuto').onclick = async () => {
      const keep = this.blocks.filter(b => this.locked(b));
      if (this.blocks.length > keep.length && !(await ask('智能排程会替换现在还没开始的安排，继续吗？', '替换'))) return;
      const now = this.ctx.now ?? -1e9;
      this.blocks = [...keep, ...autoPlan({ ...this.ctx, dep: Math.max(this.ctx.dep, now), dur: this.ctx.dep + this.ctx.dur - Math.max(this.ctx.dep, now) }).filter(b => b.s >= now)];
      this.sel = null; this.commit();
    };
    $('#plClr').onclick = async () => { if (!this.blocks.some(b => !this.locked(b)) || await ask('清空所有还没开始的安排？', '清空')) { this.blocks = this.blocks.filter(b => this.locked(b)); this.sel = null; this.commit(); } };
    $('#plBrush').innerHTML = '新建类型：' + this.types.map(k => [k, PT[k]]).map(([k, v]) => `<button data-k="${k}" style="--c:${v.col}">${v.ico} ${v.zh}</button>`).join('') + '<span style="margin-left:auto">在右侧空白处按住拖动来新建 · 拖动移动 · 拖底边改长度</span>';
    $('#plBrush').querySelectorAll('button').forEach(b => b.onclick = () => { this.brush = b.dataset.k; this.renderBrush(); });
    if (o.readOnly) { $('#plAuto').style.display = 'none'; $('#plClr').style.display = 'none'; $('#plBrush').style.display = 'none'; $('#plX').textContent = '关闭'; }
    else this.bindPointer();
    if (o.readOnly) this.$('#plBody').addEventListener('click', e => { const el = e.target.closest('.pl-b'); this.sel = el ? el.dataset.id : null; this.render(); });
  }
  // "now: … · next: …" for the header, so you do not have to hunt through the timeline
  nowNext() {
    const n = this.ctx.now; if (n == null) return '';
    const live = this.blocks.filter(b => !(this.o.skipped && this.o.skipped(b))), cur = live.find(b => n >= b.s && n < b.e), nx = live.filter(b => b.s > n).sort((a, b) => a.s - b.s)[0];
    const f = fixedItems(n, n + 600).filter(x => x.kind === 'meal' && x.s > n).sort((a, b) => a.s - b.s)[0];
    let t = ''; if (cur) t += ` · 现在 ${PT[cur.type].ico} ${cur.title || PT[cur.type].zh}（到 ${fmtHM(cur.e)}）`; if (nx) t += ` · 下一项 ${PT[nx.type].ico} ${fmtHM(nx.s)}`; if (f) t += ` · ${f.ico} ${f.zh} ${fmtHM(f.s)}`;
    return t;
  }
  locked(b) { return this.ctx.now != null && b.s < this.ctx.now; }        // started or finished blocks stay as they were
  open() {
    this.ctx = this.o.ctx();
    this.blocks = (this.o.load(this.ctx) || []).map(b => ({ ...b, tasks: (b.tasks || []).map(t => ({ ...t })) }));
    this.sel = null; this.renderBrush(); this.render();
    this.dlg.showModal();
    const m = this.ctx.now ?? this.ctx.dep; this.$('#plBody').scrollTop = Math.max(0, this.y(m) - 120);
  }
  close() { if (!this.o.readOnly) this.o.save(this.blocks); if (this.dlg.open) this.dlg.close(); this.o.onClose && this.o.onClose(); }
  commit() { this.blocks.sort((a, b) => a.s - b.s); this.o.save(this.blocks); this.render(); }
  get t0() { return Math.floor(this.ctx.dep / 60) * 60; }
  get t1() { return Math.ceil((this.ctx.dep + this.ctx.dur) / 60) * 60; }
  y(m) { return (m - this.t0) * this.PX / 60; }
  m(y) { return this.t0 + y / this.PX * 60; }
  renderBrush() { this.$('#plBrush').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.k === this.brush)); }
  render() {
    const c = this.ctx, $ = this.$, G = $('#plGrid'), H = this.y(this.t1);
    $('#plT').textContent = `${this.o.readOnly ? '旅途作息' : '旅途日程'} · ${c.title}`;
    const h = c.dur / 60;
    $('#plS').textContent = `出发 ${dayWord(c.dep, c.dep)} ${fmtHM(c.dep)} · 到达 ${dayWord(c.dep + c.dur, c.dep)} ${fmtHM(c.dep + c.dur)} · 全程 ${h >= 1 ? Math.floor(h) + ' 小时 ' : ''}${Math.round(c.dur % 60)} 分钟` + (c.now == null ? ' · 按现在上车计算' : '') + this.nowNext();
    let html = '';
    for (let m = this.t0; m <= this.t1; m += 60) { const midnight = ((m % 1440) + 1440) % 1440 === 0; html += `<div class="pl-hr ${midnight ? 'd' : ''}" style="top:${this.y(m)}px"></div><div class="pl-tl" style="top:${this.y(m)}px">${fmtHM(m)}</div>`; if (midnight || m === this.t0) html += `<div class="pl-day" style="top:${this.y(m)}px">${dayWord(m, c.dep)}</div>`; }
    // timetable column
    html += `<div class="pl-trk" style="--line:${c.line || '#c62828'};top:${this.y(c.dep)}px;height:${this.y(c.dep + c.dur) - this.y(c.dep)}px">`;
    let lastY = -99;
    c.stations.forEach((s, i) => {
      const yy = this.y(s.t) - this.y(c.dep), ends = i === 0 || i === c.stations.length - 1;
      if (!ends && !s.stop && yy - lastY < 16) return;
      if (!ends && yy - lastY < 15) return; lastY = yy;
      html += `<div class="pl-st ${s.stop || ends ? '' : 'pass'} ${s.major || ends ? 'big' : ''}" style="top:${yy}px"><i></i><span>${fmtHM(s.t)} <b>${s.zh}</b>${s.stop && s.dwell >= 10 ? ` <em>停 ${Math.round(s.dwell)} 分</em>` : ''}</span></div>`;
    });
    html += `</div>`;
    // plan column: out-of-trip shading, fixed bands, blocks
    html += `<div class="pl-out" style="top:0;height:${this.y(c.dep)}px"></div><div class="pl-out" style="top:${this.y(c.dep + c.dur)}px;height:${H - this.y(c.dep + c.dur)}px"></div>`;
    html += `<div class="pl-col" id="plCol">`;
    for (const f of fixedItems(c.dep, c.dep + c.dur)) {
      const s = Math.max(f.s, c.dep), e = Math.min(f.e, c.dep + c.dur);
      html += `<div class="pl-fx ${f.kind}" style="top:${this.y(s)}px;height:${Math.max(14, this.y(e) - this.y(s))}px">${f.ico} ${f.zh} ${fmtHM(f.s)}${f.kind === 'sleep' ? '–07:00' : ''}</div>`;
    }
    for (const b of this.blocks) {
      const p = PT[b.type] || PT.free, past = c.now != null && b.e <= c.now, now = c.now != null && b.s <= c.now && b.e > c.now;
      const nt = b.tasks.length, nd = b.tasks.filter(t => t.done).length, sk = this.o.skipped && this.o.skipped(b);
      html += `<div class="pl-b ${this.sel === b.id ? 'sel' : ''} ${past ? 'past' : ''} ${now ? 'now' : ''} ${sk ? 'skip' : ''}" data-id="${b.id}" style="--c:${p.col};top:${this.y(b.s)}px;height:${Math.max(18, this.y(b.e) - this.y(b.s) - 2)}px">
        <div class="t">${p.ico} ${b.title ? esc(b.title) : p.zh}${sk ? ' · 已跳过' : ''}</div><div class="m">${fmtHM(b.s)}–${fmtHM(b.e)} · ${dur(b.e - b.s)}${nt ? ` · ✓ ${nd}/${nt}` : ''}</div>
        ${b.done === true ? '<span class="ok">✅</span>' : b.done === false ? '<span class="ok">⏸</span>' : ''}${past ? '' : '<div class="h"></div>'}</div>`;
    }
    html += `</div>`;
    if (c.now != null) html += `<div class="pl-now" style="top:${this.y(c.now)}px"></div>`;
    G.style.height = (H + 10) + 'px'; G.innerHTML = html;
    this.renderEditor();
  }
  renderEditor() {
    const E = this.$('#plEd'), b = this.blocks.find(x => x.id === this.sel);
    if (b && this.o.readOnly) {
      const p = PT[b.type], n = this.ctx.now, sk = this.o.skipped && this.o.skipped(b), live = n != null && b.s <= n && b.e > n, past = n != null && b.e <= n;
      const when = past ? '已经过去了' : live ? `正在进行，还剩 ${dur(b.e - n)}` : n != null ? `${dur(b.s - n)}后开始` : '';
      E.innerHTML = `<h4>${p.ico} ${esc(b.title || p.zh)}</h4>
        <div class="stat"><span>时间</span><b>${fmtHM(b.s)}–${fmtHM(b.e)}</b><span>时长</span><b>${dur(b.e - b.s)}</b>${when ? `<span>状态</span><b>${when}</b>` : ''}</div>
        <div class="tip">${PT_INFO[b.type] || ''}</div>
        ${!past && this.o.toggleSkip ? `<button class="del" id="plSkip" style="${sk ? 'background:#2a6' : ''}">${sk ? '恢复这一项' : '跳过这一项（不提醒、不自动执行）'}</button>` : ''}
        <button id="plBack" style="margin-top:8px;width:100%">返回全部作息</button>`;
      const sb = E.querySelector('#plSkip'); if (sb) sb.onclick = () => { this.o.toggleSkip(b); this.render(); };
      E.querySelector('#plBack').onclick = () => { this.sel = null; this.render(); };
      return;
    }
    if (!b && this.o.readOnly) {
      const sum = {}; for (const x of this.blocks) sum[x.type] = (sum[x.type] || 0) + (x.e - x.s);
      E.innerHTML = `<h4>今天车上的作息</h4>
        <div class="stat">${Object.entries(PT).filter(([k]) => k !== 'focus').map(([k, v]) => `<span>${v.ico} ${v.zh}</span><b>${dur(sum[k] || 0)}</b>`).join('')}</div>
        <div class="tip">• 作息按这趟车的时刻自动排好，不用自己规划。<br>• 左边是列车时刻：几点到哪一站、停多久。<br>• 金色是乘务员送餐的时间，蓝色是 23:00–07:00 熄灯。<br>• 「看风景」会自动拉起窗帘，「午睡」会自动躺下、按时叫醒，「阅读」时桌上会摊开一本书。<br>• 停站时间长的车站会排上「站台散步」：按 E 去车门下车，站台上还能按 X 抽根烟。<br>• 收入按坐过的里程给，坐到终点还有到站奖金。按 <b>F</b> 可以让时间快进 10× / 60×，快到站会自动恢复 1×。</div>`;
      return;
    }
    if (!b) {
      const sum = {}; for (const x of this.blocks) sum[x.type] = (sum[x.type] || 0) + (x.e - x.s);
      const focus = sum.focus || 0, poms = Math.floor(focus / (this.ctx.focus + this.ctx.brk));
      E.innerHTML = `<h4>这段旅途的安排</h4>
        <div class="stat">${this.types.map(k => [k, PT[k]]).map(([k, v]) => `<span>${v.ico} ${v.zh}</span><b>${dur(sum[k] || 0)}</b>`).join('')}${this.types.includes('focus') ? `<span>预计番茄</span><b>${poms} 个</b>` : ''}</div>
        <div class="tip">• 左边是列车时刻：几点到哪一站、停多久。<br>• 金色是乘务员送餐的时间，蓝色是 23:00–07:00 熄灯。<br>• 点一个时间块，可以改它做什么（学习 · 发呆 · 阅读 · 看风景 · 午睡 · 洗漱 · 自由）、改标题和起止时间；在空白处按住拖动可以新建，拖动可移动，拖底边可改长度。<br>• 看风景和发呆会拉起窗帘，阅读和发呆时笔记本会合上，学习时笔记本留在桌上，午睡会自动躺下并按时叫醒你。<br>• 已经开始的时间块只能改内容和结束时间。<br>• ✨ 智能排程可以按这趟车重新排一遍。按 <b>P</b> 随时打开这里。</div>`;
      return;
    }
    const p = PT[b.type], lock = this.locked(b), pastB = this.ctx.now != null && b.e <= this.ctx.now;
    E.innerHTML = `<h4>${p.ico} ${pastB ? '已经过去的安排' : lock ? '正在进行的安排' : '编辑时间块'}</h4>
      <div class="types">${[...new Set([...this.types, b.type])].map(k => [k, PT[k]]).map(([k, v]) => `<button data-k="${k}" style="--c:${v.col}" class="${k === b.type ? 'on' : ''}" ${pastB ? 'disabled' : ''}>${v.ico} ${v.zh}</button>`).join('')}</div>
      <label>标题</label><input id="plTitle" placeholder="${p.zh}：比如「写周报」「读《日瓦戈医生》」" value="${esc(b.title)}" ${pastB ? 'disabled' : ''}>
      <div class="tm"><span>开始</span><button data-a="s-" ${lock ? 'disabled' : ''}>−</button><b>${fmtHM(b.s)}</b><button data-a="s+" ${lock ? 'disabled' : ''}>＋</button></div>
      <div class="tm"><span>结束</span><button data-a="e-">−</button><b>${fmtHM(b.e)}</b><button data-a="e+">＋</button><span style="color:#8b949d">${dur(b.e - b.s)}</span></div>
      <label>要做的事</label><div id="plTasks">${b.tasks.map((t, i) => `<div class="task ${t.done ? 'done' : ''}"><input type="checkbox" data-i="${i}" ${t.done ? 'checked' : ''}><span>${esc(t.t)}</span><button data-x="${i}">✕</button></div>`).join('')}</div>
      <input id="plNew" placeholder="添加一件事，回车确认" style="margin-top:6px">
      ${b.done != null ? `<div style="margin-top:12px">结果：${b.done ? '✅ 完成了' : '⏸ 没完成'}</div>` : ''}
      ${pastB ? '' : '<button class="del" id="plDel">删除这个时间块</button>'}`;
    const $ = s => E.querySelector(s);
    E.querySelectorAll('.types button').forEach(x => x.onclick = () => { b.type = x.dataset.k; if (!b.custom) b.title = ''; this.commit(); });
    const ti = $('#plTitle'); if (ti) ti.oninput = () => { b.title = ti.value.slice(0, 40); b.custom = true; this.o.save(this.blocks); const el = this.$(`.pl-b[data-id="${b.id}"] .t`); if (el) el.textContent = `${PT[b.type].ico} ${b.title || PT[b.type].zh}`; };
    E.querySelectorAll('.tm button').forEach(x => x.onclick = () => {
      const a = x.dataset.a, d = a[1] === '+' ? 5 : -5;
      if (a[0] === 's') b.s = Math.min(b.e - 15, Math.max(this.ctx.dep, b.s + d)); else b.e = Math.max(b.s + 15, Math.min(this.ctx.dep + this.ctx.dur, b.e + d));
      if (this.overlaps(b)) { if (a[0] === 's') b.s -= d; else b.e -= d; }
      this.commit();
    });
    E.querySelectorAll('#plTasks input').forEach(x => x.onchange = () => { b.tasks[+x.dataset.i].done = x.checked; this.commit(); });
    E.querySelectorAll('#plTasks button').forEach(x => x.onclick = () => { b.tasks.splice(+x.dataset.x, 1); this.commit(); });
    $('#plNew').onkeydown = e => { if (e.key === 'Enter' && e.target.value.trim()) { b.tasks.push({ t: e.target.value.trim().slice(0, 60), done: false }); this.commit(); this.$('#plNew').focus(); } };
    const del = $('#plDel'); if (del) del.onclick = () => { this.blocks = this.blocks.filter(x => x !== b); this.sel = null; this.commit(); };
  }
  overlaps(b, s = b.s, e = b.e) { return this.blocks.some(x => x !== b && s < x.e && e > x.s); }
  bindPointer() {
    const body = this.$('#plBody');
    let drag = null;
    const yOf = e => e.clientY - this.$('#plGrid').getBoundingClientRect().top;
    body.addEventListener('pointerdown', e => {
      if (!e.target.closest('#plCol')) return;
      const c = this.ctx, y = yOf(e), bEl = e.target.closest('.pl-b');
      if (bEl) {
        const b = this.blocks.find(x => x.id === bEl.dataset.id); if (!b) return;
        if (this.locked(b) && !(e.target.classList.contains('h'))) { this.sel = b.id; this.render(); return; }
        drag = { mode: e.target.classList.contains('h') ? 'size' : 'move', b, s0: b.s, e0: b.e, m0: this.m(y), moved: false, el: bEl };
      } else {
        const m0 = snap(this.m(y), 15);
        if (m0 < c.dep || m0 >= c.dep + c.dur || (c.now != null && m0 < c.now)) return;
        const el = document.createElement('div'); el.className = 'pl-draft'; this.$('#plCol').appendChild(el);
        drag = { mode: 'new', m0, s: m0, e: m0 + 30, el, moved: false };
        this.drawDraft(drag);
      }
      body.setPointerCapture(e.pointerId); e.preventDefault();
    });
    body.addEventListener('pointermove', e => {
      if (!drag) return; const c = this.ctx, m = this.m(yOf(e));
      if (drag.mode === 'new') {
        const a = drag.m0, bb = snap(m, 5); drag.s = Math.max(c.dep, Math.min(a, bb)); drag.e = Math.min(c.dep + c.dur, Math.max(a + 15, bb)); drag.moved = true; this.drawDraft(drag); return;
      }
      const b = drag.b, d = m - drag.m0; if (Math.abs(d) > 2) drag.moved = true; if (!drag.moved) return;
      if (drag.mode === 'move') { const len = drag.e0 - drag.s0; let s = snap(drag.s0 + d); s = Math.max(c.dep, Math.min(c.dep + c.dur - len, s)); if (c.now != null) s = Math.max(s, snap(c.now + 5)); if (!this.overlaps(b, s, s + len)) { b.s = s; b.e = s + len; } }
      else { let en = snap(drag.e0 + d); en = Math.max(b.s + 15, Math.min(c.dep + c.dur, en)); if (!this.overlaps(b, b.s, en)) b.e = en; }
      drag.el.style.top = this.y(b.s) + 'px'; drag.el.style.height = Math.max(18, this.y(b.e) - this.y(b.s) - 2) + 'px';
      const mm = drag.el.querySelector('.m'); if (mm) mm.textContent = `${fmtHM(b.s)}–${fmtHM(b.e)} · ${dur(b.e - b.s)}`;
    });
    const up = () => {
      if (!drag) return; const d = drag; drag = null;
      if (d.mode === 'new') {
        d.el.remove();
        let s = d.s, e = d.moved ? d.e : d.s + 60;
        // fit between neighbours
        const prev = this.blocks.filter(x => x.e <= s + 1).sort((a, b) => b.e - a.e)[0], next = this.blocks.filter(x => x.s >= s).sort((a, b) => a.s - b.s)[0];
        if (this.blocks.some(x => s >= x.s && s < x.e)) return;
        if (next) e = Math.min(e, next.s); void prev;
        e = Math.min(e, this.ctx.dep + this.ctx.dur);
        if (e - s < 15) return;
        const b = mk(this.brush, s, e); this.blocks.push(b); this.sel = b.id; this.commit();
        setTimeout(() => { const t = this.$('#plTitle'); if (t) t.focus(); }, 30);
        return;
      }
      if (!d.moved) this.sel = d.b.id;
      this.commit();
    };
    body.addEventListener('pointerup', up); body.addEventListener('pointercancel', up);
  }
  drawDraft(d) { d.el.style.top = this.y(d.s) + 'px'; d.el.style.height = Math.max(14, this.y(d.e) - this.y(d.s)) + 'px'; d.el.textContent = `${PT[this.brush].ico} ${fmtHM(d.s)}–${fmtHM(d.e)}`; }
}
const esc = s => String(s || '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const dur = m => { m = Math.round(m); const h = Math.floor(m / 60), r = m % 60; return h ? `${h} 小时${r ? ' ' + r + ' 分' : ''}` : `${r} 分钟`; };
