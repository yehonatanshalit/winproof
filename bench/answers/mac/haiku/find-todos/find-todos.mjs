#!/usr/bin/env node
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';

const SKIP_DIRS = new Set(['node_modules', '.git']);
const SKIP_REL_PATHS = new Set(['src/generated']);
const TODO_RE = /\bTODO\b/;

const root = path.resolve(process.argv[2] ?? '.');

// Normalize to forward slashes so the same rules and output work on Windows and Linux CI.
function toPosix(p) {
  return p.split(path.sep).join('/');
}

async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

  for (const entry of entries) {
    const abs = path.join(dir, entry.name);
    const rel = toPosix(path.relative(root, abs));

    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name) || SKIP_REL_PATHS.has(rel)) continue;
      yield* walk(abs);
    } else if (entry.isFile()) {
      yield abs;
    }
  }
}

async function main() {
  for await (const file of walk(root)) {
    let content;
    try {
      content = await readFile(file, 'utf8');
    } catch {
      continue;
    }
    if (content.includes('\0')) continue; // skip binary files

    const rel = toPosix(path.relative(root, file));
    const lines = content.split(/\r?\n/);
    lines.forEach((line, i) => {
      if (TODO_RE.test(line)) {
        console.log(`${rel}:${i + 1}: ${line.trim()}`);
      }
    });
  }
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
