import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { scan } from "../src/scan.js";

const bin = fileURLToPath(new URL("../bin/winproof.js", import.meta.url));
const fixtures = fileURLToPath(new URL("../fixtures", import.meta.url));

function run(args, cwd = fixtures) {
  // On GitHub Actions every problem is also written as an annotation.
  const env = { ...process.env, GITHUB_ACTIONS: "" };
  return spawnSync(process.execPath, [bin, ...args], { cwd, encoding: "utf8", env });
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

  it("hides problems in test code unless asked, and leaves that code alone with --fix", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "winproof-"));
    temps.push(dir);
    mkdirSync(path.join(dir, "test"));
    const file = path.join(dir, "test", "home.test.mjs");
    writeFileSync(file, "export const home = process.env.HOME;\n");
    const hidden = run(["."], dir);
    assert.equal(hidden.status, 0, hidden.stdout);
    assert.match(hidden.stdout, /1 more in tests/);
    run(["--fix"], dir);
    assert.match(readFileSync(file, "utf8"), /process\.env\.HOME/);
    assert.equal(run(["--tests"], dir).status, 1);
    assert.equal(run([path.join("test", "home.test.mjs")], dir).status, 1);
  });

  it("--users-only leaves out your own scripts and settings, also with --fix", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "winproof-"));
    temps.push(dir);
    const home = "export const home = process.env.HOME;\n";
    mkdirSync(path.join(dir, "scripts"));
    mkdirSync(path.join(dir, "examples"));
    writeFileSync(path.join(dir, "scripts", "release.mjs"), home);
    writeFileSync(path.join(dir, "package.json"), JSON.stringify({ scripts: { clean: "rm -rf dist" } }));
    writeFileSync(path.join(dir, "examples", "package.json"), JSON.stringify({ scripts: { postinstall: "rm -rf x" } }));
    assert.match(run([], dir).stdout, /Your own scripts and settings \(3\)/);

    const clean = run(["--users-only"], dir);
    assert.equal(clean.status, 0, clean.stdout + clean.stderr);
    assert.match(clean.stdout, /No Windows problems found/);
    assert.match(clean.stdout, /3 more in your own scripts and settings: show without --users-only/);

    writeFileSync(path.join(dir, "cli.mjs"), home);
    writeFileSync(
      path.join(dir, "package.json"),
      JSON.stringify({ scripts: { clean: "rm -rf dist", postinstall: "rm -rf y" } }),
    );
    const r = run(["--users-only", "--json"], dir);
    assert.equal(r.status, 1, r.stderr);
    assert.deepEqual(
      JSON.parse(r.stdout)
        .map((f) => f.file)
        .sort(),
      ["cli.mjs", "package.json"],
    );

    // The name of the folder around the project does not count.
    const elsewhere = path.join(dir, "tools", "app");
    mkdirSync(elsewhere, { recursive: true });
    writeFileSync(path.join(elsewhere, "cli.mjs"), home);
    assert.equal(run(["--users-only", path.join("..", "tools", "app")], path.join(dir, "scripts")).status, 1);
    rmSync(path.join(dir, "tools"), { recursive: true });

    assert.match(run(["--users-only", "--fix"], dir).stdout, /Fixed 1 file\./);
    assert.doesNotMatch(readFileSync(path.join(dir, "cli.mjs"), "utf8"), /process\.env\.HOME/);
    assert.equal(readFileSync(path.join(dir, "scripts", "release.mjs"), "utf8"), home);
  });

  it("reports each script in package.json with its own problem", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "winproof-"));
    temps.push(dir);
    const scripts = {
      build: "tsc",
      clean: "rm -rf dist",
      test: "NODE_ENV=test node --test",
      lint: "eslint 'src/**/*.ts'",
    };
    writeFileSync(path.join(dir, "package.json"), JSON.stringify({ name: "x", scripts }, null, 2));
    const findings = JSON.parse(run(["--json"], dir).stdout);
    assert.deepEqual(
      findings.map((f) => [f.rule, f.script, f.line, f.message.match(/'rm'|NODE_ENV|src/)?.[0]]),
      [
        ["no-posix-npm-script", "clean", 5, "'rm'"],
        ["no-posix-npm-script", "test", 6, "NODE_ENV"],
        ["no-posix-npm-script", "lint", 7, "src"],
      ],
    );
  });

  it("explains the same problem once, and shows install scripts to users first", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "winproof-"));
    temps.push(dir);
    const scripts = { clean: "rm -rf dist", reset: "rm -rf data", copy: "cp a b", postinstall: "touch ready" };
    writeFileSync(path.join(dir, "package.json"), JSON.stringify({ name: "x", scripts }, null, 2));
    const { stdout } = run([], dir);
    assert.equal(stdout.match(/Windows has no 'rm' command/g)?.length, 1, stdout);
    assert.match(stdout, /Windows has no 'cp' command/);
    assert.match(stdout, /Code that users run \(1\)[^]*postinstall[^]*Your own scripts and settings \(3\)[^]*reset/);
  });

  it("prints its version", () => {
    const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
    assert.equal(run(["--version"]).stdout.trim(), pkg.version);
  });

  it("checks files outside the current folder", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "winproof-"));
    temps.push(dir);
    writeFileSync(path.join(dir, "a.mjs"), "export const home = process.env.HOME;\n");
    for (const target of [dir, path.join(dir, "a.mjs")]) {
      const r = run([target]);
      assert.equal(r.status, 1, r.stdout + r.stderr);
      assert.match(r.stdout, /1 problem in 1 file/);
    }
  });

  it("finds the same with several workers, and skips folders that are not yours", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "winproof-"));
    temps.push(dir);
    const home = "export const home = process.env.HOME;\n";
    for (const name of ["a.mjs", "b.ts", "c.tsx", "d.cts", path.join("test", "e.ts")]) {
      mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
      writeFileSync(path.join(dir, name), home);
    }
    writeFileSync(path.join(dir, "clean.ts"), "export const x: number = 1;\n");
    writeFileSync(path.join(dir, "only-commonjs.js"), "with (process.env) {}\nreturn process.env.HOME;\n");
    for (const folder of ["node_modules", "dist", path.join("a", "vendor")]) {
      mkdirSync(path.join(dir, folder), { recursive: true });
      writeFileSync(path.join(dir, folder, "x.mjs"), home);
    }
    const results = [await scan([dir], { workers: 1 }), await scan([dir], { workers: 2 })];
    for (const { findings, hidden, scanned, unparsed } of results) {
      const files = findings.map((f) => path.basename(f.path)).sort();
      assert.deepEqual(files, ["a.mjs", "b.ts", "c.tsx", "d.cts", "only-commonjs.js"]);
      assert.deepEqual({ hidden, scanned, unparsed }, { hidden: 1, scanned: 7, unparsed: 0 });
    }
    assert.deepEqual(results[0], results[1]);
  });

  it("exits 2 for a missing path", () => {
    const r = run(["does-not-exist"]);
    assert.equal(r.status, 2);
    assert.match(r.stderr, /no such file or folder/);
  });

  it("--fix --since leaves old lines alone", () => {
    const dir = repository({ "a.js": 'export const a = "/dev/null";\n' });
    writeFileSync(path.join(dir, "a.js"), 'export const a = "/dev/null";\nexport const b = "/dev/null";\n');
    const r = run(["--fix", "--since", "HEAD"], dir);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const [first, ...rest] = readFileSync(path.join(dir, "a.js"), "utf8")
      .split("\n")
      .filter((l) => l.includes("export"));
    assert.match(first, /"\/dev\/null"/);
    assert.doesNotMatch(rest.join(), /\/dev\/null/);
  });

  it("--fix leaves files for one other system alone, like the report does", () => {
    const code = 'export const a = "/dev/null";\n';
    const names = ["open.linux.mjs", "src/darwin/open.js"];
    const dir = repository({ "a.js": "" });
    for (const name of names) {
      mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
      writeFileSync(path.join(dir, name), code);
    }
    for (const args of [[], ["--fix"], ["--fix", "--since", "HEAD"]]) {
      const r = run(args, dir);
      assert.equal(r.status, 0, r.stdout + r.stderr);
      for (const name of names) assert.equal(readFileSync(path.join(dir, name), "utf8"), code);
    }
  });

  it("shows security first, then what users run, then scripts, and explains each rule once", () => {
    const shell =
      'import { spawn } from "node:child_process";\nexport const f = (args) => spawn("npm", args, { shell: true });\n';
    const home = "export const h = process.env.HOME;\n";
    const dir = repository({ "scripts/a.js": home, "src/a.js": home + home.replace("h =", "i ="), "src/z.js": shell });
    const { stdout } = run([], dir);
    const order = [
      "Security (1)",
      "src/z.js",
      "Code that users run (2)",
      "src/a.js",
      "Your own scripts and settings (1)",
      "scripts/a.js",
    ];
    const places = order.map((text) => stdout.indexOf(text));
    assert.ok(!places.includes(-1), stdout);
    assert.deepEqual(
      places,
      places.toSorted((a, b) => a - b),
    );
    assert.equal(stdout.match(/by default/g)?.length, 1, stdout);
  });

  it("reports names that git cannot write on Windows, also in tests, and links", () => {
    const dir = repository({ "a.js": "" });
    const blob = git(dir, "hash-object", "-w", "a.js").trim();
    const add = (mode, name) =>
      git(dir, "-c", "core.protectNTFS=false", "update-index", "--add", "--cacheinfo", `${mode},${blob},${name}`);
    add("100644", "test/fixtures/aux.js");
    add("120000", "CLAUDE.md");
    const r = run([".", "--json"], dir);
    assert.deepEqual(
      JSON.parse(r.stdout).map((f) => `${f.rule} ${f.file}`),
      ["portable-file-names test/fixtures/aux.js", "no-tracked-symlink CLAUDE.md"],
    );
  });

  it("reports links in a repository without any JavaScript", () => {
    const dir = repository({ "AGENTS.md": "# Rules\n" });
    const blob = git(dir, "hash-object", "-w", "AGENTS.md").trim();
    git(dir, "update-index", "--add", "--cacheinfo", `120000,${blob},CLAUDE.md`);
    const r = run([], dir);
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stdout, /CLAUDE\.md\n\s+1:1\s+no-tracked-symlink/);
    assert.doesNotMatch(r.stdout, /no JavaScript/);
  });

  function git(cwd, ...args) {
    return execFileSync("git", ["-c", "user.name=a", "-c", "user.email=a@example.com", ...args], {
      cwd,
      encoding: "utf8",
    });
  }

  function repository(files) {
    const dir = mkdtempSync(path.join(tmpdir(), "winproof-"));
    temps.push(dir);
    git(dir, "init", "-q");
    for (const [name, text] of Object.entries(files)) {
      mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
      writeFileSync(path.join(dir, name), text);
    }
    git(dir, "add", ".");
    git(dir, "commit", "-q", "-m", "start");
    return dir;
  }
});
