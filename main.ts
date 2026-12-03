// main.ts - packager for "Duskline Grand Prix" (best-racing-game-20261202-2000).
//
// Stages the sibling game/ and screenshots/ trees into the output
// directory, then builds output/dossier.json with buildDossier from the
// kit library (vendor/makefun-game.ts).
//
//   node main.ts            (from any working directory)
//
// Deterministic: no clocks, no randomness, no network. Every path is
// resolved from this file's own directory, never from process.cwd().
// The only writes go inside the output directory.

import {
  buildDossier,
  DOSSIER_MAX_BYTES,
  DOSSIER_MAX_IMAGES,
  DossierError,
  GAME_PATH_MAX_BYTES,
  INDEX_HTML_MAX_BYTES,
} from "./vendor/makefun-game.ts";
import type { DossierCaps } from "./vendor/makefun-game.ts";
import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

// Caps handed to buildDossier (and re-checked by the hand audit below).
const CAPS: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

const DOSSIER_FILENAME = "dossier.json";
const GAME_DIRNAME = "game";
const SCREENSHOTS_DIRNAME = "screenshots";
const INDEX_FILENAME = "index.html";

// Magic-byte signatures used to recognise real PNG / JPEG files.
const PNG_MAGIC: readonly number[] = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG_MAGIC: readonly number[] = [0xff, 0xd8, 0xff];

// Screenshot file names: a plain stem plus a .png / .jpg / .jpeg suffix.
const SCREENSHOT_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*\.(png|jpe?g)$/i;

// ---------------------------------------------------------------------------
// Packager
// ---------------------------------------------------------------------------

class Packager {
  private readonly scriptDir: string;
  private readonly outDir: string;

  constructor(scriptDir: string, outDir: string) {
    this.scriptDir = scriptDir;
    this.outDir = outDir;
  }

  // Stage, build the dossier, and write it. Exits 1 on a dossier refusal.
  run(): void {
    this.stage();
    let bytes: Uint8Array;
    try {
      // buildDossier is synchronous and takes the staged entry directory.
      bytes = buildDossier(this.outDir, CAPS);
    } catch (error) {
      if (error instanceof DossierError) {
        this.reportRefusals(error);
        process.exitCode = 1;
        return;
      }
      throw error;
    }
    if (bytes.byteLength > DOSSIER_MAX_BYTES) {
      throw new Error(
        `dossier.json is ${bytes.byteLength} bytes, over the ${DOSSIER_MAX_BYTES} byte cap`,
      );
    }
    // The library returns canonical JSON bytes: write them verbatim.
    writeFileSync(join(this.outDir, DOSSIER_FILENAME), bytes);
  }

  // Mirror-copy game/ and screenshots/ into the output directory.
  private stage(): void {
    mkdirSync(this.outDir, { recursive: true });
    this.copyTree(join(this.scriptDir, GAME_DIRNAME), join(this.outDir, GAME_DIRNAME));
    this.copyTree(join(this.scriptDir, SCREENSHOTS_DIRNAME), join(this.outDir, SCREENSHOTS_DIRNAME));
  }

  // Copy one sibling tree into the output directory. A missing source
  // tree is left missing on purpose: buildDossier then refuses it and
  // the hand audit below reports exactly what is absent.
  private copyTree(source: string, dest: string): void {
    if (!existsSync(source)) return;
    rmSync(dest, { recursive: true, force: true });
    cpSync(source, dest, { recursive: true, dereference: false });
  }

  // Print every hand-audit refusal, then the library's own message.
  private reportRefusals(error: DossierError): void {
    for (const refusal of this.audit()) {
      process.stderr.write(`${refusal}\n`);
    }
    process.stderr.write(`${error.message}\n`);
  }

  // Re-audit the staged trees against the same caps buildDossier uses.
  private audit(): string[] {
    const refusals: string[] = [];
    this.auditGame(join(this.outDir, GAME_DIRNAME), refusals);
    this.auditScreenshots(join(this.outDir, SCREENSHOTS_DIRNAME), refusals);
    return refusals;
  }

