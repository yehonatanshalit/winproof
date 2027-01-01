import absolute from "../src/rules/no-slash-as-absolute-path.js";
import code from "../src/rules/no-native-path-in-code.js";
import glob from "../src/rules/no-native-path-in-glob.js";
import list from "../src/rules/no-colon-in-path-list.js";
import posixProcess from "../src/rules/no-posix-process-api.js";
import symlink from "../src/rules/no-symlink-without-fallback.js";
import { cjs, esm } from "./helpers.js";

const path = 'import path from "node:path";\n';
const fs = 'import fs from "node:fs";\n';

esm.run("no-native-path-in-glob", glob, {
  valid: [
    path + 'import { glob } from "glob"; export const f = (dir) => glob("**/*.js", { cwd: dir });',
    path +
      'import { glob } from "glob"; export const f = (dir) => glob(path.join(dir, "**/*.js"), { windowsPathsNoEscape: true });',
    path + 'import { glob } from "glob"; export const f = (dir) => glob(path.posix.join(dir, "**/*.js"));',
    path + 'import fg from "fast-glob"; export const f = (dir) => fg(fg.convertPathToPattern(dir) + "/**/*.js");',
    // Node's own glob accepts both.
    path + 'import { globSync } from "node:fs"; export const f = (dir) => globSync(path.join(dir, "*.js"));',
    path + 'import fg from "fast-glob"; export const f = (dir) => fg(path.join(dir, "package.json"));',
    // glob itself takes C:\\app/src/*.js
    'import { glob } from "glob"; await glob(`${process.cwd()}/src/**/*.ts`);',
    path + 'import { glob } from "glob"; export const f = (dir) => glob(path.resolve(dir) + "/*.js");',
    // They do not search.
    path + 'import fg from "fast-glob"; export const f = (dir) => fg.convertPathToPattern(path.join(dir, "*.js"));',
    path + 'import { escape } from "glob"; export const f = (dir) => escape(path.join(dir, "[id].js"));',
    path + 'import { glob } from "glob"; glob("**/*.js", { ignore: ["dist/**", path.join(root, "a.js")] });',
  ],
  invalid: [
    {
      code: path + 'import { glob } from "glob"; export const f = (dir) => glob(path.join(dir, "**/*.js"));',
      errors: [{ messageId: "glob", data: { module: "glob" } }],
    },
    {
      code:
        path + 'import fg from "fast-glob"; export const f = (dir) => fg.sync([path.join(dir, "*.css"), "src/*.js"]);',
      errors: [{ messageId: "glob", data: { module: "fast-glob" } }],
    },
    {
      code: 'import { globby } from "globby"; await globby(`${process.cwd()}/src/**/*.ts`);',
      errors: [{ messageId: "glob" }],
    },
    // An `ignore` that matches nothing gives more files, without an error.
    ...[
      'import { glob } from "glob"; glob("**/*.js", { ignore: [path.join("dist", "**")] });',
      'import { glob } from "glob"; glob(`${path.join("src", name)}/*.js`);',
      'import fg from "fast-glob"; fg(path.resolve(dir) + "/*.js");',
      'import { glob } from "glob"; const options = { ignore: path.join("dist", "**") }; glob("**/*.js", options);',
      'import { glob } from "tinyglobby"; glob({ patterns: ["**/*.js"], ignore: [path.join("dist", "**")] });',
      'import { glob } from "tinyglobby"; glob({ patterns: [path.join("src", "*.js")] });',
      'import { glob } from "glob"; glob(path.join(dir, "*.js"), { windowsPathsNoEscape: false });',
      // only glob has that option
      'import fg from "fast-glob"; fg(path.join(dir, "*.js"), { windowsPathsNoEscape: true });',
    ].map((source) => ({ code: path + source, errors: [{ messageId: "glob" }] })),
  ],
});

