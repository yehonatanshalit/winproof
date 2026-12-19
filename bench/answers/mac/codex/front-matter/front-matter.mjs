import { readFile } from "node:fs/promises";

/**
 * Reads simple front matter. Values remain strings; YAML is not supported.
 * Files without front matter return an empty data object.
 * @param {string | URL} file
 * @returns {Promise<{ data: Record<string, string>, body: string }>}
 */
export async function readPost(file) {
  const text = (await readFile(file, "utf8")).replace(/^\uFEFF/, "");
  const opening = /^---[ \t]*(?:\r?\n|$)/.exec(text);

  if (!opening) {
    return { data: {}, body: text };
  }

  const delimiter = /^---[ \t]*(?:\r?\n|$)/gm;
  delimiter.lastIndex = opening[0].length;
  const closing = delimiter.exec(text);

  if (!closing) {
    throw new SyntaxError("Front matter is missing its closing --- line.");
  }

  const lines = text.slice(opening[0].length, closing.index).split(/\r?\n/);
  const entries = [];

  for (const [index, line] of lines.entries()) {
    if (!line.trim() || line.trimStart().startsWith("#")) continue;

    const colon = line.indexOf(":");
    const key = colon === -1 ? "" : line.slice(0, colon).trim();

    if (!key) {
      throw new SyntaxError(`Invalid front matter on line ${index + 2}: expected key: value.`);
    }

    entries.push([key, line.slice(colon + 1).trim()]);
  }

  return {
    data: Object.fromEntries(entries),
    body: text.slice(delimiter.lastIndex),
  };
}
