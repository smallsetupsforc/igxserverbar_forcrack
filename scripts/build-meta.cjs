const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'crack-igx-lite.user.js'), 'utf8');
const header = source.match(/^\/\/ ==UserScript==[\s\S]*?^\/\/ ==\/UserScript==/m);
if (!header) throw new Error('Userscript metadata header not found');
fs.writeFileSync(path.join(root, 'crack-igx-lite.meta.js'), header[0] + '\n');
