// Renders the app icon (flame over a dusk island) to PNGs with the preinstalled Chromium.
const { chromium } = require('playwright');
const html = `<html><body style="margin:0"><div id="i" style="width:512px;height:512px;position:relative;overflow:hidden;
background:radial-gradient(circle at 50% 78%, #ff9a5a 0%, #8a3a6a 38%, #1b1440 75%)">
<div style="position:absolute;left:0;right:0;bottom:0;height:120px;background:#2a2050;clip-path:polygon(0 60%,18% 35%,30% 55%,50% 20%,68% 50%,82% 30%,100% 55%,100% 100%,0 100%)"></div>
<svg viewBox="0 0 100 100" style="position:absolute;left:106px;top:70px;width:300px;height:300px;filter:drop-shadow(0 0 24px #ffa040)">
<path d="M50 4 C62 28 82 38 78 64 C75 84 62 96 50 96 C38 96 25 84 22 64 C19 44 34 36 38 18 C44 32 48 36 50 4Z" fill="#ff6a2a"/>
<path d="M50 34 C58 50 68 56 66 72 C64 84 57 90 50 90 C43 90 36 84 34 72 C33 60 42 54 50 34Z" fill="#ffc070"/>
<path d="M50 58 C54 66 58 70 57 78 C56 84 53 86 50 86 C47 86 44 84 43 78 C42 72 47 68 50 58Z" fill="#fff4d0"/></svg>
</div></body></html>`;
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 512, height: 512 } });
  await p.setContent(html);
  for (const s of [1024, 512, 192, 180]) {
    await p.setViewportSize({ width: 512, height: 512 });
    const buf = await p.locator('#i').screenshot();
    const p2 = await b.newPage({ viewport: { width: s, height: s } });
    await p2.setContent(`<img src="data:image/png;base64,${buf.toString('base64')}" style="width:${s}px;height:${s}px;display:block">`);
    await p2.screenshot({ path: `public/icon-${s}.png` }); await p2.close();
  }
  await b.close();
})();
