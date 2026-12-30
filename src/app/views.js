// The views: every one drawn from the plan (geometry in mm) onto a context
// already scaled to mm, so they are crisp at any zoom, and what is on screen is
// what the SVG and the printout carry. The preview (app.js paint) and the PNG
// and printout previews (app/output.js) draw through drawView.

import { state } from './state.js';
import { trimPath } from '../core/arcs.js';
import { arrowAt } from '../core/svg.js';
import { layoutMarks, bendList, bendText, alongText } from '../core/marks.js';

/** What the line is doing, as the Route view colours it. */
export const KIND = { edge: '#1a1a1a', retrace: '#e08a00', join: '#2a6fdb' };

/** A path's segs as a Path2D; `filter` picks segs (each run of them a subpath). */
function toPath2D(path, filter = null) {
  const p = new Path2D();
  let x = path.x0, y = path.y0, pen = false;
  for (const s of path.segs) {
    const on = !filter || filter(s);
    if (on) {
      if (!pen) p.moveTo(x, y);
      if (s.k === 'L') p.lineTo(s.x, s.y);
      else p.arc(s.cx, s.cy, s.r, s.a0, s.a0 + s.sweep, s.sweep < 0);
    }
    pen = on;
    x = s.x; y = s.y;
  }
  return p;
}

/** The plan's path cut to the animation's point (cached Path2Ds when whole). */
function shownPath(plan) {
  if (state.anim.t >= 1) return plan.path;
  return trimPath(plan.path, state.anim.t * plan.stats.length);
}

function cachedPath2D(plan, key, filter) {
  if (!plan._p2d) Object.defineProperty(plan, '_p2d', { value: {}, enumerable: false });
  if (!plan._p2d[key]) plan._p2d[key] = toPath2D(plan.path, filter);
  return plan._p2d[key];
}

function lineStyle(ctx, k, width) {
  ctx.lineWidth = Math.max(width, 0.9 / k);   // true width, but never under a device pixel
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
}

function drawPaper(ctx, plan, color = state.disp.paper) {
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, plan.piece.W, plan.piece.H);
}

/** The line in one colour, cut to the animation. */
function drawLine(ctx, plan, k, color) {
  ctx.strokeStyle = color;
  lineStyle(ctx, k, state.s.lineWidth);
  ctx.stroke(state.anim.t >= 1 ? cachedPath2D(plan, 'all', null) : toPath2D(shownPath(plan)));
}

/** The line coloured by kind. */
function drawRoute(ctx, plan, k) {
  const path = shownPath(plan);
  const whole = state.anim.t >= 1;
  lineStyle(ctx, k, Math.max(state.s.lineWidth, 1.6 / k));
  for (const kind of ['edge', 'retrace', 'join']) {
    ctx.strokeStyle = KIND[kind];
    ctx.stroke(whole ? cachedPath2D(plan, kind, (s) => s.kind === kind) : toPath2D(path, (s) => s.kind === kind));
  }
}

/** Start (green ring and arrow), end (red square), and while animating the pen. */
function drawMarkers(ctx, plan, k) {
  if (!plan.start) return;
  const r = Math.max(1.2, 6 / k);
  ctx.lineWidth = Math.max(0.3, 2 / k);
  ctx.strokeStyle = '#1a9e3a';
  ctx.beginPath(); ctx.arc(plan.start.x, plan.start.y, r, 0, 2 * Math.PI); ctx.stroke();
  const a = arrowAt(plan.path, Math.min(3 * r, 0.25 * plan.stats.length));
  if (a) {
    ctx.beginPath();
    ctx.moveTo(a.x - 1.6 * r * (a.ux - 0.5 * a.uy), a.y - 1.6 * r * (a.uy + 0.5 * a.ux));
    ctx.lineTo(a.x, a.y);
    ctx.lineTo(a.x - 1.6 * r * (a.ux + 0.5 * a.uy), a.y - 1.6 * r * (a.uy - 0.5 * a.ux));
    ctx.stroke();
  }
  ctx.strokeStyle = '#c0392b';
  ctx.strokeRect(plan.end.x - r, plan.end.y - r, 2 * r, 2 * r);
  if (state.anim.t < 1) {
    const p = arrowAt(plan.path, state.anim.t * plan.stats.length);
    if (p) { ctx.fillStyle = '#e0303f'; ctx.beginPath(); ctx.arc(p.x, p.y, 0.8 * r, 0, 2 * Math.PI); ctx.fill(); }
  }
}

