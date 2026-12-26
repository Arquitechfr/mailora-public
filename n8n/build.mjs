// n8n accepts no dependency in a community node: the Mailora SDK and its two cryptography packages go in the bundle.
import { copyFile, cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { build } from 'esbuild';

await rm('dist', { recursive: true, force: true });
const { metafile } = await build({
  entryPoints: ['credentials/MailoraApi.credentials.ts', 'nodes/Mailora/Mailora.node.ts', 'nodes/MailoraTrigger/MailoraTrigger.node.ts'],
  outdir: 'dist',
  outbase: '.',
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20.15',
  external: ['n8n-workflow'],
  // The SDK runs everywhere. Here its globals become the ones n8n allows.
  define: { globalThis: 'n8nGlobals' },
  inject: ['nodes/Mailora/shared/globals.ts'],
  metafile: true,
  logLevel: 'warning',
});
await cp('icons', 'dist/icons', { recursive: true });
for (const name of ['Mailora', 'MailoraTrigger']) {
  await mkdir(`dist/nodes/${name}`, { recursive: true });
  await copyFile(`nodes/${name}/${name}.node.json`, `dist/nodes/${name}/${name}.node.json`);
}

// Licenses of the packages inside the bundle.
const folders = new Set(Object.keys(metafile.inputs).flatMap((input) => /^(.*node_modules\/(?:@[^/]+\/)?[^/]+)\//.exec(input)?.[1] ?? []));
const texts = new Map();
for (const folder of folders) {
  const { name, version, license } = JSON.parse(await readFile(join(folder, 'package.json'), 'utf8'));
  if (name.startsWith('@mailora/')) continue;
  texts.set(`${name}@${version}`, `${name} ${version} (${license})\n\n${(await readFile(join(folder, 'LICENSE'), 'utf8')).trim()}`);
}
await writeFile('THIRD-PARTY-LICENSES.txt', `${[...texts].sort(([a], [b]) => a.localeCompare(b)).map(([, text]) => text).join(`\n\n${'-'.repeat(72)}\n\n`)}\n`);
