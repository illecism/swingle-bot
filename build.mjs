// Builds the bookmarklet and the install page.
//   npm install && npm run build
// Outputs: dist/bot.min.js, dist/bookmarklet.txt, dist/bookmarklet-loader.txt, docs/index.html
// The loader is a tiny bookmarklet that fetches dist/bot.min.js from jsDelivr
// (this repo is public) instead of embedding the whole bot — same bot, far
// less to copy. The ?t= timestamp keeps the CDN from serving a stale build.
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

mkdirSync('dist', { recursive: true });
await build({ entryPoints: ['src/bot.js'], outfile: 'dist/bot.min.js', minify: true, target: 'safari15' });
await build({ entryPoints: ['src/inject.js'], outfile: 'dist/inject.min.js', minify: true, target: 'safari15' });

const code = readFileSync('dist/bot.min.js', 'utf8').trim().replace(/;\s*$/, '');
const bookmarklet = 'javascript:' + encodeURIComponent('void ' + code);
new Function(decodeURIComponent(bookmarklet.slice('javascript:'.length)));   // throws if it no longer parses
writeFileSync('dist/bookmarklet.txt', bookmarklet);

const loaderCode = "void(()=>{const s=document.createElement('script');s.src='https://cdn.jsdelivr.net/gh/illecism/swingle-bot@stable/s1/dist/inject.min.js?t='+Date.now();s.onerror=()=>alert('Swingle loader: injector script failed to load');document.head.appendChild(s);setTimeout(()=>{if(!window.__swbInjectAlive)alert('Swingle loader: injector did not start');},5000);})()";
new Function(loaderCode);   // throws if it no longer parses
const loader = 'javascript:' + encodeURIComponent(loaderCode);
writeFileSync('dist/bookmarklet-loader.txt', loader);
console.log(`loader bookmarklet: ${loader.length} chars`);

const dailyLoaderCode = "void(()=>{window.__swbDaily=1;const s=document.createElement('script');s.src='https://cdn.jsdelivr.net/gh/illecism/swingle-bot@stable/s1/dist/inject.min.js?t='+Date.now();s.onerror=()=>alert('Swingle loader: injector script failed to load');document.head.appendChild(s);setTimeout(()=>{if(!window.__swbInjectAlive)alert('Swingle loader: injector did not start');},5000);})()";
new Function(dailyLoaderCode);
writeFileSync('dist/bookmarklet-loader-daily.txt', 'javascript:' + encodeURIComponent(dailyLoaderCode));
console.log(`daily loader bookmarklet: ${('javascript:' + encodeURIComponent(dailyLoaderCode)).length} chars`);

const page = readFileSync('docs/install.template.html', 'utf8').replace('__BOOKMARKLET__', bookmarklet);
writeFileSync('docs/index.html', page);
console.log(`bookmarklet: ${bookmarklet.length} chars`);
