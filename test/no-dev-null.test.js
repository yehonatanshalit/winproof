import rule from "../src/rules/no-dev-null.js";
import { cjs, esm } from "./helpers.js";

const imp = 'import { devNull } from "node:os";\n';

esm.run("no-dev-null", rule, {
  valid: [
    "const from = isNew ? '/dev/null' : name(file);\nout += `--- ${from}\\n+++ ${to}`;",
    // The header of a patch.
    "const from = isNew ? '/dev/null' : `a/${file}`;",
    // This branch, or the code after the return, does not run on Windows.
    "import { execSync } from 'node:child_process';\nimport os from 'node:os';\nfunction f() { if (os.platform() === 'win32' || os.platform() === 'darwin') return; execSync(`ps aux 2>/dev/null`); }",
    "import { execSync } from 'node:child_process';\nif (process.platform === 'linux') execSync('xclip -o > /dev/null 2>&1');",
    "execFileSync('git', ['diff', '--no-index', '/dev/null', file]);",
    "import { devNull } from 'node:os'; fs.writeFileSync(devNull, 'x');",
    "if (file === '/dev/null') skip();",
    "const out = process.platform === 'win32' ? 'NUL' : '/dev/null';",
    "if (process.platform !== 'win32') { fs.openSync('/dev/null', 'w'); }",
    "const map = { '/dev/null': 1 };",
    "import { exec } from 'node:child_process';\nexec('git status', { stdio: 'ignore' });",
    // Git reads GIT_* variables itself, and Git for Windows understands /dev/null.
    "execFile('git', args, { env: { ...process.env, GIT_GRAFT_FILE: '/dev/null' } });",
    "spawnSync('git', ['log'], { env: { 'GIT_CONFIG_GLOBAL': '/dev/null' } });",
    "process.env.GIT_CONFIG_SYSTEM = '/dev/null';",
    // Not a shell runner we know.
    "run('git status > /dev/null');",
  ],
  invalid: [
    {
      code: "fs.openSync('/dev/null', 'w');",
      filename: "file.mjs",
      output: `${imp}fs.openSync(devNull, 'w');`,
      errors: [{ messageId: "path" }],
    },
    {
      code: "import os from 'node:os';\nconst sink = '/dev/null';",
      output: "import os from 'node:os';\nconst sink = os.devNull;",
      errors: [{ messageId: "path" }],
    },
    {
      // Only GIT_* variables are git's to read.
      code: "const env = { NULL_FILE: '/dev/null' };",
      output: `${imp}const env = { NULL_FILE: devNull };`,
      filename: "file.mjs",
      errors: [{ messageId: "path" }],
    },
    {
      code: "import { execSync } from 'node:child_process';\nexecSync('git fetch 2>/dev/null');",
      errors: [{ messageId: "redirect" }],
    },
    {
      code: "import { exec } from 'child_process';\nexec(`which ${bin} > /dev/null`);",
      errors: [{ messageId: "redirect" }],
    },
  ],
});

cjs.run("no-dev-null (CommonJS: report only)", rule, {
  valid: [],
  invalid: [{ code: "fs.openSync('/dev/null', 'w');", output: null, errors: [{ messageId: "path" }] }],
});
