import { readFile } from "node:fs/promises";

function parseValue(raw) {
  const value = raw.trim();
  if (value === "") return "";
  if (
    (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
    (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
  ) {
    return value.slice(1, -1);
  }
  if (value === "true") return true;
  if (value === "false") return false;
  if (value === "null") return null;
  if (/^-?\d+(\.\d+)?$/.test(value)) return Number(value);
  return value;
}

export async function readPost(file) {
  let text = await readFile(file, "utf8");

  // Strip BOM and normalize line endings
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  text = text.replace(/\r\n?/g, "\n");

  const data = {};
  const lines = text.split("\n");

  if (lines[0].trimEnd() !== "---") {
    return { data, body: text };
  }

  let end = -1;
  for (let i = 1; i < lines.length; i++) {
    if (lines[i].trimEnd() === "---") {
      end = i;
      break;
    }
  }

  if (end === -1) {
    return { data, body: text };
  }

  for (let i = 1; i < end; i++) {
    const line = lines[i];
    if (line.trim() === "" || line.trimStart().startsWith("#")) continue;
    const idx = line.indexOf(":");
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim();
    if (!key) continue;
    data[key] = parseValue(line.slice(idx + 1));
  }

  const body = lines.slice(end + 1).join("\n");
  return { data, body };
}
