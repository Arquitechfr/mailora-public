// One file without dependencies: `npx` starts at once, and what runs is what was reviewed.
import { chmod, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { build } from 'esbuild';

await rm('dist', { recursive: true, force: true });
const { metafile } = await build({
  entryPoints: { mailora: 'src/bin.ts' },
  outdir: 'dist',
  outExtension: { '.js': '.mjs' },
  chunkNames: '[name]-[hash]',
  bundle: true,
  splitting: true,
  platform: 'node',
  format: 'esm',
  target: 'node20.12',
  metafile: true,
  // Some bundled packages are still CommonJS and call `require`.
  banner: { js: "import { createRequire as __createRequire } from 'node:module';\nconst require = __createRequire(import.meta.url);" },
  logLevel: 'warning',
});
await chmod('dist/mailora.mjs', 0o755);

/** Packages whose license is only in their repository. Text: https://github.com/earendil-works/pi/blob/main/LICENSE */
const MIT_HOLDERS = { '@earendil-works/pi-tui': 'Copyright (c) 2026 Earendil Inc.' };

// Licenses of the packages inside the bundle.
const folders = new Set(Object.keys(metafile.inputs).flatMap((input) => /^(.*node_modules\/(?:@[^/]+\/)?[^/]+)\//.exec(input)?.[1] ?? []));
const texts = new Map();
for (const folder of folders) {
  const { name, version, license } = JSON.parse(await readFile(join(folder, 'package.json'), 'utf8'));
  if (name.startsWith('@mailora/')) continue;
  const text = (await firstText(folder)) ?? (license === 'MIT' && MIT_HOLDERS[name] ? await mitText(MIT_HOLDERS[name]) : null);
  if (!text) throw new Error(`No license file in ${name}, the bundle cannot ship without it (${dirname(folder)})`);
  texts.set(`${name}@${version}`, `${name} ${version} (${license})\n\n${text.trim()}`);
}
await writeFile('THIRD-PARTY-LICENSES.txt', `${[...texts].sort(([a], [b]) => a.localeCompare(b)).map(([, text]) => text).join(`\n\n${'-'.repeat(72)}\n\n`)}\n`);

async function firstText(folder) {
  for (const name of ['LICENSE', 'LICENSE.md', 'LICENSE.txt', 'license', 'LICENCE']) {
    const text = await readFile(join(folder, name), 'utf8').catch(() => null);
    if (text) return text;
  }
  return null;
}

/** Our own license is the same text, with another holder. */
async function mitText(holder) {
  return (await readFile('LICENSE', 'utf8')).replace(/^Copyright .*$/m, holder);
}
