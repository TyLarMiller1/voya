// node test/strides.cjs : film strips of every racer at each pace, eight frames across a stride, into shots/stride-<racer>.png
const { chromium } = require('playwright'); const KINDS = ['horse', 'bones', 'unicorn', 'astro', 'dragon', 'gold', 'duck', 'seahorse', 'saucer'];
(async () => { const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await b.newPage({ viewport: { width: 1280, height: 720 } }); p.on('pageerror', (e) => console.log('PAGEERROR', e.stack));
  await p.goto((process.env.URL || 'http://localhost:8099/') + 'vendor/three.LICENSE.txt');
  await p.evaluate(async (KINDS) => { document.body.innerHTML = '<canvas id="k" style="position:fixed;inset:0"></canvas>'; const T = await import('/vendor/three.module.min.js'), { racer, trot } = await import('/js/models.js'), { Stride } = await import('/js/motion.js');
    const r = new T.WebGLRenderer({ canvas: document.getElementById('k'), antialias: true, preserveDrawingBuffer: true }); r.setSize(1280, 720, false); const cam = new T.OrthographicCamera(-0.7, 11.4 * 0.98, 5.95, -0.35, -10, 10);
    window.film = (kind) => { const s = new T.Scene(); s.background = new T.Color('#4a2a78'); s.add(new T.HemisphereLight('#fff', '#8870b0', 2.2)); const d = new T.DirectionalLight('#fff', 2.5); d.position.set(-2, 4, 5); s.add(d);
      [0, 0.012, 0.035, 0.08, 0.2].forEach((v, row) => { const st = new Stride(0, 0), g0 = 4.6 - row * 1.15; let P = 0; const dt = 1 / 60; for (let i = 0; i < 180; i++) { P = (P + v * dt); st.step(dt, Math.min(P, 1), v); if (P > 0.9) { P = 0.1; st.p -= 0.8; st.last = 0; } }
        const w0 = st.w; for (let c = 0; c < 8; c++) { st.w = w0 + (c / 8) * 6.283; const g = racer(kind, '#1f8bff'); trot(g, st, 3 + c * 0.1, 0); g.position.set(c * 1.4 + 0.1, g0, 0); s.add(g); } const f = new T.Mesh(new T.BoxGeometry(11.6, 0.03, 0.2), new T.MeshBasicMaterial({ color: '#ffc61a' })); f.position.set(5.3, g0 - 0.06, -0.3); s.add(f); }); r.render(s, cam); };
  }, KINDS);
  for (const k of KINDS) { await p.evaluate((k) => film(k), k); await p.screenshot({ path: `shots/stride-${k}.png` }); } await b.close(); })();
