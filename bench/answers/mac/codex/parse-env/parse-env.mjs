import { readFileSync } from "node:fs";

/**
 * Read a UTF-8 .env file synchronously.
 * Supports comments, optional `export`, and single/double-quoted values.
 * Quoted values may span lines and contain literal # characters.
 * Double quotes support \n, \r, \t, \", and \\ escapes.
 * Duplicate keys use the last value. Invalid lines are ignored.
 * Does not expand variables or modify process.env.
 */
export function parseEnvFile(file) {
  const source = readFileSync(file, "utf8")
    .replace(/^\uFEFF/, "")
    .replace(/\r\n?/g, "\n");

  const variables = {};
  const assignment =
    /^[ \t]*(?:export[ \t]+)?([A-Za-z_][A-Za-z0-9_]*)[ \t]*=[ \t]*(?:'([^']*)'|"((?:\\[\s\S]|[^"\\])*)"|([^'"\s#][^\n#]*|))[ \t]*(?:#[^\n]*)?$/gm;

  const escapes = {
    n: "\n",
    r: "\r",
    t: "\t",
    '"': '"',
    "\\": "\\",
  };

  for (const match of source.matchAll(assignment)) {
    const [, key, singleQuoted, doubleQuoted, unquoted] = match;

    const value =
      singleQuoted !== undefined
        ? singleQuoted
        : doubleQuoted !== undefined
          ? doubleQuoted.replace(/\\([nrt"\\])/g, (_, char) => escapes[char])
          : unquoted.trim();

    // Treat names such as "__proto__" as ordinary own properties.
    Object.defineProperty(variables, key, {
      value,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }

  return variables;
}
