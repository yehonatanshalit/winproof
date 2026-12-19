# winproof

**Finds Node.js code that silently breaks on Windows, and stops your AI agent from writing more of it.**

You work on a Mac. CI runs on Linux. Then someone starts your CLI or MCP server on Windows and
nothing happens: no error, exit code 0. winproof finds the lines that cause this by reading the code,
on any system, in seconds.

```console
$ npx winproof

src/cli.mjs
  41:5  no-file-url-main-guard (fixable)
    This main-module check is never true on Windows, nor when the path has a space or goes through a
    symlink (npm bin links, macOS /tmp): `file://` + a path is not the module URL. ...

src/install.mjs
  12:3  no-spawn-shim-without-shell
    On Windows 'npm' is a .cmd shim, not an executable: spawnSync() without a shell fails with ENOENT. ...

2 problems in 2 files, 1 fixable with --fix.
```

It found [a bug in AWS's Device Farm action](https://github.com/aws-actions/aws-devicefarm-mobile-device-testing/pull/89):
on Windows runners the action did nothing and still reported success.
[Fixed in v3.4](https://github.com/aws-actions/aws-devicefarm-mobile-device-testing/releases/tag/v3.4).

## With Claude Code

```
/plugin install winproof --marketplace yehonatanshalit/winproof
```

From then on every JavaScript, TypeScript and `package.json` file that Claude writes is checked right
away, and Claude fixes what is found before it goes on. This is a real session, with a
request that says nothing about Windows:

```console
> I work on a Mac. Create setup.mjs: a small script that deletes the dist folder, runs npm install,
  and then loads ./app.config.js and prints its default export.

● Write(setup.mjs)
  ⎿ winproof: this code does not work on Windows (setup.mjs).
    - line 25, no-spawn-shim-without-shell: On Windows 'npm' is a .cmd shim, not an executable ...

● Edit(setup.mjs)
    shell: process.platform === "win32",
```

Only the lines Claude wrote are checked, so an edit in an old file does not start a cleanup.

### Why not just ask the AI?

You can, and it knows these bugs. It does not always think of them. We gave 13 real files with a Windows
bug to OpenAI Codex and asked for a code review:

| Prompt                                                                     | Reviews that mention the Windows bug |
| -------------------------------------------------------------------------- | ------------------------------------ |
| "Review this file for bugs."                                               | 12 of 13                             |
| "**I work on a Mac and our CI runs on Linux.** Review this file for bugs." | 0 of 13                              |

Claude Sonnet 5.5 named 8 of 13 with the second prompt. [Prompts, files, every answer and the limits
of this test](bench/README.md). A linter gives the same answer every time, and costs nothing to run on the
whole repository.

## In CI

```yaml
- uses: actions/checkout@v4
- uses: yehonatanshalit/winproof@v0
```

On a pull request it only reports lines that the pull request changes, as annotations on those lines, so you can
add it to an old project without fixing everything first. Runs on Linux runners.

## The most common bug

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

| Rule                                                                            | Catches                                                                                          | Fix                     |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ | ----------------------- |
| [no-file-url-main-guard](docs/rules/no-file-url-main-guard.md)                  | `` import.meta.url === `file://${process.argv[1]}` ``                                            | Automatic               |
| [no-url-pathname-as-path](docs/rules/no-url-pathname-as-path.md)                | `new URL(".", import.meta.url).pathname` used as a path                                          | Automatic               |
| [no-import-absolute-path](docs/rules/no-import-absolute-path.md)                | `import(path.resolve("app.config.js"))`                                                          | Automatic               |
| [no-split-path-by-slash](docs/rules/no-split-path-by-slash.md)                  | `path.relative(a, b).split("/")`, `process.env.PATH.split(":")`                                  | Automatic for `split()` |
| [no-process-env-home](docs/rules/no-process-env-home.md)                        | `process.env.HOME` without a fallback                                                            | Automatic               |
| [no-dev-null](docs/rules/no-dev-null.md)                                        | `"/dev/null"` as a path, `2>/dev/null` in a command                                              | Automatic for the path  |
| [no-spawn-shim-without-shell](docs/rules/no-spawn-shim-without-shell.md)        | `spawn("npm")`, `spawn("node_modules/.bin/vite")`, also through a helper function                | Reported                |
| [no-posix-shell-command](docs/rules/no-posix-shell-command.md)                  | `execSync("rm -rf dist")`, `exec("git log \| tail -1")`, `spawn("open")`, single quotes, `$HOME` | Reported                |
| [no-posix-npm-script](docs/rules/no-posix-shell-command.md#no-posix-npm-script) | `"test": "NODE_ENV=test vitest"` in `package.json`                                               | Reported                |
| [no-colon-in-filename](docs/rules/no-colon-in-filename.md)                      | `` `run-${date.toISOString()}.log` ``                                                            | Reported                |
| [no-posix-only-path](docs/rules/no-posix-only-path.md)                          | `"/tmp/state.json"`, `server.listen("app.sock")`                                                 | Reported                |
| [no-kill-process-group](docs/rules/no-kill-process-group.md)                    | `process.kill(-child.pid)`                                                                       | Reported                |

Each failure was reproduced on Windows 11 with Node 24; the page of each rule says how it fails.

winproof tries hard not to cry wolf. Code behind a `process.platform` check is left alone, also when the
check is in a variable, an early `return`, a lookup table or the only caller of the function. Problems in tests,
fixtures and benchmarks are counted but not shown. The rules were tuned on 42 popular repositories.

## Use

### CLI

```sh
npx winproof              # scan the current folder
npx winproof src scripts  # scan some folders or files
npx winproof --fix        # rewrite what can be fixed safely
npx winproof --since main # only the lines changed on this branch
npx winproof --tests      # include tests, fixtures and benchmarks
npx winproof --json       # machine-readable output
```

In a git repository the CLI scans tracked and untracked files that are not
ignored. It skips `node_modules`, build output, vendored code and minified
files. Exit code: `0` nothing found, `1` problems found, `2` error.

### Other AI coding tools

Add a line to `AGENTS.md` or your tool's rules file:

```md
After changing JavaScript, TypeScript or package.json files, run `npx winproof --since main` and fix what it reports.
```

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
    "winproof/no-import-absolute-path": "error",
    "winproof/no-split-path-by-slash": "error",
    "winproof/no-process-env-home": "error",
    "winproof/no-dev-null": "error",
    "winproof/no-posix-shell-command": "error",
    "winproof/no-colon-in-filename": "error",
    "winproof/no-posix-only-path": "error",
    "winproof/no-kill-process-group": "error"
  }
}
```

## Why not just test on Windows?

You should. But most open source projects have no Windows CI, and these bugs
do not fail loudly: a main-module check that is false just exits 0. winproof
finds them by reading the code, on any OS, in seconds. It does not prove that the
rest of your program works on Windows, so add `windows-latest` to your CI as well.

## Found a Windows bug it misses?

[Open an issue](https://github.com/yehonatanshalit/winproof/issues) with the line of code and what happens on
Windows. Real bugs are how the rules get better, and so are false alarms.

## License

MIT
