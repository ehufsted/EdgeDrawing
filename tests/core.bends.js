// Smoothing and keeping to the bend: Dubins paths, relaxing a notch, Fourier
// smoothing and the PD steering.

import { section, check, num, mkRand } from './runner.js';
import { dubins } from '../src/core/dubins.js';
import { fitLine, measureStray, fft, fourierLine, steerLine } from '../src/core/bends.js';
import { continuity } from './core.arcs.js';

export function run() {
  section('core.bends', 'Prediction: every Dubins path lands on its goal point and heading, is tangent throughout, turns only at the radius, and is never shorter than the straight distance (a goal straight ahead is exactly that); relaxing clears a 2 mm notch in a straight at R = 3 within a 3 mm stray, and cannot within 1 mm; Dubins joins leave no corner where a join meets a stroke; Fourier smoothing removes wiggles shorter than its length scale and keeps longer ones and the ends; the PID steering never turns tighter than the radius, follows a straight exactly, and loops round at a dead end.');

  // Dubins
  const rand = mkRand(7);
  let worstMiss = 0, worstKink = 0, shorter = 0, offRadius = 0;
  for (let n = 0; n < 300; n++) {
    const x0 = 40 * rand(), y0 = 40 * rand(), h0 = 6.3 * rand(), x1 = 40 * rand(), y1 = 40 * rand(), h1 = 6.3 * rand(), rho = 0.5 + 5 * rand();
    const d = dubins(x0, y0, h0, x1, y1, h1, rho);
    const path = { x0, y0, segs: d.segs };
    // a straight seg first: its heading must be h0 (continuity cannot see the first heading)
    const c = continuity({ x0: x0 - Math.cos(h0), y0: y0 - Math.sin(h0), segs: [{ k: 'L', x: x0, y: y0 }, ...d.segs, { k: 'L', x: x1 + 1e-3 * Math.cos(h1), y: y1 + 1e-3 * Math.sin(h1) }] });
    const last = d.segs[d.segs.length - 1];
    worstMiss = Math.max(worstMiss, last ? Math.hypot(last.x - x1, last.y - y1) : Math.hypot(x0 - x1, y0 - y1));
    worstKink = Math.max(worstKink, c.kink);
    if (d.length < Math.hypot(x1 - x0, y1 - y0) - 1e-9) shorter++;
    offRadius += d.segs.filter((s) => s.k === 'A' && Math.abs(s.r - rho) > 1e-12).length;
    void path;
  }
  check('300 random Dubins paths land on the goal', worstMiss < 1e-6, `worst miss ${worstMiss.toExponential(1)}`);
  check('...leave and arrive at the given headings and are tangent throughout', worstKink < 1e-4, `worst kink ${worstKink.toExponential(1)} rad`);
  check('...turn only at the radius, never shorter than the straight distance', offRadius === 0 && shorter === 0, `${offRadius} off radius, ${shorter} too short`);
  const ahead = dubins(0, 0, 0, 30, 0, 0, 5);
  check('a goal straight ahead: the straight itself', Math.abs(ahead.length - 30) < 1e-9 && ahead.segs.every((s) => s.k === 'L'), `${ahead.word}, ${num(ahead.length, 4)}`);
  const back = dubins(0, 0, 0, 0, 0, Math.PI, 2);
  check('turning round on the spot needs a loop of about the radius (length > 2πρ·0.75)', back.length > 1.5 * Math.PI * 2, `${back.word}, ${num(back.length, 2)}`);

  // relaxing: a straight with a 2 mm notch, R = 3
  const notch = { pts: [0, 0, 24, 0, 25, 2, 26, 0, 50, 0], kind: 'edge' };
  const base = fitLine([notch], { minRadius: 3, tol: 0.3 });
  check('the notch is tight as fitted', base.tight.length > 0, `${base.tight.length} tight`);
  const f = fitLine([notch], { minRadius: 3, tol: 0.3, smoothing: 'optimize', maxStray: 3 });
  const c = continuity(f.path);
  check('relaxed: no tight corner within a 3 mm stray (plus the 0.3 tolerance), still one tangent line', f.tight.length === 0 && f.stray.max <= 3 + 0.3 + 0.05 && c.gap < 1e-6 && c.kink < 1e-6,
    `${f.tight.length} tight, stray ${num(f.stray.max, 2)} mm, kink ${c.kink.toExponential(1)}`);
  const g = fitLine([notch], { minRadius: 3, tol: 0.3, smoothing: 'optimize', maxStray: 1 });
  check('...within 1 mm it cannot, and says so', g.tight.length > 0 && g.stray.max <= 1 + 0.3 + 0.05, `${g.tight.length} tight, stray ${num(g.stray.max, 2)} mm`);

  // the FFT, and Fourier smoothing
  const N = 64, re = new Float64Array(N), im = new Float64Array(N);
  const r0 = mkRand(3), orig = Array.from({ length: N }, () => r0());
  re.set(orig);
  fft(re, im); fft(re, im, true);
  check('FFT then inverse gives the signal back', orig.every((v, i) => Math.abs(re[i] - v) < 1e-12 && Math.abs(im[i]) < 1e-12), '');
  const cre = Float64Array.from({ length: N }, (_, i) => Math.cos((2 * Math.PI * 5 * i) / N)), cim = new Float64Array(N);
  fft(cre, cim);
  check('...a cosine of 5 cycles is all in bins 5 and 59', Math.abs(cre[5] - N / 2) < 1e-9 && Math.abs(cre[59] - N / 2) < 1e-9 && Math.abs(cre[6]) < 1e-9, '');
  // a 200 mm line with a 2 mm wiggle (amplitude 0.5) and a 200 mm bow (amplitude 5)
  const wav = [];
  for (let s = 0; s <= 200; s += 0.1) wav.push(s, 0.5 * Math.sin((2 * Math.PI * s) / 2) + 5 * Math.sin((Math.PI * s) / 200));
  const fw = fourierLine(wav, Array(wav.length / 2 - 1).fill('edge'), 10, 0);
  const n2 = fw.pts.length / 2;
  let wig = 0, bow = 0;
  for (let j = 0; j < n2; j++) {
    const x = fw.pts[2 * j], y = fw.pts[2 * j + 1];
    wig = Math.max(wig, Math.abs(y - 5 * Math.sin((Math.PI * x) / 200)));
    bow = Math.max(bow, y);
  }
  check('Fourier, λ = 10 mm: the 2 mm wiggle is gone, the 200 mm bow kept', wig < 0.05 && bow > 4.9 && bow < 5.1, `wiggle left ${num(wig, 3)} mm, bow ${num(bow, 3)} mm`);
  check('...and the ends do not move', fw.pts[0] === wav[0] && fw.pts[1] === wav[1] && fw.pts[2 * n2 - 2] === wav[wav.length - 2] && fw.pts[2 * n2 - 1] === wav[wav.length - 1], '');
  const fn = fitLine([notch], { minRadius: 3, tol: 0.3, smoothing: 'fourier', fourierScale: 15 });
  const fnc = continuity(fn.path, 1e-3);   // near-straight arcs of huge radius carry ~1e-5 rad of rounding
  check('Fourier, λ = 15 mm: the notch is no longer tight, one tangent line', fn.tight.length === 0 && fnc.gap < 1e-6 && fnc.kinks === 0, `${fn.tight.length} tight, stray ${num(fn.stray.max, 2)} mm, ${fnc.kinks} kinks, worst ${fnc.kink.toExponential(1)}`);

  // PID steering
  const radii = (path) => path.segs.filter((s) => s.k === 'A').map((s) => s.r);
  const sp = steerLine([0, 0, 60, 0], ['edge'], 3, {});
  const spEnd = sp.path.segs[sp.path.segs.length - 1];
  check('PID on a straight: a straight, ending at its end', sp.path.segs.every((s) => s.k === 'L') && Math.abs(spEnd.x - 60) < 0.5 && Math.abs(spEnd.y) < 1e-9, `${sp.path.segs.length} segs, ends at ${num(spEnd.x, 2)}, ${num(spEnd.y, 3)}`);
const capped = JSON.stringify(steerLine(notch.pts, Array(4).fill('edge'), 3, { d: 5 }).path), atCap = JSON.stringify(steerLine(notch.pts, Array(4).fill('edge'), 3, { d: 2 }).path);  check('PID: a D above 2 steers as D 2 (the cap)', capped === atCap, '');
  const pn = fitLine([notch], { minRadius: 3, tol: 0.3, smoothing: 'pid', pid: { look: 6 } });
  const pnc = continuity(pn.path, 1e-6);
  check('PID over the notch: no arc tighter than 3 mm, tangent throughout, nothing tight', radii(pn.path).every((r) => r >= 3 - 1e-9) && pnc.kinks === 0 && pn.tight.length === 0,
    `tightest ${num(Math.min(...radii(pn.path)), 2)} mm, stray ${num(pn.stray.max, 2)} mm`);
  // a dead end: 40 mm out and straight back
  const hp = steerLine([0, 0, 40, 0, 0, 0.001], ['edge', 'retrace'], 3, { look: 6 });
  const hpEnd = hp.path.segs[hp.path.segs.length - 1];
  check('PID at a dead end: loops round at the radius and comes back to the end', radii(hp.path).every((r) => r >= 3 - 1e-9) && Math.hypot(hpEnd.x, hpEnd.y) < 1, `ends ${num(Math.hypot(hpEnd.x, hpEnd.y), 2)} mm from the end, ${hp.steps} steps`);

  // Dubins joins: a stroke, a 2 mm sideways join (two 3 mm fillets need 6), a stroke back
  const runs = [{ pts: [0, 0, 20, 0], kind: 'edge' }, { pts: [20, 0, 20, 2], kind: 'join' }, { pts: [20, 2, 0, 2], kind: 'edge' }];
  const plain = fitLine(runs, { minRadius: 3, tol: 0.3, joins: 'straight' });
  const dj = fitLine(runs, { minRadius: 3, tol: 0.3, joins: 'dubins' });
  const cd = continuity(dj.path);
  check('a hairpin join: tight as a straight, none as a Dubins path', plain.tight.length > 0 && dj.tight.length === 0 && cd.kink < 1e-6 && cd.gap < 1e-6,
    `${plain.tight.length} → ${dj.tight.length} tight, kink ${cd.kink.toExponential(1)}`);
  check('...the join\'s arcs are at the radius', dj.path.segs.filter((s) => s.kind === 'join' && s.k === 'A').every((s) => Math.abs(s.r - 3) < 1e-9), '');
  const ms = measureStray([0, 0, 10, 0], ['edge'], { x0: 0, y0: 1, segs: [{ k: 'L', x: 10, y: 1 }] });
  check('stray: a line 1 mm off reads 1 mm', Math.abs(ms.max - 1) < 1e-9 && Math.abs(ms.mean - 1) < 1e-9, `${ms.max}`);
}