cjs.run("no-native-path-in-glob (require)", glob, {
  valid: [],
  invalid: [
    {
      code: 'const path = require("path"); const glob = require("glob"); module.exports = (dir) => glob.sync(path.join(dir, "src", "**/*"));',
      errors: [{ messageId: "glob" }],
    },
  ],
});

esm.run("no-native-path-in-code", code, {
  valid: [
    path + 'const file = path.resolve("a.js"); export default `import x from ${JSON.stringify(file)};`;',
    path + 'const file = path.resolve("a.js"); console.log(`Loaded the config from "${file}"`);',
    path + 'const file = path.resolve("a.js"); console.log(`x was imported from "${file}"`);',
    'export const f = (name) => `import x from "${name}";`;',
    path + "const file = path.resolve('a.js'); export default `const file = ${JSON.stringify(file)};`;",
    // replaceAll() gives a path with '/'.
    "export default `const cwd = '${process.cwd().replaceAll('\\\\', '/')}';`;",
    // Not code.
    "console.log(`const x = '${process.cwd()}';`);",
    "throw new Error(`Could not find '${process.cwd()}'`);",
    fs + "fs.writeFileSync('notes.md', `const cwd = '${process.cwd()}';`);",
    "export default `Searched in '${process.cwd()}' and '${__dirname}'`;",
    "export default `#!/bin/bash\nROOT='${process.cwd()}'\nnode -e \"\nconst x = 1;\"`;",
    // Not in a string of the generated code.
    "export default `// it's in ${process.cwd()}\nconst x = 'a';`;",
    "export default `const x = 'a'; // from ${process.cwd()}`;",
    "export default 'const x = String.raw`' + process.cwd() + '`;';",
    // Somebody else's tag can escape the values.
    "export default js`const cwd = '${process.cwd()}';`;",
    "export const f = () => { if (process.platform !== 'win32') return `const cwd = '${process.cwd()}';`; };",
    // The name of a parameter is not enough when nothing shows that the text is run or written as code...
    "export const f = (configDir) => `const dir = '${configDir}';`;",
    // ...or when it is part of a URL, or every caller makes it safe.
    fs + "export const f = (publicPath) => fs.writeFileSync('a.js', `const dir = '${publicPath}';`);",
    fs + "export const f = (name) => fs.writeFileSync('a.js', `const name = '${name}';`);",
    fs +
      "function f(configDir) { fs.writeFileSync('a.js', `const dir = '${configDir}';`); } f(toPosix(process.argv[2])); f('src');",
    fs +
      "export function f(configDir) { configDir = configDir.split('\\\\').join('/'); fs.writeFileSync('a.js', `const dir = '${configDir}';`); }",
  ],
  invalid: [
    {
      code: path + 'const file = path.resolve("a.js"); export default `import x from "${file}";`;',
      errors: [{ messageId: "code" }],
    },
    {
      code: path + "export const f = (a, b) => `export * from '${path.relative(a, b)}';`;",
      errors: [{ messageId: "code" }],
    },
    { code: 'export default `module.exports = require("${process.cwd()}/a.js");`;', errors: [{ messageId: "code" }] },
    ...[
      "export default `const cwd = '${process.cwd()}';`;",
      "export default `import path from 'path';\nconst cwd = \\`${process.cwd()}/src\\`;`;",
      'export default "module.exports = { root: \'" + process.cwd() + "\' };";',
      "export default String.raw`const cwd = '${process.cwd()}';`;",
      "export default `#!/usr/bin/env node\nconst cwd = '${process.cwd()}';`;",
      "new Function(`return load('${process.cwd()}')`);",
      'import { spawn } from "node:child_process"; spawn(process.execPath, ["-e", `run("${process.cwd()}")`]);',
      fs + "fs.writeFileSync('a.js', `run('${process.cwd()}')`);",
      // What react-email did: the folder comes from the command line.
      fs +
        path +
        "const write = async (emailsDirRelativePath, out) => { const config = `\nconst dir = path.normalize('${emailsDirRelativePath}');\nexport default {}`; await fs.promises.writeFile(path.resolve(out, './next.config.mjs'), config, 'utf8'); }; export const build = ({ dir }) => write(dir, 'out');",
    ].map((source) => ({ code: source, errors: [{ messageId: "string" }] })),
  ],
});

