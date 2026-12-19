import rule from "../src/rules/no-import-absolute-path.js";
import { cjs, esm, ts } from "./helpers.js";

const path = 'import path from "node:path";\n';
const imp = '\nimport { pathToFileURL } from "node:url";';

esm.run("no-import-absolute-path", rule, {
  valid: [
    "await import('./plugin.js');",
    "await import(name);",
    `${path}import { pathToFileURL } from "node:url";\nawait import(pathToFileURL(path.join(dir, name)).href);`,
    `${path}const url = pathToFileURL(path.resolve(file)).href;\nawait import(url);`,
    `${path}await import(path.relative(dir, file));`,
    "await import(`./locales/${lang}.js`);",
    "await import(new URL('./x.js', import.meta.url));",
    // not node:path
    "import path from './path.js';\nawait import(path.join(dir, name));",
    "let file = path.join(dir, name);\nawait import(file);",
  ],
  invalid: [
    {
      code: `${path}await import(path.join(dir, name));`,
      output: `import path from "node:path";${imp}\nawait import(pathToFileURL(path.join(dir, name)).href);`,
      errors: [{ messageId: "path" }],
    },
    {
      code: `import { resolve } from "path";\nconst file = resolve("app.config.js");\nconst config = await import(file);`,
      output: `import { resolve } from "path";${imp}\nconst file = resolve("app.config.js");\nconst config = await import(pathToFileURL(file).href);`,
      errors: [{ messageId: "path" }],
    },
    {
      // a cache-busting query has to stay outside the path
      code: `${path}const file = path.resolve(name);\nawait import(\`\${file}?t=\${Date.now()}\`);`,
      output: `import path from "node:path";${imp}\nconst file = path.resolve(name);\nawait import(\`\${pathToFileURL(file).href}?t=\${Date.now()}\`);`,
      errors: [{ messageId: "path" }],
    },
    {
      code: "import 'x';\nawait import(`${process.cwd()}/app.config.js`);",
      output: `import 'x';\nimport { pathToFileURL } from 'node:url';\nawait import(pathToFileURL(\`\${process.cwd()}/app.config.js\`).href);`,
      errors: [{ messageId: "path" }],
    },
    {
      code: "import 'x';\nawait import(process.cwd() + '/app.config.js');",
      output: `import 'x';\nimport { pathToFileURL } from 'node:url';\nawait import(pathToFileURL(process.cwd() + '/app.config.js').href);`,
      errors: [{ messageId: "path" }],
    },
    {
      // the query is not at the end of a known path: report only
      code: "import 'x';\nawait import(`${import.meta.dirname}/${name}?v=1`);",
      output: null,
      errors: [{ messageId: "path" }],
    },
  ],
});

ts.run("no-import-absolute-path (TypeScript)", rule, {
  valid: [],
  invalid: [
    {
      code: `${path}const m = (await import(path.join(dir, name) as string)) as Plugin;`,
      output: `import path from "node:path";${imp}\nconst m = (await import(pathToFileURL(path.join(dir, name) as string).href)) as Plugin;`,
      errors: [{ messageId: "path" }],
    },
  ],
});

cjs.run("no-import-absolute-path (CommonJS: report only)", rule, {
  valid: ["require(path.join(__dirname, 'x.js'));"],
  invalid: [
    {
      code: "const path = require('path');\nimport(path.join(__dirname, 'x.mjs'));",
      output: null,
      errors: [{ messageId: "path" }],
    },
  ],
});
