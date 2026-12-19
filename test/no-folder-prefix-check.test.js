import rule from "../src/rules/no-folder-prefix-check.js";
import { esm } from "./helpers.js";

const path = 'import path from "node:path";\n';
const f = (body) => `${path}export function f(root, name) { ${body} }`;

esm.run("no-folder-prefix-check", rule, {
  valid: [
    f("const p = path.join(root, name); if (!p.startsWith(root + path.sep)) throw new Error(); return p;"),
    f(
      "const rootWithSep = addSep(root); const p = path.join(root, name); if (!p.startsWith(rootWithSep)) throw new Error(); return p;",
    ),
    f('const p = path.join(root, name); if (!p.startsWith(path.join(root, "public/"))) throw new Error(); return p;'),
    f(
      "const p = path.join(root, name); if (path.relative(root, p).startsWith('..') || !p.startsWith(root)) throw new Error(); return p;",
    ),
    // Not about the folder it was joined to, and not a path.
    f('const p = path.join(root, name); if (!p.startsWith("/tmp")) throw new Error(); return p;'),
    f("if (!name.startsWith(root)) throw new Error(); return name;"),
    // Not a check that lets the path in or keeps it out.
    f("const p = path.join(root, name); const inside = !p.startsWith(root); return inside;"),
  ],
  invalid: [
    {
      code: f("const p = path.join(root, name); if (!p.startsWith(root)) throw new Error('outside'); return p;"),
      errors: [{ messageId: "prefix", data: { folder: "root" } }],
    },
    {
      code: f(
        "const dir = path.resolve(root); const p = path.resolve(dir, name); if (!p.startsWith(dir)) { log(p); return null; } return p;",
      ),
      errors: [{ messageId: "prefix" }],
    },
    {
      // The shape of GHSA-7g7c-h8rr-7p6q in @angular/ssr.
      code: f(
        'const p = path.join(root, name, "index.html"); if (!p.startsWith(path.normalize(root))) { return undefined; } return p;',
      ),
      errors: [{ messageId: "prefix" }],
    },
  ],
});
