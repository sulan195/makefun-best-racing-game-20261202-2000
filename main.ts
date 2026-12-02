// EMBERLINE GP — entrypoint (Node 22, standard library only).
// Copies game/ and screenshots/ beside this file to /output and writes
// /output/dossier.json with the vendored make.fun library, exactly as the kit
// requires. Outside the grader, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

const caps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function fail(message) {
  console.error(`main.ts: ${message}`);
  process.exitCode = 1;
}

// Copy game/ (plain files only — no symlinks, the gate refuses them).
const gameDir = join(here, 'game');
if (!existsSync(gameDir)) fail('game/ is missing');
else {
  mkdirSync(join(out, 'game'), { recursive: true });
  cpSync(gameDir, join(out, 'game'), { recursive: true, dereference: true }); // dereference: a symlink must land as plain file contents, never as a link
}

// Copy screenshots/ (3–4 images; the dossier checks count, size and format).
const shotsDir = join(here, 'screenshots');
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(shotsDir)) {
  for (const name of readdirSync(shotsDir).sort()) {
    if (name.startsWith('.')) continue;
    const src = join(shotsDir, name);
    if (lstatSync(src).isFile()) cpSync(src, join(out, 'screenshots', name));
  }
}

// Write the dossier. buildDossier refuses (DossierError) when a cap is over;
// report every broken rule we can see so a local run shows the whole picture.
try {
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
  const shots = readdirSync(join(out, 'screenshots')).filter((n) => !n.startsWith('.'));
  const dossierBytes = lstatSync(join(out, 'dossier.json')).size;
  console.log(`main.ts: wrote ${shots.length} screenshots + dossier.json (${dossierBytes} bytes) to ${out}`);
} catch (err) {
  if (err instanceof DossierError) {
    const problems = [];
    const shots = existsSync(join(out, 'screenshots'))
      ? readdirSync(join(out, 'screenshots')).filter((n) => !n.startsWith('.'))
      : [];
    if (shots.length < 3 || shots.length > 4) problems.push(`screenshots/: ${shots.length} images (need 3–4)`);
    for (const name of shots) {
      const bytes = lstatSync(join(out, 'screenshots', name)).size;
      if (bytes > 262144) problems.push(`screenshots/${name}: ${bytes} bytes (max 262144)`);
    }
    if (!existsSync(join(gameDir, 'index.html'))) problems.push('game/index.html is missing');
    fail(`no dossier.json written: ${problems.length ? problems.join('; ') : err.message} (buildDossier: ${err.message})`);
  } else {
    throw err;
  }
}
