import rule from "../src/rules/no-file-url-main-guard.js";
import { esm, ts } from "./helpers.js";

const helper = (name = "isMainModule", pathToFileURL = "pathToFileURL", realpathSync = "realpathSync") =>
  [
    "// True when Node was started with this file, also on Windows and through symlinks.",
    `function ${name}() {`,
    "  try {",
    `    return import.meta.url === ${pathToFileURL}(${realpathSync}(process.argv[1])).href;`,
    "  } catch {",
    "    return false;",
    "  }",
    "}",
  ].join("\n");

const imports = 'import { realpathSync } from "node:fs";\nimport { pathToFileURL } from "node:url";';
/** Fixed output for code that had no imports. */
const fresh = (code, name) => `${imports}\n\n${helper(name)}\n\n${code}`;

esm.run("no-file-url-main-guard", rule, {
  valid: [
    "if (import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) main();",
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
      output: fresh("if (isMainModule()) main();"),
      errors: [{ messageId: "handBuilt" }],
    },
    {
      code: "if (`file://${process.argv[1]}` === import.meta.url) main();",
      output: fresh("if (isMainModule()) main();"),
      errors: [{ messageId: "handBuilt" }],
    },
    {
      code: "if (import.meta.url == 'file://' + process.argv[1]) main();",
      output: fresh("if (isMainModule()) main();"),
      errors: [{ messageId: "handBuilt" }],
    },
    {
      code: "if (import.meta.url !== `file:///${process.argv[1]}`) process.exit(0);",
      output: fresh("if (!isMainModule()) process.exit(0);"),
      errors: [{ messageId: "handBuilt" }],
    },
    {
      code: "const ok = a || import.meta.url === `file://${process.argv[1]}` || b;",
      output: fresh("const ok = a || isMainModule() || b;"),
      errors: [{ messageId: "handBuilt" }],
    },
    {
      // Existing imports from both modules: add to them, helper after the last import.
      code: "import { readFileSync } from 'node:fs';\nimport { fileURLToPath } from 'node:url';\nif (import.meta.url === `file://${process.argv[1]}`) main();",
      output: `import { readFileSync, realpathSync } from 'node:fs';\nimport { fileURLToPath, pathToFileURL } from 'node:url';\n\n${helper()}\nif (isMainModule()) main();`,
      errors: [{ messageId: "handBuilt" }],
    },
    {
      // Namespace and default imports are reused.
      code: "import * as url from 'url';\nimport fs from 'fs';\nif (import.meta.url === `file://${process.argv[1]}`) main();",
      output: `import * as url from 'url';\nimport fs from 'fs';\n\n${helper("isMainModule", "url.pathToFileURL", "fs.realpathSync")}\nif (isMainModule()) main();`,
      errors: [{ messageId: "handBuilt" }],
    },
    {
      // The usual name is taken: pick another.
      code: "let isMainModule = false;\nisMainModule = import.meta.url === `file://${process.argv[1]}`;",
      output: fresh("let isMainModule = false;\nisMainModule = isEntryModule();", "isEntryModule"),
      errors: [{ messageId: "handBuilt" }],
    },
    {
      // Two guards in one file share one helper (the second is fixed on ESLint's next pass).
      code: "if (import.meta.url === `file://${process.argv[1]}`) a();\nif (import.meta.url === `file://${process.argv[1]}`) b();",
      output: fresh("if (isMainModule()) a();\nif (import.meta.url === `file://${process.argv[1]}`) b();"),
      errors: [{ messageId: "handBuilt" }, { messageId: "handBuilt" }],
    },
    {
      // ...and on that next pass the existing helper is reused.
      code: fresh("if (isMainModule()) a();\nif (import.meta.url === `file://${process.argv[1]}`) b();"),
      output: fresh("if (isMainModule()) a();\nif (isMainModule()) b();"),
      errors: [{ messageId: "handBuilt" }],
    },
    {
      // Reported but not fixed: the argument is transformed.
      code: "if (import.meta.url === `file://${process.argv[1].replace(/\\\\/g, '/')}`) main();",
      output: null,
      errors: [{ messageId: "handBuilt" }],
    },
    {
      // Reported but not fixed: an import name is taken by something else.
      code: "const pathToFileURL = 1;\nif (import.meta.url === `file://${process.argv[1]}`) main();",
      output: null,
      errors: [{ messageId: "handBuilt" }],
    },
    {
      code: "if (import.meta.url.endsWith(process.argv[1])) main();",
      output: fresh("if (isMainModule()) main();"),
      errors: [{ messageId: "substring" }],
    },
    {
      code: "if (!import.meta.url.includes(process.argv[1])) process.exit(0);",
      output: fresh("if (!isMainModule()) process.exit(0);"),
      errors: [{ messageId: "substring" }],
    },
  ],
});

