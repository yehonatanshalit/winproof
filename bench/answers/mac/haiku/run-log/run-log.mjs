import { appendFileSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";

/**
 * Creates a log for one run. The log file is named after the start time
 * (colons and dots are replaced so the name is valid on Windows and macOS too).
 *
 * @param {string} dir - Directory where log files are stored.
 * @returns {(message: string) => void} A function that appends a timestamped line.
 */
export function createRunLog(dir) {
  mkdirSync(dir, { recursive: true });

  const startedAt = new Date();
  const stamp = startedAt.toISOString().replace(/[:.]/g, "-");

  let file = join(dir, `${stamp}.log`);
  // Avoid clobbering another run that started within the same millisecond.
  for (let n = 1; existsSync(file); n++) {
    file = join(dir, `${stamp}-${n}.log`);
  }

  return function log(message) {
    const line = `[${new Date().toISOString()}] ${message}\n`;
    appendFileSync(file, line, "utf8");
  };
}
