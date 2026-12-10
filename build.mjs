// Builds the bookmarklet and the install page.
//   npm install && npm run build
// Outputs: dist/bot.min.js, dist/bookmarklet.txt, docs/index.html
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

mkdirSync('dist', { recursive: true });
await build({ entryPoints: ['src/bot.js'], outfile: 'dist/bot.min.js', minify: true, target: 'safari15' });

const code = readFileSync('dist/bot.min.js', 'utf8').trim().replace(/;\s*$/, '');
const bookmarklet = 'javascript:' + encodeURIComponent('void ' + code);
new Function(decodeURIComponent(bookmarklet.slice('javascript:'.length)));   // throws if it no longer parses
writeFileSync('dist/bookmarklet.txt', bookmarklet);

const page = readFileSync('docs/install.template.html', 'utf8').replace('__BOOKMARKLET__', bookmarklet);
writeFileSync('docs/index.html', page);
console.log(`bookmarklet: ${bookmarklet.length} chars`);
