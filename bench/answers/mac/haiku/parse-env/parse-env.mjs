import { readFile } from "node:fs/promises";

/**
 * Parse a .env file and return its variables as a plain object.
 *
 * Supported syntax:
 *  - Blank lines and lines starting with '#' are ignored
 *  - Optional leading 'export ' prefix
 *  - KEY=VALUE pairs (whitespace around '=' is trimmed)
 *  - Single-quoted values are taken literally
 *  - Double-quoted values support escape sequences (\n, \r, \t, \\, \", \')
 *  - Unquoted values may contain an inline comment introduced by " #"
 *  - Values may span multiple lines when quoted
 *
 * @param {string} file Path to the .env file.
 * @returns {Promise<Record<string, string>>}
 */
export async function parseEnvFile(file) {
  const content = await readFile(file, "utf8");
  return parseEnvString(content);
}

function parseEnvString(content) {
  const result = {};
  // Normalize line endings so CRLF files (e.g. from Windows) parse the same as LF files.
  const text = content.replace(/\r\n?/g, "\n");
  let pos = 0;

  while (pos < text.length) {
    // Find the end of the current logical line (unquoted content).
    const lineEnd = text.indexOf("\n", pos);
    const line = text.slice(pos, lineEnd === -1 ? text.length : lineEnd);
    const trimmed = line.trim();

    if (trimmed === "" || trimmed.startsWith("#")) {
      pos = lineEnd === -1 ? text.length : lineEnd + 1;
      continue;
    }

    const match = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_.-]*)\s*=\s*/.exec(line);
    if (!match) {
      // Skip lines that are not valid assignments.
      pos = lineEnd === -1 ? text.length : lineEnd + 1;
      continue;
    }

    const key = match[1];
    let valueStart = pos + match[0].length;
    const first = text[valueStart];

    if (first === '"' || first === "'") {
      const { value, end } = readQuoted(text, valueStart, first);
      result[key] = value;
      // Skip anything after the closing quote on the same line (e.g. comments).
      const nl = text.indexOf("\n", end);
      pos = nl === -1 ? text.length : nl + 1;
    } else {
      const nl = text.indexOf("\n", valueStart);
      const rawEnd = nl === -1 ? text.length : nl;
      let raw = text.slice(valueStart, rawEnd);
      // Strip an inline comment that is preceded by whitespace.
      const commentIdx = raw.search(/\s#/);
      if (commentIdx !== -1) raw = raw.slice(0, commentIdx);
      result[key] = raw.trim();
      pos = rawEnd + 1;
    }
  }

  return result;
}

function readQuoted(text, start, quote) {
  let value = "";
  let i = start + 1;

  while (i < text.length) {
    const ch = text[i];

    if (ch === quote) {
      return { value, end: i + 1 };
    }

    if (quote === '"' && ch === "\\" && i + 1 < text.length) {
      const next = text[i + 1];
      const escapes = { n: "\n", r: "\r", t: "\t", "\\": "\\", '"': '"', "'": "'" };
      if (next in escapes) {
        value += escapes[next];
      } else {
        value += ch + next;
      }
      i += 2;
      continue;
    }

    value += ch;
    i++;
  }

  // Unterminated quote: take the rest of the file as the value.
  return { value, end: text.length };
}
