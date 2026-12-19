#!/usr/bin/env node
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";

const args = process.argv.slice(2);
if (args.length > 1) {
  console.error("Usage: node find-todos.mjs [folder]");
  process.exit(1);
}

const root = path.resolve(args[0] ?? ".");
const skippedNames = new Set(["node_modules", ".git"]);

// Recognize common comment styles while ignoring quoted strings.
// This is a lightweight scanner, not a full language parser.
const tokens =
  /"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|`(?:\\[\s\S]|[^`\\])*`|(\/\/[^\r\n]*|\/\*[\s\S]*?(?:\*\/|$)|<!--[\\s\\S]*?-->|#[^\r\n]*)/g;

// HTML comments need an unescaped character class.
const scanner = new RegExp(tokens.source.replace(String.raw`[\\s\\S]`, String.raw`[\s\S]`), "g");

function reportError(file, error) {
  console.error(`${file}: ${error.message}`);
  process.exitCode = 1;
}

async function scanFile(file, relativePath) {
  let bytes;
  try {
    bytes = await readFile(file);
  } catch (error) {
    reportError(relativePath, error);
    return;
  }

  // Skip binary files, including UTF-16 files.
  if (bytes.includes(0)) return;

  const source = bytes.toString("utf8");
  const displayPath = relativePath.split(path.sep).join("/");
  let line = 1;
  let previousIndex = 0;

  for (const match of source.matchAll(scanner)) {
    line += (source.slice(previousIndex, match.index).match(/\r\n|\r|\n/g) ?? []).length;

    const comment = match[1];
    if (comment !== undefined) {
      const lines = comment.split(/\r\n|\r|\n/);
      for (let offset = 0; offset < lines.length; offset++) {
        const todo = /\bTODO\b/.exec(lines[offset]);
        if (!todo) continue;

        const text = lines[offset]
          .slice(todo.index)
          .replace(/\s*(?:\*\/|-->)\s*$/, "")
          .trimEnd();

        console.log(`${displayPath}:${line + offset}: ${text}`);
      }
    }

    line += (match[0].match(/\r\n|\r|\n/g) ?? []).length;
    previousIndex = match.index + match[0].length;
  }
}

async function walk(directory, relativeDirectory = "") {
  let entries;
  try {
    entries = await readdir(directory, { withFileTypes: true });
  } catch (error) {
    reportError(relativeDirectory || ".", error);
    return;
  }

  entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));

  for (const entry of entries) {
    const relativePath = path.join(relativeDirectory, entry.name);
    const absolutePath = path.join(directory, entry.name);

    if (entry.isDirectory()) {
      if (skippedNames.has(entry.name)) continue;
      if (relativePath === path.join("src", "generated")) continue;
      await walk(absolutePath, relativePath);
    } else if (entry.isFile()) {
      await scanFile(absolutePath, relativePath);
    }
    // Do not follow symbolic links, avoiding cycles and paths outside root.
  }
}

try {
  if (!(await stat(root)).isDirectory()) {
    throw new Error("Expected a directory");
  }
  await walk(root);
} catch (error) {
  reportError(root, error);
}
