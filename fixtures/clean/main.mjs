import { spawn } from "node:child_process";
import { homedir, devNull } from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = fileURLToPath(import.meta.url);
if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  spawn("node", ["--version"], { stdio: "inherit" });
  console.log(here, homedir(), devNull);
}
