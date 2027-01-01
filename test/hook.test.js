import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const bin = fileURLToPath(new URL("../bin/winproof.js", import.meta.url));
const pluginHook = fileURLToPath(new URL("../claude-plugin/hooks/check.mjs", import.meta.url));
const temps = [];
after(() => temps.forEach((d) => rmSync(d, { recursive: true, force: true })));

function project(files) {
  const dir = mkdtempSync(path.join(tmpdir(), "winproof-"));
  temps.push(dir);
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
    writeFileSync(path.join(dir, name), content);
  }
  return dir;
}

function hook(cwd, tool_input, { script = [bin, "hook"], env = {} } = {}) {
  const input = typeof tool_input === "string" ? tool_input : JSON.stringify({ cwd, tool_name: "Edit", tool_input });
  return spawnSync(process.execPath, script, { input, encoding: "utf8", env: { ...process.env, ...env } });
}

const BROKEN = "export const home = process.env.HOME;\n";

describe("Claude Code plugin", () => {
  it("runs the version it is released with", () => {
    const { version } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
    const manifest = JSON.parse(
      readFileSync(new URL("../claude-plugin/.claude-plugin/plugin.json", import.meta.url), "utf8"),
    );
    assert.equal(manifest.version, version);
    assert.ok(readFileSync(pluginHook, "utf8").includes(`winproof@${version} hook`));
  });
});

describe("winproof hook", () => {
  it("exits 2 and tells the agent what to fix after a file is written", () => {
    const dir = project({ "a.mjs": BROKEN });
    const r = hook(dir, { file_path: path.join(dir, "a.mjs"), content: BROKEN });
    assert.equal(r.status, 2, r.stdout);
    assert.match(r.stderr, /line 1, no-process-env-home/);
  });

  it("only reports lines the edit added", () => {
    const dir = project({ "a.mjs": `${BROKEN}export const x = 2;\n` });
    const untouched = { file_path: "a.mjs", old_string: "export const x = 1;", new_string: "export const x = 2;" };
    assert.equal(hook(dir, untouched).status, 0);
    const context = {
      ...untouched,
      old_string: `${BROKEN}export const x = 1;`,
      new_string: `${BROKEN}export const x = 2;`,
    };
    assert.equal(hook(dir, context).status, 0);
    assert.equal(hook(dir, { file_path: "a.mjs", old_string: "", new_string: BROKEN.trim() }).status, 2);
  });

  it("stays quiet for clean files, other files, missing files and bad input", () => {
    const dir = project({ "ok.mjs": "export const x = 1;\n", "notes.md": "process.env.HOME\n" });
    for (const file_path of ["ok.mjs", "notes.md", "gone.mjs"]) {
      const r = hook(dir, { file_path, content: "" });
      assert.equal(r.status, 0, file_path + r.stderr);
      assert.equal(r.stderr, "");
    }
    assert.equal(hook(dir, "not json").status, 0);
  });
});

describe("Claude Code plugin hook", () => {
  const env = { WINPROOF_COMMAND: `"${process.execPath}" "${bin}" hook` };

  it("passes the problem on", () => {
    const dir = project({ "a.mjs": BROKEN });
    const r = hook(dir, { file_path: "a.mjs", content: BROKEN }, { script: [pluginHook], env });
    assert.equal(r.status, 2, r.stdout + r.stderr);
    assert.match(r.stderr, /^winproof: .*\n- line 1, no-process-env-home/);
  });

  it("does not start winproof for a file that cannot have a problem", () => {
    const dir = project({ "ok.mjs": "export const x = 1;\n" });
    const marker = { WINPROOF_COMMAND: "exit 2" };
    assert.equal(hook(dir, { file_path: "ok.mjs", content: "" }, { script: [pluginHook], env: marker }).status, 0);
  });
});

describe("--since", () => {
  const git = (cwd, ...args) =>
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", ...args], { cwd, stdio: "pipe" });
  const run = (cwd, ...args) => spawnSync(process.execPath, [bin, "--json", ...args], { cwd, encoding: "utf8" });

  it("only reports changed lines and new files", () => {
    const dir = project({ "src/old.mjs": BROKEN, "src/both.mjs": `${BROKEN}\n\n` });
    git(dir, "init", "-b", "main");
    git(dir, "add", ".");
    git(dir, "commit", "-m", "x");
    git(dir, "switch", "-c", "feature");
    assert.deepEqual(JSON.parse(run(dir, "--since", "main").stdout), []);

    writeFileSync(path.join(dir, "src/both.mjs"), `${BROKEN}\n\nexport const again = process.env.HOME;\n`);
    git(dir, "commit", "-am", "y");
    writeFileSync(path.join(dir, "src/new.mjs"), BROKEN);
    const found = JSON.parse(run(dir, "--since", "main").stdout).map((f) => `${f.file}:${f.line}`);
    assert.deepEqual(found.sort(), ["src/both.mjs:4", "src/new.mjs:1"]);
    assert.equal(JSON.parse(run(dir).stdout).length, 4);
  });

  it("works when the folder is reached through another name", (t) => {
    const dir = project({ "real/a.mjs": "export const x = 1;\n" });
    const real = path.join(dir, "real");
    git(real, "init", "-b", "main");
    git(real, "add", ".");
    git(real, "commit", "-m", "x");
    writeFileSync(path.join(real, "a.mjs"), BROKEN);
    const link = path.join(dir, "link");
    try {
      symlinkSync(real, link, "junction"); // no special rights needed on Windows
    } catch (error) {
      return t.skip(error.code);
    }
    assert.equal(JSON.parse(run(link, "--since", "main").stdout).length, 1);
  });

  it("explains a ref that does not exist", () => {
    const dir = project({ "a.mjs": BROKEN });
    git(dir, "init", "-b", "main");
    const r = run(dir, "--since", "nope");
    assert.equal(r.status, 2);
    assert.match(r.stderr, /cannot compare with 'nope'/);
  });
});
