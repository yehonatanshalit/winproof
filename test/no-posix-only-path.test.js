import rule from "../src/rules/no-posix-only-path.js";
import { esm } from "./helpers.js";

const fs = 'import fs from "node:fs";\nimport os from "node:os";\nimport path from "node:path";\n';

esm.run("no-posix-only-path", rule, {
  valid: [
    "import path from 'node:path';\nconst dir = path.join('/tmp', `app-${process.getuid?.() ?? 0}`);",
    // The class does not work on Windows, and says so.
    "import { mkdtemp } from 'node:fs/promises';\nclass Ssh { constructor() { if (process.platform !== 'linux' && process.platform !== 'darwin') throw new Error('POSIX only'); } async start() { this.dir = await mkdtemp('/tmp/ssh-'); } }",
    `${fs}fs.writeFileSync(path.join(os.tmpdir(), "x"), "");`,
    `${fs}const dir = process.platform === "win32" ? os.tmpdir() : "/tmp";\nfs.mkdtempSync(dir);`,
    `${fs}fs.readFileSync("/tmpl/x");`,
    "const example = '/tmp/example';",
    "server.listen(3000);",
    "server.listen(port, host);",
    `${fs}const pipe = process.platform === "win32" ? "\\\\\\\\.\\\\pipe\\\\x" : path.join(os.tmpdir(), "x.sock");\nserver.listen(pipe);`,
  ],
  invalid: [
    { code: `${fs}fs.writeFileSync("/tmp/state.json", "{}");`, errors: [{ messageId: "tmp" }] },
    { code: `${fs}const file = path.join("/tmp", name);`, errors: [{ messageId: "tmp" }] },
    {
      code: `${fs}const log = \`/tmp/\${name}.log\`;\nawait fs.promises.appendFile(log, "x");`,
      errors: [{ messageId: "tmp" }],
    },
    { code: "server.listen('/tmp/app.sock');", errors: [{ messageId: "socket" }] },
    {
      code: `${fs}const socketPath = path.join(os.tmpdir(), "app.sock");\nserver.listen(socketPath, ready);`,
      errors: [{ messageId: "socket" }],
    },
  ],
});
