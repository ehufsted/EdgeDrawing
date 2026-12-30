// Editing the edges by hand (core/edits.js applies them): Erase and Draw
// strokes dragged on the preview, with Undo / Redo and Clear, and a ring under
// the pointer the size of the eraser.
//
// app.js hands over the few of its functions this needs (bindEdits' hooks), so
// nothing here imports app.js.

import { $, state } from './state.js';
import { toMm } from '../core/units.js';

let hooks = { paint: () => {}, scheduleRun: () => {}, setPicking: () => {}, showFor: () => {} };

// Hand edits (core/edits.js) live in state.s.edits, so they reach the worker,
// projects and Reset with the other settings; the redo stack is the session's.
// They belong to one image: a new image starts with none (a project brings its own).
export const edit = { tool: 'off', eraserMm: 3, redo: [], stroke: null, pointer: null, pointerType: null };   // pointer: the one drawing the stroke
state.edit = edit;   // for driving the app from DevTools / the CDP harness

const EDIT_HELP = {
  off: 'Pick a tool, then drag on the preview. Edits are applied again whenever the settings change, and saved in projects.',
  erase: 'Drag over edges to cut them away (the Edges view shows what is left).',
  draw: 'Drag to draw a new edge. An end that starts or stops on an edge joins it.',
};

export function setTool(t) {
  edit.tool = t;
  for (const b of document.querySelectorAll('#editSeg button')) b.setAttribute('aria-pressed', String(b.dataset.tool === t));
  $('eraserRow').hidden = t !== 'erase';
  if (t !== 'off') { hooks.setPicking(false); hooks.showFor('edges'); }
  $('view').style.cursor = t === 'off' ? 'crosshair' : 'cell';
  // on a touch screen a drag on the preview draws only while a tool is on; otherwise it scrolls
  $('view').classList.toggle('editing', t !== 'off');
  showRing();
  renderEditNote();
}

// THE ERASER'S RING: a circle under the pointer, the size the eraser cuts. It is
// an element over the preview, not drawn on it, so following the pointer repaints
// nothing. Shown while Erase is on and the pointer is over the preview (a finger:
// while it is down).
let ringAt = null;   // where the pointer is on the screen, over the preview; null = not there

function showRing() {
  const el = $('eraserRing'), plan = state.plan;
  if (edit.tool !== 'erase' || !plan || !ringAt) { el.hidden = true; return; }
  const d = (2 * edit.eraserMm * $('view').getBoundingClientRect().width) / plan.piece.W;
  el.style.width = el.style.height = `${d}px`;
  el.style.left = `${ringAt.x - d / 2}px`;
  el.style.top = `${ringAt.y - d / 2}px`;
  el.hidden = false;
}

export function renderEditNote() {
  const n = state.s.edits.length, plan = state.plan;
  // only from a plan made from these very edits: until the next one arrives (or
  // when a settings check stops the run) the last plan's count is for others
  const current = plan && state.planEdits === JSON.stringify(state.s.edits);
  const idle = current && n > plan.stats.edits ? ` (${n - plan.stats.edits} changed nothing)` : '';
  $('editNote').textContent = `${EDIT_HELP[edit.tool]} ${n ? `${n} ${n === 1 ? 'edit' : 'edits'}${idle}.` : ''}`;
  $('undoEdit').disabled = !n;
  $('redoEdit').disabled = !edit.redo.length;
  $('clearEdits').disabled = !n;
}

function pushEdit(e) {
  state.s.edits.push(e);
  edit.redo = [];
  renderEditNote();
  hooks.scheduleRun(0);
}

function undoEdit() {
  if (!state.s.edits.length) return;
  edit.redo.push(state.s.edits.pop());
  renderEditNote();
  hooks.scheduleRun(0);
}

function redoEdit() {
  if (!edit.redo.length) return;
  state.s.edits.push(edit.redo.pop());
  renderEditNote();
  hooks.scheduleRun(0);
}

