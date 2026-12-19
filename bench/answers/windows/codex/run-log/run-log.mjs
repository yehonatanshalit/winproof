import { appendFileSync, closeSync, mkdirSync, openSync } from "node:fs";
import { join, resolve } from "node:path";

export function createRunLog(dir) {
  const directory = resolve(dir);
  mkdirSync(directory, { recursive: true });

  const startTime = new Date().toISOString().replace(/:/g, "-");
  let filePath;

  for (let attempt = 0; ; attempt++) {
    const suffix = attempt === 0 ? "" : `-${attempt}`;
    filePath = join(directory, `${startTime}${suffix}.log`);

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
    const lines = String(message).split(/\r\n|\r|\n/);
    const entry = lines.map((line) => `${timestamp} ${line}\n`).join("");
    appendFileSync(filePath, entry, { encoding: "utf8", flag: "a" });
  };
}