ts.run("no-file-url-main-guard (TypeScript)", rule, {
  valid: ["if (import.meta.main) main();"],
  invalid: [
    {
      code: "import type { Foo } from 'node:url';\nconst x: Foo = 1 as any;\nif (import.meta.url === `file://${process.argv[1]}`) main();",
      output: `import type { Foo } from 'node:url';\nimport { realpathSync } from 'node:fs';\nimport { pathToFileURL } from 'node:url';\n\n${helper()}\nconst x: Foo = 1 as any;\nif (isMainModule()) main();`,
      errors: [{ messageId: "handBuilt" }],
    },
  ],
});

const guard = "if (import.meta.url === `file://${process.argv[1]}`) main();";
const named = 'import { realpathSync } from "node:fs";\nimport { pathToFileURL } from "node:url";';

esm.run("no-file-url-main-guard (only its own helper is used again)", rule, {
  valid: [],
  invalid: [
    ...[
      // mentions the same things, and returns nothing
      "function debug() {\n  console.log(import.meta.url, realpathSync(process.argv[1]));\n}",
      // the opposite answer
      helper().replace("===", "!=="),
      helper().replace("return false", "return true"),
      helper().replace("isMainModule()", "isMainModule(strict)"),
      helper().replace("function", "async function"),
    ].map((other) => {
      const name = other.includes("isMainModule") ? "isEntryModule" : "isMainModule";
      return {
        code: `${named}\n${other}\n${guard}`,
        output: `${named}\n\n${helper(name)}\n${other}\nif (${name}()) main();`,
        errors: [{ messageId: "handBuilt" }],
      };
    }),
    {
      code: `${named}\n${helper()}\n${guard}`,
      output: `${named}\n${helper()}\nif (isMainModule()) main();`,
      errors: [{ messageId: "handBuilt" }],
    },
    {
      // here the name means something else
      code: `${named}\n${helper()}\nexport function start(isMainModule) {\n  ${guard}\n}`,
      output: `${named}\n\n${helper("isEntryModule")}\n${helper()}\nexport function start(isMainModule) {\n  if (isEntryModule()) main();\n}`,
      errors: [{ messageId: "handBuilt" }],
    },
  ],
});

esm.run("no-file-url-main-guard (through constants)", rule, {
  valid: ["let entry = process.argv[1];\nif (import.meta.url === `file://${entry}`) main();"],
  invalid: [
    [
      "const entry = process.argv[1];\nconst entryUrl = `file://${entry}`;\nif (import.meta.url === entryUrl) main();",
      "const entry = process.argv[1];\nconst entryUrl = `file://${entry}`;\nif (isMainModule()) main();",
    ],
    [
      "const entry = process.argv[1];\nif ('file://' + entry === import.meta.url) main();",
      "const entry = process.argv[1];\nif (isMainModule()) main();",
    ],
  ].map(([code, fixed]) => ({ code, output: fresh(fixed), errors: [{ messageId: "handBuilt" }] })),
});