export function bindEdits(h) {
  hooks = h;
  for (const b of document.querySelectorAll('#editSeg button')) b.addEventListener('click', () => setTool(b.dataset.tool));
  $('undoEdit').addEventListener('click', undoEdit);
  $('redoEdit').addEventListener('click', redoEdit);
  $('clearEdits').addEventListener('click', () => {
    if (!state.s.edits.length) return;
    // Redo pops from the end: the cleared edits go on top, first edit last, so Redo
    // brings them back in their order
    edit.redo = edit.redo.concat(state.s.edits.slice().reverse());
    state.s.edits = [];
    renderEditNote();
    hooks.scheduleRun(0);
  });
  $('eraserMm').addEventListener('input', () => { const v = toMm(parseFloat($('eraserMm').value), state.units); if (v > 0) { edit.eraserMm = v; showRing(); } });
  document.addEventListener('keydown', (e) => {
    if (!(e.ctrlKey || e.metaKey) || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
    const k = e.key.toLowerCase();
    if (k === 'z' && !e.shiftKey) { e.preventDefault(); undoEdit(); }
    else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); redoEdit(); }
  });
  // a stroke: drawn live on the preview, kept as an edit when the pointer lifts
  const canvas = $('view');
  const at = (e) => {
    const r = canvas.getBoundingClientRect(), plan = state.plan;
    return [((e.clientX - r.left) / r.width) * plan.piece.W, ((e.clientY - r.top) / r.height) * plan.piece.H];
  };
  const ink = () => {
    const ctx = canvas.getContext('2d');
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if (edit.tool === 'erase') { ctx.strokeStyle = '#e0303f66'; ctx.lineWidth = 2 * edit.eraserMm; } else { ctx.strokeStyle = '#1a9e3a'; ctx.lineWidth = Math.max(0.4, state.s.lineWidth); }
    return ctx;
  };
  // One pointer draws: a second finger landing mid-stroke (a pinch) drops the stroke,
  // but a palm resting while a stylus draws (another kind of pointer) is ignored; a
  // stroke the browser cancels is dropped too, never kept half drawn
  const drop = () => { if (!edit.stroke) return; edit.stroke = null; edit.pointer = null; hooks.paint(); };
  canvas.addEventListener('pointerdown', (e) => {
    if (edit.tool === 'off' || !state.plan || e.button !== 0) return;
    if (edit.stroke) { if (e.pointerType === edit.pointerType) drop(); return; }
    if (!e.isPrimary) return;
    const [x, y] = at(e);
    edit.stroke = [r3(x), r3(y)];
    edit.pointer = e.pointerId;
    edit.pointerType = e.pointerType;
    canvas.setPointerCapture(e.pointerId);
    const ctx = ink();
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 1e-3, y); ctx.stroke();
    e.preventDefault();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!edit.stroke || e.pointerId !== edit.pointer) return;
    const [x, y] = at(e), p = edit.stroke;
    const lx = p[p.length - 2], ly = p[p.length - 1];
    // enough points to follow the hand, few enough to keep
    if (Math.hypot(x - lx, y - ly) < (edit.tool === 'erase' ? edit.eraserMm / 3 : 0.4)) return;
    p.push(r3(x), r3(y));
    const ctx = ink();
    ctx.beginPath(); ctx.moveTo(lx, ly); ctx.lineTo(x, y); ctx.stroke();
  });
  const finish = (e) => {
    if (!edit.stroke || e.pointerId !== edit.pointer) return;
    // kept on the image (core/edits.js), placed by the plan the stroke was drawn on
    const R = state.plan.imageRect;
    const pts = edit.stroke.map((v, i) => r6(i % 2 ? (v - R.y) / R.h : (v - R.x) / R.w));
    edit.stroke = null; edit.pointer = null;
    if (edit.tool === 'erase') pushEdit({ op: 'erase', r: r6(edit.eraserMm / R.w), pts });
    else if (pts.length >= 4) pushEdit({ op: 'draw', pts });
    else hooks.paint();   // a click with the pencil draws nothing
  };
  canvas.addEventListener('pointerup', finish);
  canvas.addEventListener('pointercancel', (e) => { if (e.pointerId === edit.pointer) drop(); });
  // the eraser's ring follows the pointer (a finger's from where it lands), and goes
  // when it leaves, lifts (a finger) or the page scrolls under it
  const follow = (e) => { if (edit.stroke && e.pointerId !== edit.pointer) return; ringAt = { x: e.clientX, y: e.clientY }; showRing(); };
  const away = () => { ringAt = null; showRing(); };
  canvas.addEventListener('pointerdown', follow);
  canvas.addEventListener('pointermove', follow);
  canvas.addEventListener('pointerleave', away);
  canvas.addEventListener('pointerup', (e) => { if (e.pointerType !== 'mouse') away(); });
  canvas.addEventListener('pointercancel', away);
  window.addEventListener('scroll', away, true);   // capturing: the stage's own scrolling too
  // a long press while drawing would open the page's menu
  canvas.addEventListener('contextmenu', (e) => { if (edit.tool !== 'off') e.preventDefault(); });
}

const r3 = (v) => Math.round(v * 1000) / 1000;
const r6 = (v) => Math.round(v * 1e6) / 1e6;   // a fraction of the image: 0.3 µm on a 300 mm drawing
