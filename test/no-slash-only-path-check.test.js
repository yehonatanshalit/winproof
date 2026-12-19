import rule from "../src/rules/no-slash-only-path-check.js";
import { cjs, esm } from "./helpers.js";

const path = 'import path from "node:path";\n';

esm.run("no-slash-only-path-check", rule, {
  valid: [
    path + 'export const f = (root, p) => path.relative(root, p).startsWith("..");',
    path + "export const f = (root, p) => path.relative(root, p).startsWith(`..${path.sep}`);",
    path +
      'export function f(root, p) { const r = path.relative(root, p); return r.startsWith("../") || r.startsWith("..\\\\"); }',
    path +
      'export function f(root, p) { const r = path.relative(root, p).split(path.sep).join("/"); return r.startsWith("../"); }',
    path + 'export const f = (root, p) => path.posix.relative(root, p).startsWith("../");',
    path + 'export const f = (p) => path.normalize(p).search("../");',
    // Not used as a path.
    path + 'export function f(name) { if (name.includes("/")) throw new Error("bad"); return name; }',
    // Knows the other separator, or is checked again.
    path +
      'export function f(root, name) { if (/[\\\\/]/.test(name)) throw new Error("bad"); return path.join(root, name); }',
    path +
      'export function f(root, name) { if (name.includes("/") || name.includes("\\\\")) throw new Error("bad"); return path.join(root, name); }',
    path +
      'export function f(root, name) { if (name.includes("../")) throw new Error("bad"); const p = path.join(root, name); if (!p.startsWith(root)) throw new Error("bad"); return p; }',
    path +
      'export function f(root, name) { if (name !== path.basename(name) || name.includes("/")) throw new Error("bad"); return path.join(root, name); }',
    // Not a refusal.
    path +
      'export function f(root, name) { if (name.includes("/")) return path.resolve(name); return path.join(root, name); }',
    'import fs from "node:fs"; export function f(text) { if (text.includes("/")) return null; return fs.existsSync(`/${text}`); }',
  ],
  invalid: [
    {
      // No fix: `sep` is something else inside the function.
      code: 'import { relative, sep } from "node:path";\nexport function f(a, b, sep) { return relative(a, b).startsWith("../") ? sep : 1; }',
      output: null,
      errors: [{ messageId: "native" }],
    },
    {
      code: path + 'export const isInside = (root, p) => !path.relative(root, p).startsWith("../");',
      output: path + "export const isInside = (root, p) => !path.relative(root, p).startsWith(`..${path.sep}`);",
      errors: [{ messageId: "native" }],
    },
    {
      code: 'import { isAbsolute, relative, resolve } from "node:path";\nexport function f(root, p) { const r = relative(root, resolve(root, p)); if (r === ".." || r.startsWith("../") || isAbsolute(r)) return null; return p; }',
      output:
        'import { isAbsolute, relative, resolve, sep } from "node:path";\nexport function f(root, p) { const r = relative(root, resolve(root, p)); if (r === ".." || r.startsWith(`..${sep}`) || isAbsolute(r)) return null; return p; }',
      errors: [{ messageId: "native" }],
    },
    {
      code:
        path +
        'export function f(root, name) { if (name.includes("../")) throw new Error("bad"); return path.join(root, name); }',
      errors: [{ messageId: "input", data: { name: "name" } }],
    },
    {
      code:
        path +
        'export function f(root, req, res) { const name = req.query.name; if (name.indexOf("/") !== -1) { return res.status(400).end(); } res.sendFile(path.join(root, `${name}.json`)); }',
      errors: [{ messageId: "input" }],
    },
    {
      code:
        path +
        "export function f(root, name) { if (/\\//.test(name)) throw new Error('bad'); return path.join(root, name); }",
      errors: [{ messageId: "input" }],
    },
  ],
});

// The shape of GHSA-vrhw-v2hw-jffx in signalk-server: a validator, and the path two functions further on.
cjs.run("no-slash-only-path-check (through functions)", rule, {
  valid: [],
  invalid: [
    {
      code: `const path = require("path");
function validateAppId(appid) { return appid.length < 30 && appid.indexOf("/") === -1 ? appid : null; }
function folder(root, appid) { return path.join(root, appid); }
function file(root, appid, version) { return path.join(folder(root, appid), version + ".json"); }
module.exports = (req, res) => { const appid = validateAppId(String(req.params.appid)); res.sendFile(file("/data", appid, "1")); };`,
      errors: [{ messageId: "input", line: 2 }],
    },
  ],
});
