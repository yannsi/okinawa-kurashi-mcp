// 画面（src/calendar.html と src/calendar.js）を、外から何も読み込まない1つのHTMLにまとめ、
// サーバーが読む dist/calendar-html.mjs に書き出す。
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const here = new URL('.', import.meta.url);
mkdirSync(new URL('dist/', here), { recursive: true });
const out = await build({
  entryPoints: [new URL('src/calendar.js', here).pathname],
  bundle: true, format: 'esm', minify: true, write: false, target: 'es2022', legalComments: 'none',
});
const js = out.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const html = readFileSync(new URL('src/calendar.html', here), 'utf8').replace('/*__VIEW_JS__*/', () => js);
writeFileSync(new URL('dist/calendar-html.mjs', here), '// build.mjs が作るファイル（手で直さない）\nexport default ' + JSON.stringify(html) + ';\n');
console.log(`dist/calendar-html.mjs を書き出しました（${(html.length / 1024).toFixed(0)}KB）`);
