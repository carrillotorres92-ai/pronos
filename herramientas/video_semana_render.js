// Graba la animación de video_semana.html cuadro por cuadro y la pasa a ffmpeg (H.264, 720x1280).
// Uso: node video_semana_render.js <pagina.html> <salida.mp4> <poster.jpg> [segundos] [fps]
const { chromium } = require('playwright');
const { spawn } = require('child_process');
const path = require('path');

const [html, mp4, poster, seg = '16', fps = '30'] = process.argv.slice(2);
const DUR = Number(seg), FPS = Number(fps), N = Math.round(DUR * FPS);

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 540, height: 960 }, deviceScaleFactor: 4 / 3 });
  await page.goto('file://' + path.resolve(html));
  await page.evaluate(() => document.fonts.ready);
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '24', '-preset', 'medium', '-movflags', '+faststart', '-an', mp4],
    { stdio: ['pipe', 'inherit', 'inherit'] });
  const fin = new Promise((ok, mal) => ff.on('close', (c) => (c === 0 ? ok() : mal(new Error('ffmpeg ' + c)))));
  for (let i = 0; i < N; i++) {
    await page.evaluate((t) => window.pinta(t), i / FPS);
    const buf = await page.screenshot({ type: 'jpeg', quality: 92 });
    if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r));
  }
  ff.stdin.end();
  await fin;
  await page.evaluate((t) => window.pinta(t), Number(process.env.POSTER_T || 9));  // cuadro con las probabilidades
  await page.screenshot({ path: poster, type: 'jpeg', quality: 85 });
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
