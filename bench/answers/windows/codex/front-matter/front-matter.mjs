import { readFile } from "node:fs/promises";

export async function readPost(file) {
  const text = (await readFile(file, "utf8")).replace(/^\uFEFF/, "");
  const opening = /^---[ \t]*\r?\n/.exec(text);

  if (!opening) return { data: {}, body: text };

  const rest = text.slice(opening[0].length);
  const closing = /^---[ \t]*(?:\r?\n|$)/m.exec(rest);

  if (!closing) {
    throw new SyntaxError("Front matter is missing its closing --- line.");
  }

  const entries = [];

  for (const line of rest.slice(0, closing.index).split(/\r?\n/)) {
    if (!line.trim() || line.trimStart().startsWith("#")) continue;

    const colon = line.indexOf(":");
    const key = colon >= 0 ? line.slice(0, colon).trim() : "";

    if (!key) {
      throw new SyntaxError(`Invalid front matter line: ${line}`);
    }

    // Simple front matter values are strings, not YAML.
    entries.push([key, line.slice(colon + 1).trim()]);
  }

  return {
    data: Object.fromEntries(entries),
    body: rest.slice(closing.index + closing[0].length),
  };
}
