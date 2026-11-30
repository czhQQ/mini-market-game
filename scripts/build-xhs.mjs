import { readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { zipSync } from 'three/addons/libs/fflate.module.js';
import { buildModelScripts } from './xhs-models.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = join(root, 'dist', 'xiaohongshu');
const archive = join(root, 'dist', 'mini-market-xiaohongshu.zip');
const threeSource = dirname(fileURLToPath(import.meta.resolve('three/src/Three.js')));
const adapters = new Map(
  [
    ['src/i18n', 'src/i18n/xhs.ts'],
    ['src/platform/browser', 'src/platform/xhs.ts'],
    ['src/game/ui/SettingsExtras', 'src/platform/xhsSettings.ts'],
    ['src/game/rendering/modelAsset', 'src/platform/xhsModelAsset.ts'],
  ].map(([source, target]) => [resolve(root, source), resolve(root, target)]),
);

await build({
  root,
  mode: 'xiaohongshu',
  configFile: false,
  publicDir: false,
  base: './',
  plugins: [
    {
      name: 'xiaohongshu-platform',
      enforce: 'pre',
      resolveId(source, importer) {
        if (source === 'three') return join(threeSource, 'Three.js');
        if (!importer || !source.startsWith('.')) return null;
        const file = resolve(dirname(importer), source);
        if (
          file === join(threeSource, 'loaders', 'FileLoader.js') ||
          file === join(threeSource, 'loaders', 'ImageLoader.js')
        )
          return join(root, 'scripts', 'xhs-three-loaders.mjs');
        return adapters.get(file) ?? null;
      },
    },
  ],
  build: {
    outDir: output,
    emptyOutDir: true,
    reportCompressedSize: false,
    target: ['chrome61', 'es2017'],
    cssTarget: 'chrome61',
    modulePreload: false,
    lib: {
      entry: join(root, 'src/main.ts'),
      formats: ['iife'],
      name: 'MiniMarket',
      fileName: () => 'market.js',
      cssFileName: 'market',
    },
  },
});

const readText = async (path) => (await readFile(join(root, path), 'utf8')).replace(/\r\n/g, '\n');
for (const name of ['index.html', 'compat.js', 'compat.css']) {
  await writeFile(join(output, name), await readText('xiaohongshu/' + name));
}
await buildModelScripts(root, output);
await writeFile(
  join(output, 'licenses.json'),
  JSON.stringify(
    {
      'Mini Market Manager code and original assets': await readText('LICENSE'),
      'Three.js': await readText('node_modules/three/LICENSE'),
    },
    null,
    2,
  ) + '\n',
);

// Only the runtime generated in this dedicated output directory enters the ZIP.
const files = {};
const fixedDate = new Date(2000, 0, 1);
for (const name of (await readdir(output)).sort()) {
  if (!/\.(?:html|css|js|json)$/.test(name)) throw new Error('Unexpected runtime file: ' + name);
  files[name] = [await readFile(join(output, name)), { mtime: fixedDate }];
}
const html = files['index.html'][0].toString('utf8');
for (const [, path] of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
  if (!path.startsWith('./') || !Object.hasOwn(files, path.slice(2))) {
    throw new Error('Entry references a missing or external resource: ' + path);
  }
}
if (/<script\b(?![^>]*\bsrc=)|type="module"|\son\w+=/i.test(html)) {
  throw new Error('The mini tool requires external classic scripts.');
}
for (const [name, [bytes]] of Object.entries(files)) {
  const source = bytes.toString('utf8');
  if (
    name.endsWith('.js') &&
    /\b(?:fetch\s*\(|XMLHttpRequest\b|WebSocket\b|localStorage\b|WebAssembly\.|eval\s*\(|new Function\s*\()/.test(
      source,
    )
  ) {
    throw new Error('Unsupported browser capability in ' + name);
  }
  if (name.endsWith('.css') && /@import|url\(\s*["']?(?:https?:|\/)/i.test(source)) {
    throw new Error('Styles must reference packaged resources in ' + name);
  }
}
const packed = zipSync(files, { level: 9 });
if (packed.length > 10 * 1024 * 1024) throw new Error('Package exceeds 10 MiB');
await writeFile(archive, packed);
console.log('Xiaohongshu package:', archive, '(' + packed.length + ' bytes)');
