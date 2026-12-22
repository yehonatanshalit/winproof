import rule from "../src/rules/no-process-env-home.js";
import { cjs, esm } from "./helpers.js";

const imp = 'import { homedir } from "node:os";\n';

esm.run("no-process-env-home", rule, {
  valid: [
    "const home = process.env.HOME?.trim() || fallback();",
    "spawn(file, { env: { HOME: process.env.HOME } });",
    "const home = os.homedir();",
    "const home = process.env.HOME || process.env.USERPROFILE;",
    "const home = process.env.HOME ?? os.homedir();",
    "process.env.HOME = tmp;",
    "delete process.env.HOME;",
    "if (process.env.HOME === '/root') warn();",
    "const home = process.platform === 'win32' ? process.env.USERPROFILE : process.env.HOME;",
    "const x = process.env.HOMEPATH;",
    "const home = process.env.HOME?.trim() || process.env.USERPROFILE?.trim() || os.homedir();",
    "const homes = [process.env.HOME, process.env.USERPROFILE].filter(Boolean);",
    "function home() { const env = process.env.HOME; if (env) return env; return os.homedir(); }",
  ],
  invalid: [
    {
      code: "const config = path.join(process.env.HOME, '.myrc');",
      filename: "file.mjs",
      output: `${imp}const config = path.join(homedir(), '.myrc');`,
      errors: [{ messageId: "home" }],
    },
    {
      code: "const home = process.env['HOME'];",
      filename: "file.mjs",
      output: `${imp}const home = homedir();`,
      errors: [{ messageId: "home" }],
    },
    {
      code: "import * as os from 'os';\nconst dir = `${process.env.HOME}/.cache`;",
      output: "import * as os from 'os';\nconst dir = `${os.homedir()}/.cache`;",
      errors: [{ messageId: "home" }],
    },
    {
      code: "const ok = process.env.HOME && check();",
      filename: "file.mjs",
      output: `${imp}const ok = homedir() && check();`,
      errors: [{ messageId: "home" }],
    },
  ],
});

cjs.run("no-process-env-home (CommonJS: report only)", rule, {
  valid: [],
  invalid: [
    {
      // A .js file with no import/export may be CommonJS parsed as a module: never add an import.
      code: "const h = process.env.HOME;",
      languageOptions: { sourceType: "module" },
      output: null,
      errors: [{ messageId: "home" }],
    },
    { code: "const h = process.env.HOME;", output: null, errors: [{ messageId: "home" }] },
  ],
});
