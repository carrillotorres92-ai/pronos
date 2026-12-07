const { chromium } = require('playwright'); const fs = require('fs'); const path = require('path');
(async () => {
  const b = await chromium.launch(); const dir = __dirname;
  for (const l of fs.readFileSync(path.join(dir, 'piezas.txt'), 'utf8').trim().split('\n')) {
    const [n, w, h] = l.split(' '); const p = await b.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1 });
    await p.goto('file://' + path.join(dir, n + '.html')); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(150);
    await p.screenshot({ path: path.join(dir, n + '.png') }); await p.close(); console.log(n);
  }
  await b.close();
})();
