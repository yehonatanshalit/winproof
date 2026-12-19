// front-matter.mjs
import { readFile } from "node:fs/promises";

const FENCE = "---";

/**
 * Reads a Markdown file with simple `key: value` front matter between
 * `---` lines and returns { data, body }.
 *
 * - Handles LF and CRLF line endings and a leading UTF-8 BOM, so files behave
 *   the same on macOS, Linux, and Windows. Line endings are normalized to "\n".
 * - Values are strings. Matching surrounding single or double quotes are removed.
 * - Blank lines and lines starting with "#" inside the front matter are ignored.
 * - If the file has no front matter, data is {} and body is the whole file.
 *
 * @param {string | URL} file
 * @returns {Promise<{ data: Record<string, string>, body: string }>}
 */
export async function readPost(file) {
  let text = await readFile(file, "utf8");

  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  text = text.replace(/\r\n?/g, "\n");

  const lines = text.split("\n");

  if (lines[0].trimEnd() !== FENCE) {
    return { data: {}, body: text };
  }

  let end = -1;
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].trimEnd() === FENCE) {
      end = i;
      break;
    }
  }

  if (end === -1) {
    return { data: {}, body: text };
  }

  const data = {};
  for (const line of lines.slice(1, end)) {
    const trimmed = line.trim();
    if (trimmed === "" || trimmed.startsWith("#")) continue;

    const colon = trimmed.indexOf(":");
    if (colon === -1) continue;

    const key = trimmed.slice(0, colon).trim();
    if (key === "") continue;

    data[key] = unquote(trimmed.slice(colon + 1).trim());
  }

  const body = lines.slice(end + 1).join("\n");
  return { data, body };
}

function unquote(value) {
  if (value.length >= 2) {
    const first = value[0];
    const last = value[value.length - 1];
    if ((first === '"' || first === "'") && first === last) {
      return value.slice(1, -1);
    }
  }
  return value;
}
