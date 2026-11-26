import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const web=createRequire(path.join(root,'apps/web/package.json'));
const vite=createRequire(web.resolve('vite'));
const {build}=vite('esbuild');
await build({
  entryPoints: {
    'preview-pilot': path.join(root, 'pilot/server.cjs'),
    'preview-direct': path.join(root, 'pilot/direct-runtime.cjs'),
  },
  outdir: path.join(root, 'apps/desktop'),
  outExtension: {'.js': '.cjs'},
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node22',
  external: ['bufferutil', 'utf-8-validate'],
  legalComments: 'eof',
});
console.log('Backend local do OLeaf preparado sem configuracoes privadas.');

