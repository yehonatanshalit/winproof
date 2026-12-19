#!/usr/bin/env node
// find-todos.mjs — print every TODO comment under a folder as path:line: text
// Usage: node find-todos.mjs [folder]   (defaults to the current directory)

import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";

const SKIP_DIR_NAMES = new Set(["node_modules", ".git"]);
const SKIP_REL_PATHS = new Set(["src/generated"]);
const MAX_FILE_SIZE = 5 * 1024 * 1024; // skip files larger than 5 MB

// A comment marker (//, /*, <!--, #, --, or a leading * in a block comment)
// followed by text that contains the word TODO.
const TODO_RE = /(?:\/\/|\/\*|<!--|#|--|^\s*\*)\s*(.*?\bTODO\b.*)$/;

const root = path.resolve(process.argv[2] ?? ".");

const toPosix = (p) => p.split(path.sep).join("/");

async function* walk(dir) {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch (err) {
    console.error(`Cannot read directory ${dir}: ${err.message}`);
    return;
  }
  entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    const rel = toPosix(path.relative(root, full));

    if (entry.isDirectory()) {
      if (SKIP_DIR_NAMES.has(entry.name) || SKIP_REL_PATHS.has(rel)) continue;
      yield* walk(full);
    } else if (entry.isFile()) {
      yield { full, rel };
    }
  }
}

function looksBinary(buf) {
  const len = Math.min(buf.length, 8000);
  for (let i = 0; i < len; i++) if (buf[i] === 0) return true;
  return false;
}

async function scanFile({ full, rel }) {
  let buf;
  try {
    const { size } = await stat(full);
    if (size > MAX_FILE_SIZE) return;
    buf = await readFile(full);
  } catch (err) {
    console.error(`Cannot read ${rel}: ${err.message}`);
    return;
  }
  if (looksBinary(buf)) return;

  const lines = buf.toString("utf8").split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const match = TODO_RE.exec(lines[i]);
    if (!match) continue;
    const text = match[1].replace(/\s*(?:\*\/|-->)\s*$/, "").trim();
    console.log(`${rel}:${i + 1}: ${text}`);
  }
}

try {
  const info = await stat(root);
  if (!info.isDirectory()) throw new Error("not a directory");
} catch (err) {
  console.error(`Invalid folder "${root}": ${err.message}`);
  process.exit(1);
}

for await (const file of walk(root)) {
  await scanFile(file);
}
