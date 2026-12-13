import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const bin = fileURLToPath(new URL("../bin/winproof.js", import.meta.url));
const fixtures = fileURLToPath(new URL("../fixtures", import.meta.url));

function run(args, cwd = fixtures) {
  return spawnSync(process.execPath, [bin, ...args], { cwd, encoding: "utf8" });
}

describe("winproof CLI", () => {
  const temps = [];
  after(() => temps.forEach((d) => rmSync(d, { recursive: true, force: true })));

  it("exits 0 and says so for clean code, including CommonJS-only files", () => {
    const r = run(["clean"]);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /No Windows problems found in 2 files/);
    assert.doesNotMatch(r.stdout, /could not be parsed/);
  });

  it("reports every rule and exits 1", () => {
    const r = run(["broken", "--json"]);
    assert.equal(r.status, 1, r.stderr);
    const rules = new Set(JSON.parse(r.stdout).map((f) => f.rule));
    assert.deepEqual([...rules].sort(), [
      "no-dev-null",
      "no-file-url-main-guard",
      "no-process-env-home",
      "no-spawn-shim-without-shell",
      "no-url-pathname-as-path",
    ]);
  });

  it("--fix rewrites the fixable problems and the result runs", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "winproof-"));
    temps.push(dir);
    cpSync(path.join(fixtures, "broken"), dir, { recursive: true });
    const r = run(["--fix", "."], dir);
    assert.match(r.stdout, /Fixed 3 files/);
    const left = new Set(JSON.parse(run([".", "--json"], dir).stdout).map((f) => f.rule));
    assert.deepEqual([...left], ["no-spawn-shim-without-shell"]);
    assert.match(readFileSync(path.join(dir, "guard.mjs"), "utf8"), /if \(isMainModule\(\)\)/);
    const out = execFileSync(process.execPath, [path.join(dir, "guard.mjs")], { encoding: "utf8" });
    assert.match(out, /GUARD-RAN/);
    const devnull = execFileSync(process.execPath, [path.join(dir, "devnull.mjs")], { encoding: "utf8" });
    assert.match(devnull, /devnull ok/);

    // Started through a symlink, as npm bin links are: the fixed check still holds.
    const link = path.join(dir, "linked-guard.mjs");
    try {
      symlinkSync(path.join(dir, "guard.mjs"), link, "file");
    } catch (error) {
      if (error.code === "EPERM") return; // Windows without the right to create symlinks
      throw error;
    }
    assert.match(execFileSync(process.execPath, [link], { encoding: "utf8" }), /GUARD-RAN/);
  });

  it("prints its version", () => {
    const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
    assert.equal(run(["--version"]).stdout.trim(), pkg.version);
  });

  it("exits 2 for a missing path", () => {
    const r = run(["does-not-exist"]);
    assert.equal(r.status, 2);
    assert.match(r.stderr, /no such file or folder/);
  });
});