  private auditGame(gameDir: string, refusals: string[]): void {
    if (!existsSync(gameDir)) {
      refusals.push("game/: missing directory");
      refusals.push("game/index.html: missing file");
      return;
    }
    const indexPath = join(gameDir, INDEX_FILENAME);
    if (!existsSync(indexPath)) {
      refusals.push("game/index.html: missing file");
    } else {
      const indexBytes = lstatSync(indexPath).size;
      if (indexBytes > INDEX_HTML_MAX_BYTES) {
        refusals.push(
          `game/index.html: ${indexBytes} bytes, over the ${INDEX_HTML_MAX_BYTES} byte cap`,
        );
      }
    }
    let entries = 0;
    let totalBytes = 0;
    const walk = (dir: string, prefix: string): void => {
      const names = readdirSync(dir).sort();
      for (const name of names) {
        const path = join(dir, name);
        const rel = prefix === "" ? name : `${prefix}/${name}`;
        const stored = `${GAME_DIRNAME}/${rel}`;
        entries += 1;
        const info = lstatSync(path);
        if (info.isSymbolicLink()) {
          refusals.push(`${stored}: symlink is not allowed`);
          continue;
        }
        if (info.isDirectory()) {
          walk(path, rel);
          continue;
        }
        if (!info.isFile()) {
          refusals.push(`${stored}: special file is not allowed`);
          continue;
        }
        totalBytes += info.size;
        if (Buffer.byteLength(stored, "utf8") > GAME_PATH_MAX_BYTES) {
          refusals.push(`${stored}: path over the ${GAME_PATH_MAX_BYTES} byte cap`);
        }
      }
    };
    walk(gameDir, "");
    if (entries > CAPS.game_max_files) {
      refusals.push(`game/: ${entries} entries, over the ${CAPS.game_max_files} file cap`);
    }
    if (totalBytes > CAPS.game_max_bytes) {
      refusals.push(`game/: ${totalBytes} bytes, over the ${CAPS.game_max_bytes} byte cap`);
    }
  }

  private auditScreenshots(shotsDir: string, refusals: string[]): void {
    if (!existsSync(shotsDir)) {
      refusals.push("screenshots/: missing directory");
      return;
    }
    const names = readdirSync(shotsDir).sort();
    if (names.length > DOSSIER_MAX_IMAGES) {
      refusals.push(
        `screenshots/: ${names.length} files, over the ${DOSSIER_MAX_IMAGES} image cap`,
      );
    }
    for (const name of names) {
      const path = join(shotsDir, name);
      const info = lstatSync(path);
      if (info.isSymbolicLink()) {
        refusals.push(`screenshots/${name}: symlink is not allowed`);
        continue;
      }
      if (!info.isFile()) {
        refusals.push(`screenshots/${name}: special file is not allowed`);
        continue;
      }
      if (!SCREENSHOT_NAME.test(name)) {
        refusals.push(`screenshots/${name}: bad screenshot name (expected a .png or .jpg name)`);
      }
      if (info.size > CAPS.screenshots.max_bytes) {
        refusals.push(
          `screenshots/${name}: ${info.size} bytes, over the ${CAPS.screenshots.max_bytes} byte cap`,
        );
      }
      const head = readFileSync(path).subarray(0, PNG_MAGIC.length);
      if (!isPng(head) && !isJpeg(head)) {
        refusals.push(`screenshots/${name}: not a PNG or JPEG file (bad magic bytes)`);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Magic-byte helpers
// ---------------------------------------------------------------------------

function matchesMagic(head: Uint8Array, magic: readonly number[]): boolean {
  if (head.length < magic.length) return false;
  for (let i = 0; i < magic.length; i += 1) {
    if (head[i] !== magic[i]) return false;
  }
  return true;
}

function isPng(head: Uint8Array): boolean {
  return matchesMagic(head, PNG_MAGIC);
}

function isJpeg(head: Uint8Array): boolean {
  return matchesMagic(head, JPEG_MAGIC);
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

// Resolve everything from this file's own directory, never from the
// current working directory, so `node <path>/main.ts` works from anywhere.
const scriptDir = dirname(fileURLToPath(import.meta.url));

// MAKEFUN_OUTPUT_DIR stands in for /output outside the grader. A relative
// value is anchored at the script directory; an absolute one is used as-is.
const outDir = process.env.MAKEFUN_OUTPUT_DIR
  ? resolve(scriptDir, process.env.MAKEFUN_OUTPUT_DIR)
  : "/output";

new Packager(scriptDir, outDir).run();
