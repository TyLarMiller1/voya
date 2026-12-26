// node test/look.cjs [phone|desk|wide] ids... : screenshots of booths mid-race, played by a simple aim-bot.
const { chromium } = require('playwright'); const [kind = 'desk', ...ids] = process.argv.slice(2);
(async () => { const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const V = { phone: { width: 390, height: 844 }, desk: { width: 1280, height: 760 }, wide: { width: 844, height: 390 } }[kind];
  const p = await b.newPage({ viewport: V, hasTouch: kind !== 'desk', deviceScaleFactor: 1 }); p.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/GPU stall|ERR_|swiftshader/i.test(m.text()) && console.log(m.type(), m.text().slice(0, 300))); p.on('pageerror', (e) => console.log('PAGEERROR', e.stack.slice(0, 600)));
  await p.goto(process.env.URL || 'http://localhost:8099/'); await p.waitForFunction(() => window.__derby, null, { timeout: 60000 }); if (process.env.TICKETS) await p.evaluate((n) => { __derby.me.earned = n; __derby.go('home'); }, +process.env.TICKETS);
  for (const id of ids) {
    if (id === 'home') { await p.waitForTimeout(2500); await p.screenshot({ path: `shots/${kind}-home.png` }); continue; }
    if (['map', 'shop', 'friends'].includes(id)) { await p.evaluate((i) => __derby.go(i), id); await p.waitForTimeout(1200); await p.screenshot({ path: `shots/${kind}-${id}.png` }); await p.evaluate(() => __derby.go('home')); continue; }
    if (id.startsWith('brief')) { await p.evaluate(() => __derby.brief('pier')); await p.waitForTimeout(1500); await p.screenshot({ path: `shots/${kind}-brief.png` }); continue; }
    const [lv, gun, secs] = id.split(':'); await p.evaluate(([lv, gun, secs]) => { const D = __derby; if (gun) D.me.gun = gun; D.brief(lv); D.go('race'); const m = D.match; m.count = 0; const s = m.sim; window.__stop = false;
      const aim = () => { const f = s.ents.find((e) => e.type === 'mirror' && e.real) || s.ents.find((e) => e.type === 'duck' && e.kind !== 'goose' && Math.abs(e.x) < 1.5 && !e.down) || s.tg || {}; return { x: f.x || 0, y: f.y || 1.2, fire: s.G.pump ? s.pump < 0.9 : true }; };
      for (let i = 0; i < (secs || 14) * 60; i++) { m.step(1 / 60, aim()); if (m.sim.held === 'x') m.power(); } s.ev.length = 0; m.ev.length = 0; const go = () => { if (__stop) return; Object.assign(D.inp, aim()); requestAnimationFrame(go); }; go(); }, [lv, gun, +secs || 0]);
    await p.waitForTimeout(1800); await p.screenshot({ path: `shots/${kind}-${lv}${gun ? '-' + gun : ''}.png` }); console.log(lv, await p.evaluate(() => { window.__stop = true; const i = __derby.view.r.info.render; return `${i.calls} calls ${i.triangles} tris ph ${__derby.match.ph} ents ${__derby.match.sim.ents.length}`; }));
  } await b.close(); })();
