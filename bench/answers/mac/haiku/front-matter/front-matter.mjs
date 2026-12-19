import { readFile } from "node:fs/promises";

/**
 * Reads a Markdown file with optional simple `key: value` front matter
 * delimited by `---` lines.
 *
 * @param {string} file - Path to the Markdown file.
 * @returns {Promise<{ data: Record<string, string>, body: string }>}
 */
export async function readPost(file) {
  const text = (await readFile(file, "utf8")).replace(/^\uFEFF/, "");
  const lines = text.split(/\r?\n/);

  const data = {};
  let body = text;

  if (lines[0] === "---") {
    const end = lines.indexOf("---", 1);
    if (end !== -1) {
      for (const line of lines.slice(1, end)) {
        const match = /^([^:#\s][^:]*?)\s*:\s*(.*)$/.exec(line);
        if (match) {
          data[match[1].trim()] = match[2].trim();
        }
      }
      body = lines.slice(end + 1).join("\n");
    }
  }

  return { data, body };
}