esm.run("no-slash-as-absolute-path", absolute, {
  valid: [
    path + "export const f = (p) => (path.isAbsolute(p) ? p : path.join(process.cwd(), p));",
    // path.resolve() returns an absolute path unchanged.
    path + 'export const f = (p) => (p.startsWith("/") ? p : path.resolve(p));',
    path + 'export const f = (p) => (p.startsWith("/") ? p : `/${p}`);',
    path + 'export const f = (p) => (p.startsWith("/") ? p : path.posix.join("/", p));',
  ],
  invalid: [
    {
      code: path + 'export const f = (p) => (p.startsWith("/") ? p : path.join(process.cwd(), p));',
      output: path + "export const f = (p) => (path.isAbsolute(p) ? p : path.join(process.cwd(), p));",
      errors: [{ messageId: "absolute" }],
    },
    {
      code: path + 'export function f(p) { if (!p.startsWith("/")) p = path.join(process.cwd(), p); return p; }',
      output: path + "export function f(p) { if (!path.isAbsolute(p)) p = path.join(process.cwd(), p); return p; }",
      errors: [{ messageId: "absolute" }],
    },
    {
      code: path + 'export const f = (p) => (p[0] !== "/" ? 0 : 1) || (p[0] === "/" ? p : path.join("a", p));',
      output: path + 'export const f = (p) => (p[0] !== "/" ? 0 : 1) || (path.isAbsolute(p) ? p : path.join("a", p));',
      errors: [{ messageId: "absolute" }],
    },
  ],
});

