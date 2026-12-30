// The app's state, and the few DOM helpers every app module uses. app.js wires
// the UI; app/views.js draws the plan, app/edit.js edits the edges and
// app/output.js makes the files and the printout, all reading this one state.

import { DEFAULTS } from '../core/units.js';
import { DISPLAY } from '../core/project.js';
import { defaultStyle } from '../core/style.js';

export const $ = (id) => document.getElementById(id);

// fresh arrays every time: Reset must never hand out DEFAULTS' own (edits are pushed into in place)
export const freshSettings = () => ({ ...DEFAULTS, start: null, edits: [], style: defaultStyle() });

export const state = {
  rgba: null,           // {width, height, data} as loaded
  imageName: 'drawing',
  imageSrc: null,       // for projects: {kind:'sample', name} | {kind:'file', name, dataURL}
  imageKey: 0,          // a new number per image, so the worker's cache never mixes two
  workerHas: null,      // the imageKey the worker holds
  toned: null,          // canvas of the toned image (until a run sends `styled`)
  styled: null,         // canvas of the work raster after Tone and Style; it covers the drawing exactly
  units: 'mm',
  preset: 'custom',
  s: freshSettings(),   // the pipeline's settings, mm
  disp: { ...DISPLAY },
  view: 'drawing',
  tab: 'picture',       // the sidebar's tab: 'picture' | 'line' | 'make'
  showExp: false,       // the Experimental smoothing section shown
  plan: null,
  picking: false,       // the next click on the preview sets the start
  anim: { t: 1, playing: false, raf: 0, last: 0 },
  jobId: 0,
  pending: false,
  jobEdits: null,       // JSON of the edits the latest job was sent
  planEdits: null,      // ...and of those `plan` was made from
  jobEdgesKey: null,    // the latest job's edge-stage key (pipeline.edgeKeys): a run making the same edges waits for it
  queued: false,        // settings changed while that job ran: run again when it is over
};
window.edgeDrawing = state;   // for driving the app from DevTools / the CDP harness

export function setStatus(text, cls = '') {
  const el = $('status');
  el.textContent = text;
  el.className = cls;
}
