import { appendFileSync, closeSync, mkdirSync, openSync } from "node:fs";
import { resolve, join } from "node:path";

export function createRunLog(dir) {
  const startedAt = new Date().toISOString().replaceAll(":", "-");
  const directory = resolve(dir);
  mkdirSync(directory, { recursive: true });

  let filePath;
  for (let suffix = 0; ; suffix++) {
    const name = `${startedAt}${suffix ? `-${suffix}` : ""}.log`;
    filePath = join(directory, name);

    let fd;
    try {
      fd = openSync(filePath, "wx", 0o600);
    } catch (error) {
      if (error.code === "EEXIST") continue;
      throw error;
    }
    closeSync(fd);
    break;
  }

  return function log(message) {
    const timestamp = new Date().toISOString();
    const lines = String(message)
      .split(/\r\n|\r|\n/)
      .map((line) => `${timestamp} ${line}\n`)
      .join("");

    appendFileSync(filePath, lines, { encoding: "utf8" });
  };
}
