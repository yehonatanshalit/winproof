import rule from "../src/rules/no-posix-shell-command.js";
import { cjs, esm } from "./helpers.js";

const cp = 'import { exec, execSync, spawn, spawnSync } from "node:child_process";\n';

esm.run("no-posix-shell-command", rule, {
  valid: [
    "import { spawn } from 'node:child_process';\nimport { isMacintosh } from './platform.js';\nif (isMacintosh) spawn('open', [url]);",
    // Only macOS or only Linux has these, so the code is about that system.
    "import { spawnSync } from 'node:child_process';\nspawnSync('/usr/bin/codesign', ['--verify', file]);",
    "import { execSync } from 'node:child_process';\nexecSync('cat /proc/meminfo');",
    `${cp}execSync("git status --porcelain");`,
    `${cp}execSync("npm run build && npm test");`,
    `${cp}execSync('git commit -m "a message"');`,
    `${cp}spawn("git", ["rm", "-rf", "x"]);`,
    `${cp}execSync(command);`,
    `${cp}execSync(\`\${bin} --version\`);`,
    `${cp}if (process.platform === "darwin") execSync("open .");`,
    `${cp}const cmd = process.platform === "win32" ? "where" : "which";\nexecSync(\`\${cmd} git\`);`,
    `${cp}execSync("rm -rf dist", { shell: "/bin/bash" });`,
    `${cp}function reveal() {\n  if (process.platform === "win32") return start();\n  spawn("open", ["."]);\n}`,
    `${cp}const opener = { win32: () => spawn("cmd"), darwin: () => spawn("open", [url]) };`,
    `${cp}const windows = process.platform === "win32";\nif (windows) byPort();\nelse execSync("lsof -ti:3000");`,
    `${cp}const posix = () => execSync("ps aux");\nif (process.platform !== "win32") posix();`,
    // "kill" here is a word in a quoted argument
    `${cp}execSync('git commit -m "do not; kill it"');`,
    "exec('rm -rf x');", // not child_process
    "/(a)/.exec('which one');",
  ],
  invalid: [
    { code: `${cp}execSync("rm -rf dist");`, errors: [{ messageId: "command" }] },
    { code: `${cp}execSync("npm run build && cp -r assets dist");`, errors: [{ messageId: "command" }] },
    { code: `${cp}const out = execSync(\`which \${name}\`).toString();`, errors: [{ messageId: "command" }] },
    { code: `${cp}exec("git branch | grep main", done);`, errors: [{ messageId: "command" }] },
    { code: `${cp}spawn("open", [url]);`, errors: [{ messageId: "command" }] },
    { code: `${cp}spawnSync("which", ["git"]);`, errors: [{ messageId: "command" }] },
    { code: `${cp}execSync("NODE_ENV=production node build.js");`, errors: [{ messageId: "assignment" }] },
    { code: `${cp}execSync("mkdir -p " + dir);`, errors: [{ messageId: "mkdir" }] },
    { code: `${cp}execSync("./scripts/setup.sh");`, errors: [{ messageId: "script" }] },
    { code: `${cp}execSync(\`git commit -m '\${message}'\`);`, errors: [{ messageId: "quotes" }] },
    { code: `${cp}const cmd = "rm -rf " + dir;\nexecSync(cmd);`, errors: [{ messageId: "command" }] },
  ],
});

cjs.run("no-posix-shell-command (CommonJS)", rule, {
  valid: ["const { execSync } = require('child_process');\nexecSync('git status');"],
  invalid: [
    {
      code: "const { execSync } = require('child_process');\nexecSync('touch x');",
      errors: [{ messageId: "command" }],
    },
  ],
});
