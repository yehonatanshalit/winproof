import { appendFileSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";

export function createRunLog(dir) {
  mkdirSync(dir, { recursive: true });

  const startedAt = new Date();
  const stamp = startedAt.toISOString().replace(/[:.]/g, "-");

  let file = join(dir, `run-${stamp}.log`);
  for (let n = 1; existsSync(file); n++) {
    file = join(dir, `run-${stamp}-${n}.log`);
  }

  return function log(message) {
    const line = `${new Date().toISOString()} ${String(message)}\n`;
    appendFileSync(file, line, "utf8");
  };
}
