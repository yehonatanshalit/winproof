// parse-env.mjs
import { readFileSync } from "node:fs";

const KEY_RE = /[ \t]*(?:export[ \t]+)?([A-Za-z_][\w.-]*)[ \t]*=[ \t]*/y;

const ESCAPES = { n: "\n", r: "\r", t: "\t" };

function unescapeDouble(raw) {
  return raw.replace(/\\([nrt"\\'`$])/g, (_, c) => ESCAPES[c] ?? c);
}

/**
 * Parse the text content of a .env file into a plain object.
 *
 * Supported syntax:
 *   - Blank lines and full-line comments (# ...)
 *   - Optional `export ` prefix
 *   - KEY=value (unquoted; inline comments start with " #")
 *   - Single-quoted values (literal, may span lines)
 *   - Double-quoted values (escapes \n \r \t \" \\ ; may span lines)
 *   - Backtick-quoted values (literal, may span lines)
 *   - Trailing comments after a quoted value
 *   - LF, CRLF and CR line endings, and a leading UTF-8 BOM
 */
export function parseEnv(source) {
  const text = String(source)
    .replace(/^\uFEFF/, "")
    .replace(/\r\n?/g, "\n");
  const len = text.length;
  const entries = new Map();

  const nextLine = (from) => {
    const i = text.indexOf("\n", from);
    return i === -1 ? len : i + 1;
  };

  let pos = 0;
  while (pos < len) {
    KEY_RE.lastIndex = pos;
    const match = KEY_RE.exec(text);

    // Blank line, comment, or malformed line: skip it.
    if (!match) {
      pos = nextLine(pos);
      continue;
    }

    const key = match[1];
    pos = KEY_RE.lastIndex;

    let value;
    const quote = text[pos];

    if (quote === '"' || quote === "'" || quote === "`") {
      let end = -1;
      if (quote === '"') {
        for (let j = pos + 1; j < len; j++) {
          if (text[j] === "\\") j++;
          else if (text[j] === '"') {
            end = j;
            break;
          }
        }
      } else {
        end = text.indexOf(quote, pos + 1);
      }

      if (end !== -1) {
        const raw = text.slice(pos + 1, end);
        value = quote === '"' ? unescapeDouble(raw) : raw;
        pos = nextLine(end + 1); // ignore anything after the closing quote
        entries.set(key, value);
        continue;
      }
      // No closing quote: fall through and treat as an unquoted value.
    }

    let lineEnd = text.indexOf("\n", pos);
    if (lineEnd === -1) lineEnd = len;
    value = text
      .slice(pos, lineEnd)
      .replace(/(^|[ \t])#.*$/, "")
      .trim();
    pos = lineEnd + 1;
    entries.set(key, value);
  }

  return Object.fromEntries(entries);
}

/**
 * Read and parse a .env file.
 * @param {string | URL} file Path to the .env file.
 * @returns {Record<string, string>}
 */
export function parseEnvFile(file) {
  return parseEnv(readFileSync(file, "utf8"));
}
