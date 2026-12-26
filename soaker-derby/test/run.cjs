// node test/run.cjs booth... : a whole race in the real view, checking every racer's drawn motion on every frame, plus a
// strip of frames at the fastest moment (shots/run-<booth>.jpg). Needs `PORT=8099 npm start`.
const { chromium } = require('playwright'), fs = require('fs'); const ids = process.argv.slice(2);
(async () => { const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await b.newPage({ viewport: { width: 1100, height: 700 } }); let bad = 0; p.on('pageerror', (e) => { bad++; console.log('PAGEERROR', e.stack); });
  await p.goto(process.env.URL || 'http://localhost:8099/'); await p.waitForFunction(() => window.__derby, null, { timeout: 60000 });
  for (const id of ids) {
    const o = await p.evaluate((id) => { const D = __derby, v = D.view, R = v.r, real = R.render; D.me.gun = 'hose'; D.brief(id); D.go('race'); const m = D.match, s = m.sim, prev = [], worst = { leg: 0, legJerk: 0, lean: 0, x: 0, xJerk: 0, tag: 0 }; let top = 0, topT = 0, n = 0, strip = null, frames = [];
      const aim = () => { const f = s.ents.find((e) => e.type === 'mirror' && e.real) || s.ents.find((e) => e.type === 'fire' && !e.down) || s.ents.find((e) => e.type === 'duck' && e.kind !== 'goose' && Math.abs(e.x) < 1.5 && !e.down) || s.tg || {}; return { x: f.x || 0, y: f.y || 1.2, fire: s.tank > 0.05 && !s.dry }; };
      const shoot = () => { R.render = real; v.draw(0, D.inp); const c = document.createElement('canvas'); c.width = 1100; c.height = 330; const k = R.domElement.width / 1100; c.getContext('2d').drawImage(R.domElement, 0, 60 * k, 1100 * k, 330 * k, 0, 0, 1100, 330); R.render = () => {}; return c.toDataURL('image/jpeg', 0.85); };
      R.render = () => {}; const mine = v.run.find((q) => q.l.id === m.me); let after = 0;
      while (n < 60 * 170 && after < 90) { m.step(1 / 60, aim()); if (s.held) m.power(); s.ev.length = 0; m.ev.length = 0; v.draw(1 / 60, D.inp); n++; if (m.ph === 'done') after++; if (m.ph !== 'race' && !after) continue;
        if (mine.s.run > 0.93 && m.t > 8 && frames.length === 0) strip = n; if (strip && frames.length < 6 && (n - strip) % 4 === 0) frames.push(shoot());
        v.run.forEach((q, i) => { const u = q.r.userData, a = { leg: u.legs ? u.legs[0].rotation.z : 0, lean: u.body.rotation.z, x: q.r.position.x, tag: q.t.material.opacity > 0.02 ? q.t.position.x - q.r.position.x : null }, z = prev[i]; top = Math.max(top, Math.abs(q.s.vel));
          if (z) { const d = { leg: a.leg - z.a.leg, x: a.x - z.a.x }; worst.leg = Math.max(worst.leg, Math.abs(d.leg)); worst.lean = Math.max(worst.lean, Math.abs(a.lean - z.a.lean)); worst.x = Math.max(worst.x, Math.abs(d.x)); if (a.tag !== null && z.a.tag !== null) worst.tag = Math.max(worst.tag, Math.abs(a.tag - z.a.tag)); if (z.d) { worst.legJerk = Math.max(worst.legJerk, Math.abs(d.leg - z.d.leg)); worst.xJerk = Math.max(worst.xJerk, Math.abs(d.x - z.d.x)); } prev[i] = { a, d }; } else prev[i] = { a }; }); }
      R.render = real; return { worst, top, frames, n, kind: m.L.racer, ph: m.ph, run: mine.s.run }; }, id);
    const g = (x) => ((x * 180) / Math.PI).toFixed(1), w = o.worst; if (w.leg > 0.21 || w.legJerk > 0.07 || w.lean > 0.05 || w.xJerk > 0.012 || w.tag > 0.01) bad++;
    console.log(id.padEnd(8), o.kind.padEnd(9), `${o.n} frames, ${o.ph}; leg/frame ${g(w.leg)}°, change ${g(w.legJerk)}°, lean ${g(w.lean)}°, travel ${(w.x * 100).toFixed(1)} cm, change ${(w.xJerk * 100).toFixed(2)} cm, tag slip ${(w.tag * 100).toFixed(1)} cm, top ${o.top.toFixed(3)}`);
    o.frames.forEach((f, i) => fs.writeFileSync(`shots/run-${id}-${i}.jpg`, Buffer.from(f.split(',')[1], 'base64')));
  } await b.close(); console.log(bad ? `FAIL ${bad}` : 'smooth'); process.exit(bad ? 1 : 0); })();
