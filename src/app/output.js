// The files and the printout: Drawing SVG, PNG of the view, the bend table CSV
// and Print / PDF (core/printout.js, in a new window).

import { $, state, setStatus } from './state.js';
import { drawView, planBends, bendCount } from './views.js';
import { drawingSVG, downloadFile } from '../core/svg.js';
import { planHTML, PAPERS, pageWindows, printable, bendTablePages } from '../core/printout.js';
import { bendList, bendCSV } from '../core/marks.js';

const fileBase = () => state.imageName;

export function bindExports() {
  $('exportSvg').addEventListener('click', () => {
    if (state.plan) downloadFile(drawingSVG(state.plan, { lineWidth: state.s.lineWidth, ink: state.disp.ink, title: state.imageName }), `${fileBase()}-line.svg`, 'image/svg+xml');
  });
  $('exportPng').addEventListener('click', () => {
    if (!state.plan) return;
    const a = document.createElement('a');
    a.href = renderPNG(state.plan, state.view, 2400);
    a.download = `${fileBase()}-${state.view}.png`;
    a.click();
  });
  $('printPlan').addEventListener('click', () => {
    if (!state.plan) return;
    updatePrintNote();
    $('printDlg').showModal();
  });
  $('exportBends').addEventListener('click', () => {
    if (planBends()) downloadFile(bendCSV(bendList(state.plan.path)), `${fileBase()}-bends.csv`, 'text/csv');
  });
  for (const id of ['paperSize', 'pSummary', 'pFit', 'pTemplate', 'pBends']) $(id).addEventListener('change', updatePrintNote);
  $('pTemplate').addEventListener('change', () => { $('pTicks').disabled = $('pBendNums').disabled = !$('pTemplate').checked; });
  $('printClose').addEventListener('click', () => $('printDlg').close());
  $('printGo').addEventListener('click', () => {
    const plan = state.plan;
    if (!plan) return;
    const html = planHTML(plan, {
      paper: $('paperSize').value, units: state.units, title: `${state.imageName} — single-line drawing`,
      summary: $('pSummary').checked, fit: $('pFit').checked, template: $('pTemplate').checked,
      previewURL: renderPNG(plan, 'drawing', 1400), lineWidth: state.s.lineWidth, minRadius: state.s.minRadius,
      ticks: $('pTicks').checked, bendNums: planBends() && $('pBendNums').checked, bendTable: planBends() && $('pBends').checked, tickMm: state.disp.tickMm, markSize: state.disp.markSize,
    });
    const w = window.open('', '_blank');
    if (!w) { setStatus('the browser blocked the new window: allow pop-ups for this page', 'bad'); return; }
    w.document.open();
    w.document.write(html);
    w.document.close();
    $('printDlg').close();
  });
}

export function updatePrintNote() {
  const plan = state.plan;
  if (!plan) return;
  const room = printable(PAPERS[$('paperSize').value]);
  const pw = pageWindows(plan.piece.W, plan.piece.H, room.w, room.h);
  const table = planBends() && $('pBends').checked ? bendTablePages(bendCount(plan), PAPERS[$('paperSize').value]) : 0;
  const pages = ($('pSummary').checked ? 1 : 0) + ($('pFit').checked ? 1 : 0) + ($('pTemplate').checked ? pw.windows.length : 0) + table;
  $('printNote').textContent = `${pages} ${pages === 1 ? 'page' : 'pages'}${$('pTemplate').checked ? ` (the 1:1 template on ${pw.rows} × ${pw.cols})` : ''}` +
    `${table ? `, the bend table on ${table}` : ''}. ` +
    'Print at 100% (actual size): each 1:1 page has a 50 mm bar to check.';
}

export function renderPNG(plan, view, maxPx) {
  const k = maxPx / Math.max(plan.piece.W, plan.piece.H);
  const c = document.createElement('canvas');
  c.width = Math.round(plan.piece.W * k);
  c.height = Math.round(plan.piece.H * k);
  const ctx = c.getContext('2d');
  ctx.setTransform(k, 0, 0, k, 0, 0);
  const t = state.anim.t;
  state.anim.t = 1;   // an export is always the whole line
  drawView(ctx, plan, view, k);
  state.anim.t = t;
  return c.toDataURL('image/png');
}

