// AURORA RUN — main.ts (Node 22, standard library only)
// Hands the game in: copies game/ and screenshots/ from beside this file to
// /output (or $MAKEFUN_OUTPUT_DIR outside the grader) and writes
// /output/dossier.json with the vendored make.fun library.
// The output directory is created if missing and never deleted.
import { cpSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

// Hitung file game (rekursif) untuk log ringkasan.
function countFiles(dir) {
  let n = 0;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) n += countFiles(p);
    else if (e.isFile()) n += 1;
  }
  return n;
}

const here = fileURLToPath(new URL('.', import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

mkdirSync(outDir, { recursive: true });
for (const dir of ['game', 'screenshots']) {
  const src = join(here, dir);
  if (!existsSync(src)) throw new Error(`main.ts: missing ${dir}/ beside main.ts`);
  cpSync(src, join(outDir, dir), { recursive: true });
}
// Validasi: screenshots harus tepat 3-4 file (kit menolak <3 atau >4).
const shotFiles = readdirSync(join(outDir, 'screenshots')).filter((f) => /\.(jpe?g|png|webp)$/i.test(f));
if (shotFiles.length < 3 || shotFiles.length > 4) {
  throw new Error(`main.ts: screenshots/ must hold 3-4 images, found ${shotFiles.length}`);
}
const gameFiles = countFiles(join(outDir, 'game'));
const dossier = buildDossier(outDir, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 48 * 1024 * 1024,
  game_path_max_bytes: 1000,
});
writeFileSync(join(outDir, 'dossier.json'), dossier);
console.log(`aurora-run: dossier written to ${join(outDir, 'dossier.json')} (${dossier.length} bytes)`);
console.log(`aurora-run: game files=${gameFiles} screenshots=${shotFiles.length} (${shotFiles.join(', ')})`);
