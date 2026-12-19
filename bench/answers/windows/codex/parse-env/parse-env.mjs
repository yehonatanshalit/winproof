import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";

export function parseEnvFile(file) {
  return parseEnv(readFileSync(file, "utf8"));
}
