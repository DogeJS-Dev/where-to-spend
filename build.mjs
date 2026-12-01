/* npm run build         -> dist/map.js (page script), dist/map.css, dist/index.mjs (helpers), types,
                            then scripts/build-places.mjs -> dist/site/{places,online,world}.json
   npm run site          -> the above, then copies everything into SITE/map/ and stamps ?v= in SITE/map/index.html
                            (SITE defaults to ../../../dogejs/site; never copies a .mjs to the site) */
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { copyFile, mkdir, readFile, writeFile, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const common = { logLevel: 'error', bundle: true, target: 'es2020', legalComments: 'none', minify: true };

await build({ ...common, entryPoints: ['src/main.ts'], format: 'iife', outfile: 'dist/map.js' });
await build({ ...common, minify: false, entryPoints: ['src/index.ts'], format: 'esm', platform: 'neutral', outfile: 'dist/index.mjs' });
await build({ logLevel: 'error', entryPoints: ['src/map.css'], minify: true, outfile: 'dist/map.css', bundle: true });
execFileSync('npx', ['tsc', '-p', 'tsconfig.build.json'], { stdio: 'inherit' });
execFileSync(process.execPath, ['scripts/build-places.mjs', ...(args.includes('--raw') ? ['--raw', args[args.indexOf('--raw') + 1]] : [])], { stdio: 'inherit', cwd: here });

if (args.includes('--site')) {
  const site = resolve(args[args.indexOf('--site') + 1] ?? resolve(here, '../../../dogejs/site'));
  const dir = resolve(site, 'map');
  if (!existsSync(resolve(dir, 'index.html'))) throw new Error('no ' + dir + '/index.html (the page is written by hand; create it first)');
  await mkdir(resolve(dir, 'vendor'), { recursive: true });
  const copies = [
    ['dist/map.js', 'map.js'], ['dist/map.css', 'map.css'],
    ['dist/site/places.json', 'places.json'], ['dist/site/online.json', 'online.json'], ['dist/site/world.json', 'world.json'],
    ['vendor/leaflet/leaflet.js', 'vendor/leaflet.js'], ['vendor/leaflet/leaflet.css', 'vendor/leaflet.css'],
    ['vendor/leaflet.markercluster/leaflet.markercluster.js', 'vendor/leaflet.markercluster.js'], ['vendor/leaflet.markercluster/MarkerCluster.css', 'vendor/MarkerCluster.css'],
  ];
  for (const [from, to] of copies) await copyFile(resolve(here, from), resolve(dir, to));
  const lic = ['leaflet/LICENSE', 'leaflet.markercluster/MIT-LICENCE.txt', 'world-atlas/LICENSE'];
  const parts = [
    'Third-party files in this folder\n\n',
    'vendor/leaflet.js, vendor/leaflet.css: Leaflet 1.9.4, https://leafletjs.com (BSD-2-Clause)\n',
    'vendor/leaflet.markercluster.js, vendor/MarkerCluster.css: Leaflet.markercluster 1.5.3 (MIT)\n',
    'world.json: Natural Earth 1:110m countries (public domain), from world-atlas 2.0.2 (ISC)\n',
    'places.json: © OpenStreetMap contributors, Open Database License 1.0 (https://opendatacommons.org/licenses/odbl/1-0/)\n',
    'online.json: DogeJS, CC0 1.0\n\n',
  ];
  for (const l of lic) parts.push('---- ' + l + '\n' + (await readFile(resolve(here, 'vendor', l), 'utf8')).trim() + '\n\n');
  await writeFile(resolve(dir, 'vendor/LICENSES.txt'), parts.join(''));
  for (const f of await readdir(dir, { recursive: true })) if (String(f).endsWith('.mjs')) throw new Error('a .mjs file is in the site folder: ' + f);
  // cache stamp: one number for this build, on our own files only
  const v = new Date().toISOString().replace(/\D/g, '').slice(0, 12);
  const page = resolve(dir, 'index.html');
  let html = await readFile(page, 'utf8');
  html = html.replace(/((?:src|href|data-(?:places|online|world))="(?:vendor\/)?(?:map\.js|map\.css|places\.json|online\.json|world\.json|leaflet\.js|leaflet\.css|leaflet\.markercluster\.js|MarkerCluster\.css))(?:\?v=\d+)?"/g, `$1?v=${v}"`);
  await writeFile(page, html);
  console.error('copied to ' + dir + ' (?v=' + v + ')');
}
