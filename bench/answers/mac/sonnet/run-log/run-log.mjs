// run-log.mjs
import { mkdirSync, openSync, closeSync, appendFileSync } from "node:fs";
import { join, resolve } from "node:path";

/**
 * Create a new log file for this run, named after the start time.
 * Returns a log(message) function that appends timestamped lines.
 *
 * @param {string} dir Directory in which to create the log file.
 * @returns {(message: unknown) => void}
 */
export function createRunLog(dir) {
  if (typeof dir !== "string" || dir === "") {
    throw new TypeError("createRunLog(dir): dir must be a non-empty string");
  }

  const absDir = resolve(dir);
  mkdirSync(absDir, { recursive: true });

  // ISO start time, with ":" replaced so the name is valid on every OS
  // (macOS, Linux CI, and Windows).
  const stamp = new Date().toISOString().replace(/:/g, "-");

  // 'wx' fails if the file already exists, so two runs starting in the same
  // millisecond never share a file. Add a numeric suffix on collision.
  let file;
  for (let i = 0; ; i++) {
    const name = i === 0 ? `${stamp}.log` : `${stamp}-${i}.log`;
    const candidate = join(absDir, name);
    try {
      closeSync(openSync(candidate, "wx"));
      file = candidate;
      break;
    } catch (err) {
      if (err.code !== "EEXIST") throw err;
    }
  }

  function log(message) {
    const text =
      typeof message === "string"
        ? message
        : message instanceof Error
          ? (message.stack ?? String(message))
          : String(message);

    const ts = new Date().toISOString();
    // Timestamp every line of a multi-line message; always use "\n"
    // so logs look the same on Mac and Linux.
    const out =
      text
        .split(/\r?\n/)
        .map((line) => `${ts} ${line}`)
        .join("\n") + "\n";

    appendFileSync(file, out);
  }

  return log;
}
