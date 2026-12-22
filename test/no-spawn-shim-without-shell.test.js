import rule from "../src/rules/no-spawn-shim-without-shell.js";
import { cjs, esm, ts } from "./helpers.js";

const named = "import { spawn, spawnSync, execFile, execFileSync } from 'node:child_process';\n";

esm.run("no-spawn-shim-without-shell", rule, {
  valid: [
    // The second try has a shell.
    "import cp from 'node:child_process';\nfunction v(name) { try { return cp.execFileSync(name, ['--version']); } catch { try { return cp.execSync(name + ' --version'); } catch { return 'N/A'; } } }\nv('npm');",
    `${named}spawn('npm', ['i'], { shell: true });`,
    `${named}spawn('npm', ['i'], { shell: process.platform === 'win32' });`,
    `${named}spawn('node', ['x.js']);`,
    `${named}spawn('git', ['status'], { stdio: 'inherit' });`,
    `${named}spawn(cmd, ['i']);`,
    `${named}spawn('npm', ['i'], opts);`,
    `${named}spawn('npm', ['i'], { ...base });`,
    `${named}spawn('npm', options);`,
    // Not child_process: cross-spawn handles shims.
    "import spawn from 'cross-spawn';\nspawn('npm', ['i']);",
    "import { execa } from 'execa';\nexeca('npm', ['i']);",
    // exec runs a shell already.
    "import { exec } from 'node:child_process';\nexec('npm i');",
  ],
  invalid: [
    {
      code: `${named}spawn('npm', ['install']);`,
      errors: [{ messageId: "shim", data: { command: "npm", fn: "spawn" } }],
    },
    { code: `${named}spawnSync('npx', ['tsc'], { stdio: 'inherit' });`, errors: [{ messageId: "shim" }] },
    { code: `${named}execFileSync('pnpm', ['build']);`, errors: [{ messageId: "shim" }] },
    { code: `${named}execFile('yarn', ['-v'], (err, out) => {});`, errors: [{ messageId: "shim" }] },
    { code: `${named}spawn('npm', args, { shell: false });`, errors: [{ messageId: "shim" }] },
    { code: `${named}spawn('npm', args);`, errors: [{ messageId: "shim" }] },
    {
      code: `${named}spawn('npm.cmd', ['i']);`,
      errors: [{ messageId: "batch", data: { command: "npm.cmd", fn: "spawn" } }],
    },
    { code: `${named}spawn('C:\\\\tools\\\\build.bat');`, errors: [{ messageId: "batch" }] },
    {
      code: `${named}spawn(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['i']);`,
      errors: [{ messageId: "batch" }],
    },
    { code: "import * as cp from 'child_process';\ncp.spawn('npm', ['i']);", errors: [{ messageId: "shim" }] },
    { code: "import cp from 'node:child_process';\ncp.execFileSync('npx', ['x']);", errors: [{ messageId: "shim" }] },
    {
      code: `${named}spawn('turbo', ['run', 'build']);`,
      options: [{ commands: ["turbo"] }],
      errors: [{ messageId: "shim" }],
    },
  ],
});

cjs.run("no-spawn-shim-without-shell (CommonJS)", rule, {
  valid: ["const { spawn } = require('cross-spawn');\nspawn('npm', ['i']);"],
  invalid: [
    { code: "const { spawn } = require('child_process');\nspawn('npm', ['i']);", errors: [{ messageId: "shim" }] },
    { code: "const cp = require('node:child_process');\ncp.spawnSync('npx', ['x']);", errors: [{ messageId: "shim" }] },
    { code: "const spawn = require('child_process').spawn;\nspawn('npm', ['i']);", errors: [{ messageId: "shim" }] },
    {
      code: "const { execFileSync: run } = require('child_process');\nrun('yarn', ['build']);",
      errors: [{ messageId: "shim", data: { command: "yarn", fn: "execFileSync" } }],
    },
  ],
});

ts.run("no-spawn-shim-without-shell (TypeScript import = require)", rule, {
  valid: ["import foo = require('my-pkg/hello');\nfoo('npm');"],
  invalid: [],
});

const cp = 'import { spawn, spawnSync, execFileSync } from "node:child_process";\n';

esm.run("no-spawn-shim-without-shell (wrappers and node_modules/.bin)", rule, {
  valid: [
    `${cp}function run(cmd, args) { spawnSync(cmd, args, { shell: process.platform === "win32" }); }\nrun("npm", []);`,
    `${cp}function run(cmd, args) { spawnSync(cmd, args); }\nrun("git", []);`,
    `${cp}function run(cmd, args, options) { spawnSync(cmd, args, options); }\nrun("npm", [], { shell: true });`,
    `${cp}function run(cmd, args, options = {}) { spawnSync(cmd, args, { stdio: "inherit", ...options }); }\nrun("npm", [], { shell: true });`,
    `${cp}function run(cmd, args, options) { spawnSync(cmd, args, { ...options, ...defaults }); }\nrun("npm", []);`,
    `${cp}const isWindows = process.platform === "win32";\nfunction run(cmd, args) { if (isWindows) return start(cmd, args); spawnSync(cmd, args); }\nrun("npm", []);`,
    // a method with the same name is another function
    `${cp}function run(cmd, args) { spawnSync(cmd, args); }\nrunner.run("npm", []);`,
  ],
  invalid: [
    {
      code: `${cp}function run(cmd, args) { return spawnSync(cmd, args, { shell: false }); }\nrun("git", ["init"]);\nrun("npm", ["install"]);`,
      errors: [{ messageId: "shim", line: 4 }],
    },
    {
      code: `${cp}const run = (cmd, args, options = {}) => execFileSync(cmd, args, { encoding: "utf8", ...options });\nrun("npx", ["tsc"]);\nrun("npm", ["publish"], { stdio: "inherit" });`,
      errors: [
        { messageId: "shim", line: 3 },
        { messageId: "shim", line: 4 },
      ],
    },
    {
      code: `${cp}import path from "node:path";\nconst vite = path.join(root, "node_modules", ".bin", "vite");\nspawn(vite, ["build"]);`,
      errors: [{ messageId: "bin" }],
    },
    {
      code: `${cp}import path from "node:path";\nspawn(path.join("node_modules", ".bin", isWindows ? "vite.cmd" : "vite"), []);`,
      errors: [{ messageId: "batch" }],
    },
    {
      code: `${cp}spawn(\`npm\${isWindows ? ".cmd" : ""}\`, ["run", "dev"]);`,
      errors: [{ messageId: "batch" }],
    },
  ],
});

const inFunction = (name) =>
  `import { spawn } from "child_process";\nexport function ${name}() {\n  spawn("npm", ["ci"]);\n}`;

esm.run("no-spawn-shim-without-shell (names of functions)", rule, {
  valid: ["openOnMac", "mac_open", "macInstall", "installMacOS", "runLinux", "unixOnly"].map(inFunction),
  // "mac" inside another word is not the system
  invalid: ["machineInfo", "createHmac", "stateMachine", "runMacro"].map((name) => ({
    code: inFunction(name),
    errors: 1,
  })),
});
