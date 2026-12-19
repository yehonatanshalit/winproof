import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, it } from "node:test";
import { fileURLToPath } from "node:url";

const bin = fileURLToPath(new URL("../bin/winproof.js", import.meta.url));
// A space, because the path of a project may have one.
const folder = realpathSync(mkdtempSync(path.join(os.tmpdir(), "winproof run ")));
after(() => rmSync(folder, { recursive: true, force: true }));

function run(name, code, ...args) {
  writeFileSync(path.join(folder, name), code);
  // On GitHub Actions the problems are also written to stdout, as annotations.
  const env = { ...process.env, GITHUB_ACTIONS: "" };
  return spawnSync(process.execPath, [bin, "run", "--", "node", ...args, name], { cwd: folder, encoding: "utf8", env });
}

it("reports a program whose name is only known while running", () => {
  const { status, stderr, stdout } = run(
    "shim.mjs",
    `import { spawn } from "node:child_process";
const tool = ["n", "pm"].join("");
spawn(tool, ["-v"]).on("error", () => {});
console.log("output");`,
  );
  assert.match(stderr, /shim\.mjs:3 would fail on Windows\n.*'npm' is a script here/);
  assert.equal(stdout, "output\n");
  assert.equal(status, 1);
});

it("also sees promisified functions, CommonJS and child processes", () => {
  writeFileSync(
    path.join(folder, "child.cjs"),
    `const { execFile } = require("child_process");
require("util").promisify(execFile)("npx", ["-v"]).catch(() => {});`,
  );
  const { stderr } = run(
    "parent.cjs",
    `require("child_process").fork("child.cjs");
try { require("fs").writeFileSync("12:30:00.log", ""); } catch {}`,
  );
  assert.match(stderr, /child\.cjs:2/);
  assert.match(stderr, /parent\.cjs:2 would fail.*\n.*':' is not allowed/);
});

it("says nothing about code that has its own way for Windows", () => {
  const { status, stderr } = run(
    "handled.mjs",
    `import { spawn } from "node:child_process";
const isWindows = process.platform === "win32";
if (!isWindows || process.argv) spawn("npm", ["-v"]).on("error", () => {});
process.getuid?.();`,
  );
  assert.equal(status, 0, stderr);
  assert.match(stderr, /in code that has its own way/);
});

it("keeps the exit code, the arguments and the errors of the command", () => {
  const { status, stdout } = run(
    "exit.mjs",
    `import { spawnSync, execFileSync } from "node:child_process";
try { execFileSync("no-such-program"); } catch (error) { console.log(error.code, error.path); }
console.log(spawnSync.name, spawnSync.length, spawnSync(process.execPath, ["-p", "1 + 1"]).stdout.toString().trim());
process.exitCode = 7;`,
  );
  assert.equal(stdout, "ENOENT no-such-program\nspawnSync 3 2\n");
  assert.equal(status, 7);
});

it("needs a command", () => {
  const { status, stderr } = spawnSync(process.execPath, [bin, "run"], { encoding: "utf8" });
  assert.equal(status, 2);
  assert.match(stderr, /needs a command/);
});
