// Ferrowick Cup: the entry program for make.fun's "best soccer game" bounty.
//
// The entry is an original eleven-a-side football game for the desktop browser: a night match
// between invented clubs under floodlights, played with keyboard and mouse, as plain static files
// under game/ (ES modules on a 2D canvas, no library, no build step, no network request). Its
// screenshots/ are real renders of the game's own scenes (game/?shot=cover|shot|goal|fulltime).
//
// This program hands the game in: it checks the screenshots and the game tree against the gate's
// limits, copies game/ and screenshots/ to the output directory (/output in the grader,
// MAKEFUN_OUTPUT_DIR elsewhere) and writes dossier.json with the kit's buildDossier.
//
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const ROOT = fileURLToPath(new URL('.', import.meta.url));
const OUTPUT = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

/** The gate's caps (RULES.txt, "The gate"): the same numbers buildDossier is given. */
const CAPS: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 48 * 1024 * 1024,
  game_path_max_bytes: 1000,
};

/** Width and height of a PNG or baseline/progressive JPEG, read from its header. */
function imageSize(bytes: Buffer): { width: number; height: number } | null {
  if (bytes.length > 24 && bytes.readUInt32BE(0) === 0x89504e47) return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let at = 2;
  while (at + 9 < bytes.length) {
    if (bytes[at] !== 0xff) return null;
    const marker = bytes[at + 1];
    const length = bytes.readUInt16BE(at + 2);
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { width: bytes.readUInt16BE(at + 7), height: bytes.readUInt16BE(at + 5) };
    }
    at += 2 + length;
  }
  return null;
}

/** Everything that would make the gate refuse this entry, one line each (empty when fine). */
function preflight(): string[] {
  const problems: string[] = [];
  const shots = join(ROOT, 'screenshots');
  const names = existsSync(shots) ? readdirSync(shots).filter((name) => !name.startsWith('.')).sort() : [];
  if (names.length < 3 || names.length > 4) problems.push(`screenshots/ holds ${names.length} images; the gate wants 3 or 4`);
  for (const name of names) {
    if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) problems.push(`screenshots/${name}: names are letters, digits and . _ -, not starting with . or -`);
    const bytes = readFileSync(join(shots, name));
    if (bytes.length > CAPS.screenshots!.max_bytes!) problems.push(`screenshots/${name} is ${bytes.length} bytes (max 262144)`);
    const size = imageSize(bytes);
    if (!size) problems.push(`screenshots/${name} is not a PNG or JPEG`);
    else if (Math.max(size.width, size.height) > 1280 || Math.min(size.width, size.height) < 480) problems.push(`screenshots/${name} is ${size.width}x${size.height} (long side <= 1280, short side >= 480)`);
  }
  let entries = 0;
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      entries += 1;
      if (entry.isDirectory()) walk(join(dir, entry.name));
    }
  };
  walk(join(ROOT, 'game'));
  if (entries > CAPS.game_max_files!) problems.push(`game/ has ${entries} entries (max ${CAPS.game_max_files})`);
  if (!existsSync(join(ROOT, 'game', 'index.html'))) problems.push('game/index.html is missing');
  if (!existsSync(join(ROOT, 'LICENSE'))) problems.push('LICENSE is missing (the entry is MIT licensed)');
  // shots.json records which game scene each screenshot renders; keep the two in step.
  const plan = existsSync(join(ROOT, 'shots.json')) ? (JSON.parse(readFileSync(join(ROOT, 'shots.json'), 'utf8')) as { name: string }[]) : [];
  for (const shot of plan) if (!names.includes(shot.name)) problems.push(`shots.json names ${shot.name}, which is not in screenshots/`);
  return problems;
}

/** The dossier's Game block and, if the source text hit its cap, the line saying what was cut. */
function summarise(dossier: string | Uint8Array): string[] {
  const json = typeof dossier === 'string' ? dossier : Buffer.from(dossier).toString('utf8');
  const text = (JSON.parse(json) as { text: string }).text;
  const lines = text.split('\n');
  const game = lines.filter((line) => /^(Source files|Vendored files|Assets|Totals):/.test(line));
  const cut = lines.filter((line) => line.startsWith('[Cut at'));
  return [...game, ...cut];
}

const problems = preflight();
if (problems.length > 0) {
  console.error(`main.ts: not handing in:\n  ${problems.join('\n  ')}`);
  process.exit(1);
}

mkdirSync(OUTPUT, { recursive: true });
cpSync(join(ROOT, 'game'), join(OUTPUT, 'game'), { recursive: true });
cpSync(join(ROOT, 'screenshots'), join(OUTPUT, 'screenshots'), { recursive: true });
try {
  const dossier = buildDossier(OUTPUT, CAPS);
  writeFileSync(join(OUTPUT, 'dossier.json'), dossier);
  console.log(`main.ts: dossier.json written (${statSync(join(OUTPUT, 'dossier.json')).size} bytes)`);
  for (const line of summarise(dossier)) console.log(`  ${line}`);
} catch (error) {
  if (!(error instanceof DossierError)) throw error;
  console.error(`main.ts: buildDossier refused the entry: ${error.message}`);
  process.exitCode = 1;
}