/** The image under the drawing: after Tone and the Style chain, as its edges are found. */
function drawSource(ctx, plan) {
  const R = plan.imageRect;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, plan.piece.W, plan.piece.H);
  if (state.styled) ctx.drawImage(state.styled, 0, 0, plan.piece.W, plan.piece.H);
  else if (state.toned) ctx.drawImage(state.toned, R.x, R.y, R.w, R.h);
}

/** The edge graph: chains, ends (orange) and junctions (blue). */
function drawEdges(ctx, plan, k) {
  drawPaper(ctx, plan, '#ffffff');
  ctx.strokeStyle = '#333333';
  lineStyle(ctx, k, 1.2 / k);
  const drawn = new Set(plan.graph.drawn || []);
  const p = new Path2D(), q = new Path2D();
  plan.graph.edges.forEach((e, i) => {
    const t = drawn.has(i) ? q : p;
    t.moveTo(e[0], e[1]);
    for (let j = 2; j < e.length; j += 2) t.lineTo(e[j], e[j + 1]);
  });
  ctx.stroke(p);
  ctx.strokeStyle = '#1a9e3a';   // drawn by hand
  lineStyle(ctx, k, 2 / k);
  ctx.stroke(q);
  const r = Math.max(0.4, 2.2 / k);
  for (const n of plan.graph.nodes) {
    if (n.deg === 2) continue;
    ctx.fillStyle = n.deg === 1 ? '#e08a00' : '#2a6fdb';
    ctx.beginPath(); ctx.arc(n.x, n.y, r, 0, 2 * Math.PI); ctx.fill();
  }
}

function drawProblems(ctx, plan, k) {
  drawPaper(ctx, plan, '#ffffff');
  drawLine(ctx, plan, k, '#c8c8c8');
  ctx.strokeStyle = KIND.join;
  lineStyle(ctx, k, Math.max(state.s.lineWidth, 1.2 / k));
  ctx.stroke(cachedPath2D(plan, 'join', (s) => s.kind === 'join'));
  const r = Math.max(1, 5 / k);
  ctx.lineWidth = Math.max(0.3, 2 / k);
  ctx.strokeStyle = '#e0303f';
  for (const t of plan.tight) { ctx.beginPath(); ctx.arc(t.x, t.y, r, 0, 2 * Math.PI); ctx.stroke(); }
  ctx.fillStyle = '#e08a00';
  for (const c of plan.crossings) { ctx.beginPath(); ctx.arc(c.x, c.y, 0.6 * r, 0, 2 * Math.PI); ctx.fill(); }
}

/** Draw a view onto a context already scaled to mm. */
export function drawView(ctx, plan, view, k) {
  if (view === 'drawing') { drawPaper(ctx, plan); drawLine(ctx, plan, k, state.disp.ink); if (state.anim.t < 1) drawMarkers(ctx, plan, k); }
  else if (view === 'route') { drawPaper(ctx, plan, '#ffffff'); drawRoute(ctx, plan, k); drawMarkers(ctx, plan, k); }
  else if (view === 'overlay') {
    drawSource(ctx, plan);
    ctx.fillStyle = '#ffffff99';
    ctx.fillRect(0, 0, plan.piece.W, plan.piece.H);
    drawLine(ctx, plan, k, '#000000');
    drawMarkers(ctx, plan, k);
  } else if (view === 'edges') drawEdges(ctx, plan, k);
  else if (view === 'source') drawSource(ctx, plan);
  else if (view === 'problems') { drawProblems(ctx, plan, k); drawMarkers(ctx, plan, k); }
  if ((state.disp.ticks || showBendNums()) && view !== 'edges' && view !== 'source') drawMade(ctx, plan, k);
}

