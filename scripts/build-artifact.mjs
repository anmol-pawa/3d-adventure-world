// Packs the Vite build into one self-contained HTML body for claude.ai Artifact hosting.
import fs from 'fs';
import path from 'path';
const dist = 'dist';
const html = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
const js = fs.readdirSync(path.join(dist, 'assets')).filter((f) => f.endsWith('.js')).map((f) => fs.readFileSync(path.join(dist, 'assets', f), 'utf8')).join('\n');
const css = fs.readdirSync(path.join(dist, 'assets')).filter((f) => f.endsWith('.css')).map((f) => fs.readFileSync(path.join(dist, 'assets', f), 'utf8')).join('\n');
const body = html.match(/<body>([\s\S]*)<\/body>/)[1].replace(/<script[\s\S]*?<\/script>/g, '');
const safeJs = js.replace(/<\/script/gi, '<\\/script');
const out = `<title>Emberfall</title>
<meta name="claude:viewport-fit-sides" content="cover">
<style>${css}
html,body{height:100%}</style>
${body.trim()}
<script type="module">${safeJs}</script>
`;
fs.mkdirSync('artifact', { recursive: true });
fs.writeFileSync('artifact/emberfall.html', out);
console.log('artifact/emberfall.html', (out.length / 1024).toFixed(0) + ' KB');
