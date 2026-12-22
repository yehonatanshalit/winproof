import rule from "../src/rules/no-colon-in-filename.js";
import { esm } from "./helpers.js";

const path = 'import path from "node:path";\n';
const errors = [{ messageId: "colon" }];

esm.run("no-colon-in-filename", rule, {
  valid: [
    "link.download = `export-${new Date().toISOString()}.json`;",
    "console.log(`${new Date().toISOString()} started`);",
    "const row = { at: new Date().toISOString() };",
    `${path}path.join(dir, new Date().toISOString().replace(/[:.]/g, "-") + ".log");`,
    `${path}path.join(dir, new Date().toISOString().replaceAll(":", "-"));`,
    `${path}path.join(dir, new Date().toISOString().slice(0, 10));`,
    `${path}path.join(dir, new Date().toISOString().split("T")[0] + ".log");`,
    `${path}const day = new Date().toISOString().substring(0, 10);\nconst file = path.join(dir, \`\${day}.json\`);`,
    // unknown processing is trusted
    `${path}path.join(dir, slug(new Date().toISOString()));`,
    "log(`Saved at ${new Date().toISOString()}. Done.`);",
    'import fs from "node:fs";\nfs.writeFileSync("run.log", new Date().toISOString());',
  ],
  invalid: [
    { code: `${path}path.join(dir, \`run-\${new Date().toISOString()}.log\`);`, errors },
    { code: `${path}const stamp = new Date().toISOString();\nconst file = path.join(dir, stamp + ".log");`, errors },
    { code: 'import { mkdirSync } from "node:fs";\nmkdirSync("backup-" + new Date().toISOString());', errors },
    { code: 'import { writeFile } from "node:fs/promises";\nawait writeFile(new Date().toISOString(), data);', errors },
    // only the dots, or only the T, are replaced: the colons are still there
    { code: `${path}path.join(dir, new Date().toISOString().replace(/\\./g, "-"));`, errors },
    { code: `${path}path.join(dir, new Date().toISOString().replace("T", "_").slice(0, 19));`, errors },
    // replace() with a string only replaces the first colon
    { code: `${path}path.join(dir, new Date().toISOString().replace(":", "-"));`, errors },
    { code: "const file = `backup-${date.toISOString()}.json`;", errors },
  ],
});