// Bends are worth numbering only on a line refitted as fewer bends: otherwise it
// is thousands of short arcs. The controls follow the setting; what is drawn,
// printed and saved follows the plan, so the old plan's arcs are never numbered
// while the refitted one is on its way.
export const bendsMade = () => state.s.bendTol > 0;
export const planBends = () => bendsMade() && !!state.plan && state.plan.refitted;
const showBendNums = () => state.disp.bendNums && planBends();

/** How many bends there are to make (cached on the plan). */
export function bendCount(plan) {
  if (plan._bends === undefined) Object.defineProperty(plan, '_bends', { value: bendList(plan.path).length, enumerable: false });
  return plan._bends;
}

/** The making marks (core/marks.js), laid out once per plan and settings. */
function madeLayout(plan, k) {
  const fs = Math.max(state.disp.markSize, 9 / k);   // readable on screen at any zoom
  const show = { ticks: state.disp.ticks, bends: showBendNums() };
  const key = `${state.disp.tickMm}|${fs.toFixed(3)}|${state.units}|${state.s.lineWidth}|${show.ticks}|${show.bends}`;
  if (!plan._made || plan._made.key !== key) {
    Object.defineProperty(plan, '_made', { value: { key, layout: layoutMarks(plan.path, state.disp.tickMm, fs, state.s.lineWidth, state.units, show) }, enumerable: false, configurable: true, writable: true });
  }
  return plan._made.layout;
}

/** Ticks with the total length beside them, and each bend's number and turn (as the template prints them). */
function drawMade(ctx, plan, k) {
  if (state.anim.t < 1) return;
  const { ticks, bends, spots, tickSpots, fs } = madeLayout(plan, k);
  const bar = Math.max(1.2, 1.5 * state.s.lineWidth + fs * 0.4);
  ctx.save();
  ctx.strokeStyle = '#c0392b'; ctx.fillStyle = '#c0392b';
  ctx.lineWidth = Math.max(0.15, 1.5 / k);
  ctx.beginPath();
  for (const t of ticks) { ctx.moveTo(t.x + t.uy * bar, t.y - t.ux * bar); ctx.lineTo(t.x - t.uy * bar, t.y + t.ux * bar); }
  ctx.stroke();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = `${0.8 * fs}px Arial, Helvetica, sans-serif`;
  ticks.forEach((t, i) => ctx.fillText(alongText(t.at, state.units), tickSpots[i].x, tickSpots[i].y));
  ctx.strokeStyle = '#1f5fbf'; ctx.fillStyle = '#1f5fbf';
  ctx.beginPath();
  bends.forEach((b, i) => {
    ctx.moveTo(b.sx + b.uy * bar, b.sy - b.ux * bar); ctx.lineTo(b.sx - b.uy * bar, b.sy + b.ux * bar);
    ctx.moveTo(spots[i].x, spots[i].y); ctx.lineTo(b.mx, b.my);
  });
  ctx.lineWidth = Math.max(0.1, 1 / k);
  ctx.stroke();
  bends.forEach((b, i) => {
    ctx.font = `bold ${fs}px Arial, Helvetica, sans-serif`;
    ctx.fillText(String(b.n), spots[i].x, spots[i].y - 0.35 * fs);
    ctx.font = `${0.7 * fs}px Arial, Helvetica, sans-serif`;
    ctx.fillText(bendText(b), spots[i].x, spots[i].y + 0.5 * fs);
  });
  ctx.restore();
}

export const HINTS = {
  drawing: 'the drawing: one line, at its true width',
  route: 'black: the image\'s edges · orange: over a line again · blue: not in the image (bridges, joins) · green ring: start · red square: end',
  overlay: 'the line over the image',
  edges: 'the edges found, before joining · orange: loose ends · blue: junctions · green: drawn by hand',
  source: 'the image after Tone and Style, as its edges are found',
  problems: 'red rings: corners tighter than the smallest bend · orange dots: crossings · blue: not in the image',
};

