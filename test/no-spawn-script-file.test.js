import rule from "../src/rules/no-spawn-script-file.js";
import { cjs, esm, ts } from "./helpers.js";

const imports =
  'import { spawn, spawnSync, execFile, execFileSync, fork, exec } from "node:child_process";\nimport path from "node:path";\n';
const js = (code, fn = "spawn") => ({ code: imports + code, errors: [{ messageId: "node", data: { fn } }] });
const script = (code, file) => ({
  code: imports + code,
  errors: [{ messageId: "script", data: { fn: "spawn", file } }],
});

esm.run("no-spawn-script-file", rule, {
  valid: [
    'spawn(process.execPath, ["cli.js"]);',
    'spawn("node", ["./cli.js", "build"]);',
    'fork("./worker.js");',
    'exec("node build.js");',
    'spawn("node build.js", { shell: true });',
    "spawn(`${process.execPath} ${dir}/build.js`, { shell: true });",
    'spawn("tool.exe");',
    'spawn("./bin/tool");',
    "spawn(file, args);",
    'spawn(path.dirname("a/cli.js"));',
    // that shell reads the "#!" line
    'spawn("./build.sh", { shell: "bash" });',
    "spawn('./build.sh', { shell: useShell });",
    'if (process.platform !== "win32") spawn("./cli.js");',
    'const file = process.platform === "win32" ? "tool.exe" : "./tool.sh"; spawn(file);',
    // another spawn
    'import { spawn as other } from "./x.js"; other("./cli.js");',
  ].map((code) => imports + code),
  invalid: [
    js('spawn("./bin/run.js", args);'),
    js('spawnSync("./bin/run.js", args);', "spawnSync"),
    js('execFile("./bin/run.js", args, () => {});', "execFile"),
    js('execFileSync("./bin/run.js", { cwd });', "execFileSync"),
    js('spawn(path.join(import.meta.dirname, "cli.mjs"), args);'),
    js('const cli = path.resolve("bin", "cli.cjs");\nspawn(cli);'),
    js('spawn(require.resolve("pkg/bin/run.cjs"), args);'),
    js("spawn(`${dir}/cli.js`, args);"),
    js('spawn(dir + "/cli.js", args);'),
    js('import { fileURLToPath } from "node:url"; spawn(fileURLToPath(new URL("./cli.js", import.meta.url)));'),
    // cmd.exe opens the program for .js files, which is not Node
    js('spawn("./cli.js", { shell: true });'),
    js('if (process.platform === "win32") spawn("./cli.js");'),
    script('spawn("./scripts/build.sh");', "build.sh"),
    script('spawn(path.join(dir, "gen.py"), []);', "gen.py"),
    {
      code: `${imports}function run(file, args) {\n  return spawnSync(file, args, { stdio: "inherit" });\n}\nrun("node", ["x.js"]);\nrun("./cli.js", []);`,
      errors: [{ messageId: "node", line: 7 }],
    },
  ],
});

cjs.run("no-spawn-script-file (CommonJS)", rule, {
  valid: ['const cp = require("child_process"); cp.fork(require.resolve("./cli.js"));'],
  invalid: [
    {
      code: 'const cp = require("child_process"); const path = require("path"); cp.spawn(path.join(__dirname, "cli.js"));',
      errors: [{ messageId: "node" }],
    },
  ],
});

ts.run("no-spawn-script-file (TypeScript)", rule, {
  valid: [],
  invalid: [{ code: `${imports}spawn("./cli.js" as string, args as string[]);`, errors: [{ messageId: "node" }] }],
});
