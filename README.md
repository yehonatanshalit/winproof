# winproof

**Find and fix Node.js code that silently breaks on Windows.**

Most Node.js projects are written and tested on macOS or Linux. A handful of
innocent-looking lines then fail on Windows without an error: the CLI does
nothing, a path is not found, a child process never starts. winproof finds
those lines and rewrites the ones that have a safe fix.

```console
$ npx winproof

guard.mjs
  1:5  no-file-url-main-guard (fixable)
    This main-module check is never true on Windows, nor when the path has a space or goes through a
    symlink (npm bin links, macOS /tmp): `file://` + a path is not the module URL. Compare with
    pathToFileURL(realpathSync(process.argv[1])).href, or use import.meta.main on Node 22.18+ and 24.2+.

spawn.mjs
  2:1  no-spawn-shim-without-shell
    On Windows 'npm' is a .cmd shim, not an executable: spawnSync() without a shell fails with ENOENT.
    Use the cross-spawn package, or pass shell: process.platform === "win32" and quote the arguments
    yourself.

2 problems in 2 files, 1 fixable with --fix.
```

No config, no install: run it in any repository. It is also an ESLint plugin and
works in oxlint, so it can guard the code from then on.

## The most common one

```js
if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}
```

On Windows `process.argv[1]` is `C:\proj\cli.js` and `import.meta.url` is
`file:///C:/proj/cli.js`, so this is never true and `main()` never runs. The
program exits 0 with no output. On macOS and Linux it also fails when the path
contains a space or `#`, or when the file is started through a symlink, such as
an npm bin link. GitHub code search returns about 118,000 files with this exact
line, many of them MCP servers that people start from Claude Desktop and other
clients on Windows.

`winproof --fix` rewrites it to:

```js
import { realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";

// True when Node was started with this file, also on Windows and through symlinks.
function isMainModule() {
  try {
    return import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href;
  } catch {
    return false;
  }
}

if (isMainModule()) {
  main();
}
```

## Rules

| Rule                                                                     | Catches                                                                                               | Fix                    |
| ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------- | ---------------------- |
| [no-file-url-main-guard](docs/rules/no-file-url-main-guard.md)           | `` import.meta.url === `file://${process.argv[1]}` `` and `import.meta.url.endsWith(process.argv[1])` | Automatic              |
| [no-url-pathname-as-path](docs/rules/no-url-pathname-as-path.md)         | `new URL(".", import.meta.url).pathname` and `import.meta.url.replace("file://", "")` used as a path  | Automatic              |
| [no-spawn-shim-without-shell](docs/rules/no-spawn-shim-without-shell.md) | `spawn("npm", ...)`, `execFileSync("npx", ...)`, `spawn("x.cmd")` without a shell                     | Reported               |
| [no-dev-null](docs/rules/no-dev-null.md)                                 | `"/dev/null"` as a path, and `2>/dev/null` in `exec()` commands                                       | Automatic for the path |
| [no-process-env-home](docs/rules/no-process-env-home.md)                 | `process.env.HOME` read without a fallback                                                            | Automatic              |

Each failure was reproduced on Windows 11 with Node 24 (see each rule's page).
Code inside a `process.platform` check is left alone.

An automatic fix only adds an `import` to files that are clearly ES modules; in
CommonJS files the problem is reported and left for you.

## Use

### CLI

```sh
npx winproof              # scan the current folder
npx winproof src scripts  # scan some folders or files
npx winproof --fix        # rewrite what can be fixed safely
npx winproof --json       # machine-readable output
```

In a git repository the CLI scans tracked and untracked files that are not
ignored. It skips `node_modules`, build output, vendored code and minified
files. Exit code: `0` nothing found, `1` problems found, `2` error.

### ESLint (9 and later)

```sh
npm install --save-dev winproof
```

```js
// eslint.config.js
import winproof from "winproof";

export default [
  // ...your config
  winproof.configs.recommended,
];
```

### oxlint

```json
{
  "jsPlugins": ["winproof"],
  "rules": {
    "winproof/no-file-url-main-guard": "error",
    "winproof/no-url-pathname-as-path": "error",
    "winproof/no-spawn-shim-without-shell": "error",
    "winproof/no-dev-null": "error",
    "winproof/no-process-env-home": "error"
  }
}
```

## Why not just test on Windows?

You should. But most open source projects have no Windows CI, and these bugs
do not fail loudly: a main-module check that is false just exits 0. winproof
finds them by reading the code, on any OS, in seconds.

## License

MIT
