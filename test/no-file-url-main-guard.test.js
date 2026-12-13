import rule from "../src/rules/no-file-url-main-guard.js";
import { esm, ts } from "./helpers.js";

const fixed = (cond) => `import { pathToFileURL } from "node:url";\n${cond}`;

esm.run("no-file-url-main-guard", rule, {
  valid: [
    "if (import.meta.url === pathToFileURL(process.argv[1]).href) main();",
    "if (import.meta.main) main();",
    "if (fileURLToPath(import.meta.url) === process.argv[1]) main();",
    "const u = `file://${somePath}`; if (import.meta.url === u) main();",
    "if (import.meta.url === `https://${process.argv[1]}`) main();",
    "if (import.meta.url.endsWith('/cli.js')) main();",
    "if (url === `file://${process.argv[1]}`) main();",
  ],
  invalid: [
    {
      code: "if (import.meta.url === `file://${process.argv[1]}`) main();",
      output: fixed('if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main();'),
      errors: [{ messageId: "handBuilt" }],
    },
    {
      code: "if (`file://${process.argv[1]}` === import.meta.url) main();",
      output: fixed('if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main();'),
      errors: [{ messageId: "handBuilt" }],
    },
    {
      code: "if (import.meta.url == 'file://' + process.argv[1]) main();",
      output: fixed('if (import.meta.url == pathToFileURL(process.argv[1] ?? "").href) main();'),
      errors: [{ messageId: "handBuilt" }],
    },
    {
      code: "if (import.meta.url !== `file:///${process.argv[1]}`) process.exit(0);",
      output: fixed('if (import.meta.url !== pathToFileURL(process.argv[1] ?? "").href) process.exit(0);'),
      errors: [{ messageId: "handBuilt" }],
    },
    {
      // Already imports node:url: add to that import.
      code: "import { fileURLToPath } from 'node:url';\nif (import.meta.url === `file://${process.argv[1]}`) main();",
      output:
        "import { fileURLToPath, pathToFileURL } from 'node:url';\nif (import.meta.url === pathToFileURL(process.argv[1] ?? \"\").href) main();",
      errors: [{ messageId: "handBuilt" }],
    },
    {
      // Namespace import: reuse it.
      code: "import * as url from 'url';\nif (import.meta.url === `file://${process.argv[1]}`) main();",
      output:
        "import * as url from 'url';\nif (import.meta.url === url.pathToFileURL(process.argv[1] ?? \"\").href) main();",
      errors: [{ messageId: "handBuilt" }],
    },
    {
      // New import goes after the existing ones.
      code: "import fs from 'node:fs';\nif (import.meta.url === `file://${process.argv[1]}`) main();",
      output:
        "import fs from 'node:fs';\nimport { pathToFileURL } from 'node:url';\nif (import.meta.url === pathToFileURL(process.argv[1] ?? \"\").href) main();",
      errors: [{ messageId: "handBuilt" }],
    },
    {
      // Reported but not fixed: the argument is transformed.
      code: "if (import.meta.url === `file://${process.argv[1].replace(/\\\\/g, '/')}`) main();",
      output: null,
      errors: [{ messageId: "handBuilt" }],
    },
    {
      // Reported but not fixed: the name is taken by something else.
      code: "const pathToFileURL = 1;\nif (import.meta.url === `file://${process.argv[1]}`) main();",
      output: null,
      errors: [{ messageId: "handBuilt" }],
    },
    {
      code: "if (import.meta.url.endsWith(process.argv[1])) main();",
      output: fixed('if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main();'),
      errors: [{ messageId: "substring" }],
    },
    {
      code: "const isMain = import.meta.url.includes(process.argv[1]);",
      output: fixed('const isMain = import.meta.url === pathToFileURL(process.argv[1] ?? "").href;'),
      errors: [{ messageId: "substring" }],
    },
    {
      // Negation needs parentheses around the new comparison.
      code: "if (!import.meta.url.endsWith(process.argv[1])) process.exit(0);",
      output: fixed('if (!(import.meta.url === pathToFileURL(process.argv[1] ?? "").href)) process.exit(0);'),
      errors: [{ messageId: "substring" }],
    },
  ],
});

ts.run("no-file-url-main-guard (TypeScript)", rule, {
  valid: ["if (import.meta.main) main();"],
  invalid: [
    {
      code: "import type { Foo } from 'node:url';\nconst x: Foo = 1 as any;\nif (import.meta.url === `file://${process.argv[1]}`) main();",
      output:
        "import type { Foo } from 'node:url';\nimport { pathToFileURL } from 'node:url';\nconst x: Foo = 1 as any;\nif (import.meta.url === pathToFileURL(process.argv[1] ?? \"\").href) main();",
      errors: [{ messageId: "handBuilt" }],
    },
  ],
});