esm.run("no-colon-in-path-list", list, {
  valid: [
    path + "export const f = (bin) => `${bin}${path.delimiter}${process.env.PATH}`;",
    'export const f = (bin) => (process.platform === "win32" ? `${bin};${process.env.PATH}` : `${bin}:${process.env.PATH}`);',
    "console.log(`PATH: ${process.env.PATH}`);",
    // A label, not a folder
    "console.log(`PATH:${process.env.PATH}`);",
    "console.log(`${name} PATH:${process.env.PATH}`);",
    "console.log(`${process.env.PATH}: not found in ${name}`);",
    'console.log("PATH" + ":" + process.env.PATH);',
    'export const row = { env, PATH: ["a", "b"].join(":") };',
    'process.env.TIME = [h, m].join(":");',
    "export const f = (a) => `${a}:${process.env.PORT}`;",
  ],
  invalid: [
    {
      code: path + "export const f = (bin) => `${bin}:${process.env.PATH}`;",
      output: path + "export const f = (bin) => `${bin}${path.delimiter}${process.env.PATH}`;",
      errors: [{ messageId: "list", data: { name: "PATH" } }],
    },
    {
      code: path + 'export const f = (env, bin) => `${env.PATH ?? ""}:${bin}`;',
      output: path + 'export const f = (env, bin) => `${env.PATH ?? ""}${path.delimiter}${bin}`;',
      errors: [{ messageId: "list" }],
    },
    {
      code: path + 'export const f = (bin) => bin + ":" + process.env.PATH;',
      output: path + "export const f = (bin) => bin + path.delimiter + process.env.PATH;",
      errors: [{ messageId: "list" }],
    },
    {
      // every ':' of the list, or it is still broken
      code: path + "export const f = (a, b) => `${a}:${b}/bin:/opt/bin:${process.env.PATH}`;",
      output:
        path +
        "export const f = (a, b) => `${a}${path.delimiter}${b}/bin${path.delimiter}/opt/bin${path.delimiter}${process.env.PATH}`;",
      errors: [{ messageId: "list" }],
    },
    {
      code: path + 'export const f = (a, b) => a + ":" + b + ":" + process.env.PATH;',
      output: path + "export const f = (a, b) => a + path.delimiter + b + path.delimiter + process.env.PATH;",
      errors: [{ messageId: "list" }],
    },
    {
      code: path + 'export const f = (a, b) => process.env.PATH + ":" + a + ":" + b;',
      output: path + "export const f = (a, b) => process.env.PATH + path.delimiter + a + path.delimiter + b;",
      errors: [{ messageId: "list" }],
    },
    {
      code: path + "process.env.PATH = `/opt/tool/bin:${process.env.PATH}`;",
      output: path + "process.env.PATH = `/opt/tool/bin${path.delimiter}${process.env.PATH}`;",
      errors: [{ messageId: "list" }],
    },
    // A new list
    {
      code: path + 'process.env.PATH = [a, b].join(":");',
      output: path + "process.env.PATH = [a, b].join(path.delimiter);",
      errors: [{ messageId: "list", data: { name: "PATH" } }],
    },
    {
      code: path + "run(cmd, { env: { ...process.env, NODE_PATH: `${a}:${b}` } });",
      output: path + "run(cmd, { env: { ...process.env, NODE_PATH: `${a}${path.delimiter}${b}` } });",
      errors: [{ messageId: "list", data: { name: "NODE_PATH" } }],
    },
    // Another ':' has its own meaning: report only.
    {
      code: path + "export const f = (a) => `http://x/?p=${a}:${process.env.PATH}`;",
      output: null,
      errors: [{ messageId: "list" }],
    },
    {
      code: path + 'export const f = (a) => "C:" + a + ":" + process.env.PATH;',
      output: null,
      errors: [{ messageId: "list" }],
    },
    {
      code: path + 'export const f = (bin) => [bin, process.env.PATH].join(":");',
      output: path + "export const f = (bin) => [bin, process.env.PATH].join(path.delimiter);",
      errors: [{ messageId: "list" }],
    },
  ],
});

esm.run("no-symlink-without-fallback", symlink, {
  valid: [
    'import fs from "node:fs"; export const f = (a, b) => fs.symlinkSync(a, b, "junction");',
    'import fs from "node:fs"; export const f = (a, b, type) => fs.symlinkSync(a, b, type);',
    'import fs from "node:fs"; export function f(a, b) { try { fs.symlinkSync(a, b); } catch { fs.cpSync(a, b); } }',
    'import fs from "node:fs/promises"; export const f = (a, b) => fs.symlink(a, b).catch(() => fs.cp(a, b));',
    'import fs from "node:fs"; export function f(a, b) { if (process.platform !== "win32") fs.symlinkSync(a, b); }',
  ],
  invalid: [
    {
      code: 'import fs from "node:fs"; export const f = (a, b) => fs.symlinkSync(a, b);',
      errors: [{ messageId: "symlink" }],
    },
    {
      code: 'import { symlink } from "node:fs/promises"; export const f = async (a, b) => { await symlink(a, b, "dir"); };',
      errors: [{ messageId: "symlink" }],
    },
  ],
});

esm.run("no-posix-process-api", posixProcess, {
  valid: [
    "process.getuid?.();",
    "const uid = process.getuid ? process.getuid() : 0;",
    "const root = process.getuid && process.getuid() === 0;",
    'if (process.platform !== "win32") process.setuid("nobody");',
    "function f() { if (!process.getuid) return 0; return process.getuid(); }",
    "try { process.getuid(); } catch {}",
  ],
  invalid: [
    {
      code: "const root = process.getuid() === 0;",
      output: "const root = process.getuid?.() === 0;",
      errors: [{ messageId: "missing" }],
    },
    { code: 'process.setuid("nobody");', errors: [{ messageId: "setter", data: { name: "setuid" } }] },
  ],
});
