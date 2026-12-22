import rule from "../src/rules/no-split-path-by-slash.js";
import { esm } from "./helpers.js";

const path = 'import path from "node:path";\n';

esm.run("no-split-path-by-slash", rule, {
  valid: [
    // dirname() keeps the separators it gets, and nothing is known about these.
    "import path from 'node:path';\nconst parts = path.dirname(file).split('/');",
    "url.pathname.split('/');",
    "name.split('/');",
    `${path}path.relative(a, b).split(path.sep);`,
    `${path}path.relative(a, b).split(path.sep).join("/").split("/");`,
    `${path}path.posix.join(a, b).split("/");`,
    `${path}process.env.PATH.split(path.delimiter);`,
    `${path}path.join(a, b).replace(/\\.js$/, "");`,
    `${path}path.join(a, b).startsWith(root);`,
    `${path}if (process.platform !== "win32") path.join(a, b).split("/");`,
    "'a:b'.split(':');",
  ],
  invalid: [
    {
      code: `${path}(process.env.NODE_PATH ?? "").split(":");`,
      output: `${path}(process.env.NODE_PATH ?? "").split(path.delimiter);`,
      errors: [{ messageId: "list" }],
    },
    {
      code: `${path}const [top] = path.relative(root, file).split("/");`,
      output: `${path}const [top] = path.relative(root, file).split(path.sep);`,
      errors: [{ messageId: "split" }],
    },
    {
      code: `import { relative } from "node:path";\nconst rel = relative(root, file);\nconst parts = rel.split("/");`,
      output: `import { relative, sep } from "node:path";\nconst rel = relative(root, file);\nconst parts = rel.split(sep);`,
      errors: [{ messageId: "split" }],
    },
    {
      code: "import 'x';\nconst dirs = process.env.PATH.split(':');",
      output: "import 'x';\nimport { delimiter } from 'node:path';\nconst dirs = process.env.PATH.split(delimiter);",
      errors: [{ messageId: "list" }],
    },
    {
      code: "import 'x';\nconst dirs = (process.env.PATH || '').split(':');",
      output:
        "import 'x';\nimport { delimiter } from 'node:path';\nconst dirs = (process.env.PATH || '').split(delimiter);",
      errors: [{ messageId: "list" }],
    },
    {
      code: `${path}const root = process.cwd();\npath.resolve(file).replace(root + "/", "");`,
      errors: [{ messageId: "prefix" }],
    },
    {
      code: `${path}const root = path.resolve(dir);\nif (path.resolve(file).startsWith(\`\${root}/\`)) ok();`,
      errors: [{ messageId: "prefix" }],
    },
    {
      code: "import 'x';\nconst name = process.cwd().slice(process.cwd().lastIndexOf('/') + 1);",
      errors: [{ messageId: "search" }],
    },
  ],
});
