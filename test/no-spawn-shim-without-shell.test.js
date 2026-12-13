import rule from "../src/rules/no-spawn-shim-without-shell.js";
import { cjs, esm, ts } from "./helpers.js";

const named = "import { spawn, spawnSync, execFile, execFileSync } from 'node:child_process';\n";

esm.run("no-spawn-shim-without-shell", rule, {
  valid: [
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
