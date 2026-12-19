// parse-env.mjs
import { readFileSync } from "node:fs";

const KEY_RE = /(?:export[ \t]+)?([A-Za-z_][\w.-]*)[ \t]*=[ \t]*/y;

const ESCAPES = { n: "\n", r: "\r", t: "\t", '"': '"', "\\": "\\" };

function unescapeDouble(raw) {
  return raw.replace(/\\(.)/gs, (match, ch) => (ch in ESCAPES ? ESCAPES[ch] : match));
}

/**
 * Parse a .env file and return its variables as an object.
 *
 * Supported syntax:
 *   - Blank lines and full-line comments (# ...)
 *   - Optional `export ` prefix
 *   - KEY=value (unquoted; surrounding whitespace trimmed, inline " #" comments removed)
 *   - KEY="value" (supports \n, \r, \t, \", \\ escapes and multi-line values)
 *   - KEY='value' and KEY=`value` (literal, no escapes, multi-line allowed)
 *   - LF, CRLF and CR line endings, and a leading UTF-8 BOM
 *
 * @param {string | URL} file Path to the .env file.
 * @returns {Record<string, string>}
 */
export function parseEnvFile(file) {
  const text = readFileSync(file, "utf8")
    .replace(/^\uFEFF/, "")
    .replace(/\r\n?/g, "\n");

  const vars = {};
  const length = text.length;
  let pos = 0;

  const nextLine = (from) => {
    const nl = text.indexOf("\n", from);
    return nl === -1 ? length : nl + 1;
  };

  while (pos < length) {
    // Skip leading whitespace on the line.
    let start = pos;
    while (start < length && (text[start] === " " || text[start] === "\t")) start++;

    // Blank line or comment.
    if (start >= length || text[start] === "\n" || text[start] === "#") {
      pos = nextLine(start);
      continue;
    }

    KEY_RE.lastIndex = start;
    const match = KEY_RE.exec(text);
    if (!match) {
      pos = nextLine(start);
      continue;
    }

    const key = match[1];
    const valueStart = KEY_RE.lastIndex;
    const quote = text[valueStart];
    let value;
    let next;

    if (quote === '"' || quote === "'" || quote === "`") {
      let j = valueStart + 1;
      let closed = false;
      while (j < length) {
        const ch = text[j];
        if (quote === '"' && ch === "\\") {
          j += 2;
          continue;
        }
        if (ch === quote) {
          closed = true;
          break;
        }
        j++;
      }

      if (closed) {
        const raw = text.slice(valueStart + 1, j);
        value = quote === '"' ? unescapeDouble(raw) : raw;
        next = nextLine(j + 1); // anything after the closing quote (e.g. a comment) is ignored
        vars[key] = value;
        pos = next;
        continue;
      }
      // No closing quote: fall through and treat as an unquoted value.
    }

    const lineEnd = text.indexOf("\n", valueStart);
    const end = lineEnd === -1 ? length : lineEnd;
    value = text
      .slice(valueStart, end)
      .replace(/(^|[ \t])#.*$/, "")
      .trim();
    vars[key] = value;
    pos = end + 1;
  }

  return vars;
}

export default parseEnvFile;
