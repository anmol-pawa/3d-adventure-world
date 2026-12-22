// Packs the Vite build into one self-contained HTML body for claude.ai Artifact hosting.
import fs from 'fs';
import path from 'path';
const dist = 'dist';
const html = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
const js = fs.readdirSync(path.join(dist, 'assets')).filter((f) => f.endsWith('.js')).map((f) => fs.readFileSync(path.join(dist, 'assets', f), 'utf8')).join('\n');
const css = fs.readdirSync(path.join(dist, 'assets')).filter((f) => f.endsWith('.css')).map((f) => fs.readFileSync(path.join(dist, 'assets', f), 'utf8')).join('\n');
const body = html.match(/<body>([\s\S]*)<\/body>/)[1].replace(/<script[\s\S]*?<\/script>/g, '');
const safeJs = js.replace(/<\/script/gi, '<\\/script');
// A complete document: the artifact host serves it as-is (it no longer adds a skeleton).
const out = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Emberfall</title>
<meta name="claude:search" content="Emberfall is a 3D action-adventure game played in the browser or on a phone. You climb floor by floor through floating islands, fighting with sword combos, skills and dashes, relighting beacons and defeating floor bosses with a companion at your side. Low-poly islands with bloom lighting, swimming lagoons, save slots and touch or gamepad controls. An action RPG in the style of tower-climbing anime adventures.">
<meta name="claude:viewport-fit-sides" content="cover">
<style>${css}
html,body{height:100%}</style>
</head>
<body>
${body.trim()}
<script type="module">${safeJs}</script>
</body>
</html>
`;
fs.mkdirSync('artifact', { recursive: true });
fs.writeFileSync('artifact/emberfall.html', out);
console.log('artifact/emberfall.html', (out.length / 1024).toFixed(0) + ' KB');
