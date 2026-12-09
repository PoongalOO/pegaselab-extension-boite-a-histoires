// modules purs compilés à la volée (TypeScript, sans navigateur)
import { build } from 'esbuild';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export async function compiler(...entrees) {
  const dossier = mkdtempSync(join(tmpdir(), 'boite-a-histoires-'));
  await build({ entryPoints: entrees, outdir: dossier, bundle: true, format: 'esm', platform: 'node', outExtension: { '.js': '.mjs' }, logLevel: 'error' });
  return Object.fromEntries(await Promise.all(entrees.map(async (e) => {
    const nom = e.split('/').pop().replace(/\.ts$/, '');
    return [nom, await import(join(dossier, `${nom}.mjs`))];
  })));
}
