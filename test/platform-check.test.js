import rule from "../src/rules/no-spawn-shim-without-shell.js";
import { esm } from "./helpers.js";

/** Which code Windows runs. All rules that look at the platform share this. */
const imports = 'import { spawn } from "node:child_process";\nimport os from "node:os";\n';
const call = 'spawn("npm", ["ci"])';

esm.run("no-spawn-shim-without-shell (code that Windows does not run)", rule, {
  valid: [
    `if (process.platform !== "win32") ${call};`,
    `if (process.platform === "win32") { other(); } else { ${call}; }`,
    `if (process.platform === "darwin") ${call};`,
    `if (os.platform() === "linux") ${call};`,
    `const { platform } = process; if (platform === "darwin") ${call};`,
    `const isWindows = process.platform === "win32"; if (!isWindows) ${call};`,
    `import { isWindows } from "./os.js"; isWindows ? other() : ${call};`,
    `import { isWindows } from "./os.js"; isWindows() || ${call};`,
    `import * as env from "./env.js"; if (env.isMac) ${call};`,
    `process.platform === "win32" || ${call};`,
    `process.platform !== "win32" && ${call};`,
    `if (process.platform === "darwin" || process.platform === "linux") ${call};`,
    `if (process.platform !== "win32" && force) ${call};`,
    `function run() { if (process.platform === "win32") return other(); ${call}; }`,
    `function run() { if (process.platform === "win32") { other(); process.exit(1); } ${call}; }`,
    `switch (process.platform) { case "win32": other(); break; case "darwin": ${call}; break; }`,
    `switch (process.platform) { case "win32": other(); break; default: ${call}; }`,
    `const install = { win32: other, darwin: () => ${call} };`,
    // not clear: no report
    `if (process.platform === "win32" && force) { other(); } else { ${call}; }`,
    `if (supported.includes(process.platform)) ${call};`,
    `if (process.platform.startsWith("win")) ${call};`,
    `switch (process.platform) { case system: ${call}; }`,
    `if (platform === "browser") ${call};`,
  ].map((code) => `${imports}export const x = 1; ${code}`),
  invalid: [
    `if (process.platform === "win32") ${call};`,
    `if (process.platform !== "win32") { other(); } else { ${call}; }`,
    `if (process.platform === "darwin") { other(); } else { ${call}; }`,
    `const isWindows = process.platform === "win32"; if (isWindows) ${call};`,
    `import { isWindows } from "./os.js"; if (isWindows) ${call};`,
    `process.platform === "win32" && ${call};`,
    `process.platform === "win32" ? ${call} : other();`,
    `function run() { if (process.platform === "darwin") return; ${call}; }`,
    `function run() { if (process.platform !== "win32") return other(); ${call}; }`,
    `switch (process.platform) { case "win32": ${call}; break; case "darwin": other(); }`,
    `switch (process.platform) { case "win32": case "linux": ${call}; break; }`,
    `switch (process.platform) { case "darwin": other(); break; default: ${call}; }`,
    `const install = { win32: () => ${call}, darwin: other };`,
  ].map((code) => ({ code: `${imports}export const x = 1; ${code}`, errors: [{ messageId: "shim" }] })),
});
