import rule from "../src/rules/no-unescaped-shell-args.js";
import { cjs, esm, ts } from "./helpers.js";

const cp = 'import { spawn, execFile, execFileSync } from "node:child_process";\n';

esm.run("no-unescaped-shell-args", rule, {
  valid: [
    cp + 'export const f = (args) => spawn("npm", args);',
    cp + 'export const f = (args) => spawn("npm", args, { shell: false });',
    cp + 'spawn("npm", ["install"], { shell: true });',
    cp + 'const args = ["install", "--silent"]; spawn("npm", args, { shell: process.platform === "win32" });',
    // A whole command line is meant for the shell.
    cp + "export const f = (command) => spawn(command, { shell: true });",
    cp + 'export const f = (command) => spawn("cmd", ["/c", command]);',
    // Quoted by hand.
    cp + 'export const f = (args) => spawn("npm", args.map(quoteForCmd), { shell: true });',
    cp + 'export const f = (args) => spawn("npm", args.map((a) => `"${a}"`), { shell: true });',
    cp + 'export function f(args) { const safe = escapeArgs(args); spawn("npm", safe, { shell: true }); }',
    cp +
      'export const f = (line) => spawn("cmd.exe", ["/d", "/s", "/c", line, "x"], { windowsVerbatimArguments: true });',
    // Only called with fixed text.
    cp + 'function run(args) { spawn("npm", args, { shell: true }); }\nrun(["install"]); run(["test"]);',
    // The side for other systems.
    cp +
      'const options = {}; if (process.platform === "win32") options.shell = true;\nexport function f(a) { if (process.platform === "win32") return; else spawn("sudo", ["npm", a], options); }',
    'import { spawn } from "./my-spawn.js"; export const f = (args) => spawn("npm", args, { shell: true });',
  ],
  invalid: [
    {
      code: cp + 'export const f = (args) => spawn("npm", args, { shell: process.platform === "win32" });',
      errors: [{ messageId: "windows", line: 2 }],
    },
    {
      code:
        cp +
        'const isWindows = process.platform === "win32";\nexport const f = (name) => spawn("npm", ["install", name], { shell: isWindows });',
      errors: [{ messageId: "windows" }],
    },
    {
      code:
        cp +
        'export function f(name) { const o = {}; if (process.platform === "win32") o.shell = true; spawn("npm", [name], o); }',
      errors: [{ messageId: "windows" }],
    },
    {
      code: cp + 'export const f = (file) => execFileSync("git", ["add", file], { shell: true });',
      errors: [{ messageId: "shell" }],
    },
    {
      code:
        cp + "export const f = (editor, args) => spawn('cmd.exe', ['/C', editor].concat(args), { stdio: 'inherit' });",
      errors: [{ messageId: "cmd" }],
    },
    {
      code:
        cp +
        'export const f = (args) => spawn(process.env.ComSpec || "cmd.exe", ["/d", "/s", "/c", ["npx", ...args].join(" ")]);',
      errors: [{ messageId: "cmd" }],
    },
    {
      code:
        'import { promisify } from "node:util";\n' +
        cp +
        'const run = promisify(execFile);\nexport const f = (file) => run("git", ["add", file], { shell: true });',
      errors: [{ messageId: "shell" }],
    },
    {
      code: 'import spawn from "cross-spawn";\nexport const f = (args) => spawn.sync("npm", args, { shell: true });',
      errors: [{ messageId: "shell" }],
    },
    {
      // The function is also exported, so there may be other calls.
      code: cp + 'export function run(args) { spawn("npm", args, { shell: true }); }\nrun(["install"]);',
      errors: [{ messageId: "shell" }],
    },
  ],
});

cjs.run("no-unescaped-shell-args (what TypeScript compiles to)", rule, {
  valid: [],
  invalid: [
    {
      code: 'const child_process_1 = require("child_process");\nexports.f = (args) => (0, child_process_1.execFileSync)("cmd.exe", ["/c", "npm", ...args]);',
      errors: [{ messageId: "cmd" }],
    },
  ],
});

ts.run("no-unescaped-shell-args (TypeScript)", rule, {
  valid: [],
  invalid: [
    {
      code: cp + 'export function f(args: string[]) { return spawn("npm", args, { shell: true }); }',
      errors: [{ messageId: "shell" }],
    },
  ],
});
