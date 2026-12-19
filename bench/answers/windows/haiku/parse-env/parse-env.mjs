import { readFile } from "node:fs/promises";

const LINE_PATTERN = /^([A-Za-z_][A-Za-z0-9_.-]*)\s*=\s*(.*)$/;

function findClosingDoubleQuote(str) {
  for (let i = 0; i < str.length; i++) {
    if (str[i] === "\\") {
      i++;
      continue;
    }
    if (str[i] === '"') return i;
  }
  return -1;
}

function unescapeDouble(str) {
  return str.replace(/\\([\s\S])/g, (_, ch) => {
    switch (ch) {
      case "n":
        return "\n";
      case "r":
        return "\r";
      case "t":
        return "\t";
      default:
        return ch;
    }
  });
}

export async function parseEnvFile(file) {
  const text = (await readFile(file, "utf8")).replace(/^\uFEFF/, "");
  const lines = text.split(/\r?\n/);
  const result = {};

  for (let i = 0; i < lines.length; i++) {
    let line = lines[i].trim();

    if (line === "" || line.startsWith("#")) continue;
    if (line.startsWith("export ")) line = line.slice("export ".length).trimStart();

    const match = LINE_PATTERN.exec(line);
    if (!match) continue;

    const key = match[1];
    const raw = match[2];
    let value;

    if (raw.startsWith('"') || raw.startsWith("'")) {
      const quote = raw[0];
      const findEnd = (s) => (quote === '"' ? findClosingDoubleQuote(s) : s.indexOf("'"));

      let body = raw.slice(1);
      let end = findEnd(body);

      // Quoted values may span multiple lines.
      while (end === -1 && i + 1 < lines.length) {
        i++;
        body += "\n" + lines[i];
        end = findEnd(body);
      }

      if (end === -1) {
        // Unterminated quote: keep the remainder as-is.
        value = body;
      } else {
        const content = body.slice(0, end);
        value = quote === '"' ? unescapeDouble(content) : content;
      }
    } else {
      // Unquoted: strip inline comments that start after whitespace or at the beginning.
      value = raw.replace(/(^|\s+)#.*$/, "").trim();
    }

    result[key] = value;
  }

  return result;
}
