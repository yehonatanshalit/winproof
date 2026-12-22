import rule from "../src/rules/no-url-pathname-as-path.js";
import { esm } from "./helpers.js";

const imp = 'import { fileURLToPath } from "node:url";\n';

esm.run("no-url-pathname-as-path", rule, {
  valid: [
    "import path from 'node:path';\nconst ext = path.extname(new URL(import.meta.url).pathname);",
    // Only the extension is looked at.
    "const fromSource = /\\.[cm]?ts$/u.test(new URL(import.meta.url).pathname);",
    "const fromSource = new URL(import.meta.url).pathname.endsWith('.ts');",
    "const dir = fileURLToPath(new URL('.', import.meta.url));",
    "const p = new URL('https://example.com/a').pathname;",
    "const p = new URL('https://example.com/a', import.meta.url).pathname;",
    "const p = new URL(req.url, 'http://localhost').pathname;",
    "const u = new URL(import.meta.url); u.pathname = '/x';",
    "const s = import.meta.url.replace('file://', 'vscode-file://');",
    "const s = import.meta.url.slice(0, 7);",
  ],
  invalid: [
    {
      code: "const here = new URL(import.meta.url).pathname;",
      output: `${imp}const here = fileURLToPath(new URL(import.meta.url));`,
      errors: [{ messageId: "pathname" }],
    },
    {
      code: "const dir = path.dirname(new URL('.', import.meta.url).pathname);",
      output: `${imp}const dir = path.dirname(fileURLToPath(new URL('.', import.meta.url)));`,
      errors: [{ messageId: "pathname" }],
    },
    {
      code: "const p = decodeURIComponent(new URL('./data.json', import.meta.url).pathname);",
      output: `${imp}const p = fileURLToPath(new URL('./data.json', import.meta.url));`,
      errors: [{ messageId: "pathname" }],
    },
    {
      code: "import { fileURLToPath } from 'url';\nconst p = new URL('../x', import.meta.url).pathname;",
      output: "import { fileURLToPath } from 'url';\nconst p = fileURLToPath(new URL('../x', import.meta.url));",
      errors: [{ messageId: "pathname" }],
    },
    {
      code: "const file = import.meta.url.replace('file://', '');",
      output: `${imp}const file = fileURLToPath(import.meta.url);`,
      errors: [{ messageId: "strip" }],
    },
    {
      code: "const file = import.meta.url.replace(/^file:\\/\\//, '');",
      output: `${imp}const file = fileURLToPath(import.meta.url);`,
      errors: [{ messageId: "strip" }],
    },
    {
      code: "const file = import.meta.url.slice(7);",
      output: `${imp}const file = fileURLToPath(import.meta.url);`,
      errors: [{ messageId: "strip" }],
    },
  ],
});
