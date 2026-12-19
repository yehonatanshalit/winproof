#!/usr/bin/env node
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(process.argv[2] ?? ".");

// Recognizes //, /* ... */, #, and <!-- ... --> comments.
// Quoted strings are skipped; this is a lightweight scanner, not a language parser.
function findTodos(source) {
  const results = [];
  let index = 0;
  let line = 1;

  function collect(comment, startLine) {
    for (const [offset, text] of comment.split("\n").entries()) {
      const match = /\bTODO\b.* /u.exec(`${text} `);
      if (match) {
        results.push({
          line: startLine + offset,
          text: match[0].trim(),
        });
      }
    }
  }

  while (index < source.length) {
    const character = source[index];

    if (character === "\n") {
      line++;
      index++;
      continue;
    }

    if (character === '"' || character === "'" || character === "`") {
      const quote = character;
      index++;
      while (index < source.length) {
        if (source[index] === "\\") {
          if (source[index + 1] === "\n") line++;
          index += 2;
        } else if (source[index] === quote) {
          index++;
          break;
        } else {
          if (source[index] === "\n") line++;
          index++;
        }
      }
      continue;
    }

    let opener;
    let closer;

    if (source.startsWith("//", index)) {
      opener = "//";
      closer = "\n";
    } else if (character === "#") {
      opener = "#";
      closer = "\n";
    } else if (source.startsWith("/*", index)) {
      opener = "/*";
      closer = "*/";
    } else if (source.startsWith("<!--", index)) {
      opener = "<!--";
      closer = "-->";
    } else {
      index++;
      continue;
    }

    const start = index + opener.length;
    const closingIndex = source.indexOf(closer, start);
    const end = closingIndex === -1 ? source.length : closingIndex;
    const comment = source.slice(start, end);

    collect(comment, line);
    line += comment.split("\n").length - 1;
    index = end + (closingIndex !== -1 && closer !== "\n" ? closer.length : 0);
  }

  return results;
}

async function walk(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name, "en"));

  for (const entry of entries) {
    const absolute = path.join(directory, entry.name);
    const relative = path.relative(root, absolute).split(path.sep).join("/");

    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name === ".git" || relative === "src/generated") {
        continue;
      }
      await walk(absolute);
    } else if (entry.isFile()) {
      const buffer = await readFile(absolute);
      if (buffer.includes(0)) continue; // Skip likely binary files.

      const source = buffer.toString("utf8").replace(/\r\n?/g, "\n");
      for (const todo of findTodos(source)) {
        console.log(`${relative}:${todo.line}: ${todo.text}`);
      }
    }
    // Do not follow symbolic links.
  }
}

try {
  await walk(root);
} catch (error) {
  console.error(`find-todos: ${error.message}`);
  process.exitCode = 1;
}
