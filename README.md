# winproof

**Finds Node.js code that breaks on Windows, while you work on a Mac or Linux.**

We checked the command line tools of 200 popular JavaScript and TypeScript projects. **37 of them had a bug that breaks
something for people on Windows** ([how we counted](bench/200-projects.md)). On macOS and Linux the same code works, so nobody
notices. Check your own project, with nothing to set up:

```sh
npx winproof                # reads your code
npx winproof run npm test   # watches your program while it runs
```

```console
$ npx winproof

Code that users run (2)

src/cli.mjs
  4:10  no-spawn-shim-without-shell
    return spawn("npm", ["install"], { cwd: dir, stdio: "inherit" });
    On Windows 'npm' is a .cmd shim, not an executable: spawn() without a shell fails with ENOENT. ...
  11:5  no-file-url-main-guard (fixable)
    if (import.meta.url === `file://${process.argv[1]}`) {
    This main-module check is never true on Windows ...

2 problems in 1 file, 1 fixable with --fix.
```

Bugs it found that are fixed and released:

- **AWS Device Farm action:** on Windows runners it did nothing and still reported success.
  [Fixed in v3.4](https://github.com/aws-actions/aws-devicefarm-mobile-device-testing/releases/tag/v3.4).
- **React Email:** `email start` crashed on Windows with `spawn npx ENOENT`.
  [Fixed in 6.11.24](https://github.com/resend/react-email/pull/4037).

It is a command line tool, an [ESLint and oxlint plugin](#eslint-9-and-later), a [GitHub Action](#in-ci) and a
[Claude Code plugin](#with-claude-code).

## Watch it while it runs

Some problems cannot be seen in the code: the name of a program comes from a setting, a file is named after the time.
`winproof run` starts any command on macOS or Linux, looks at what its Node processes really do, and tells you at once when
a call would fail on Windows:

```console
$ npx winproof run npm test

winproof: src/report.js:31 would fail on Windows
  Windows cannot have a file or folder named 'run-2026-12-20T09:14:02.log': ':' is not allowed in a name.

winproof: src/install.js:12 would fail on Windows
  'npm' is a script here. On Windows it is a .cmd file, and spawn() fails with ENOENT. ...
```

It watches `child_process`, the names of files that are written, symbolic links, sockets, signals to process groups and
`process.getuid()`. Every call is passed on with the same arguments and gives the same result, and the exit code is the one of your command, or 1 when the command
succeeds and problems were found. Before it reports something, it reads the code at that place and stays quiet if there is already a
`process.platform` check around it.

It cannot see code that does not run, or that only runs on Windows. It makes problems visible earlier. It does not
replace a test on Windows.

## Can people on Windows even clone it?

winproof also looks at the names in your git repository, in any language. One file called `aux.ts` or `what?.md`, and
`git clone` on Windows stops with `invalid path`: the checkout fails.

And symbolic links: with the default setting of Git for Windows (`core.symlinks=false`), a link is written as a small text
file that holds the path of its target. If `CLAUDE.md` is a link to `AGENTS.md`, it contains the text `AGENTS.md`, and that
is all your AI agent gets to read. We looked at 130 popular repositories in December 2026: **27 of them keep instructions
or skills for AI agents (CLAUDE.md, AGENTS.md or skills folders) behind such links.** For Claude the fix is one line: write
`@AGENTS.md` in `CLAUDE.md`. A skills folder has to be a real folder.

![A repository is cloned on Windows. CLAUDE.md is a symlink, so it contains only the text "AGENTS.md". winproof reports it, the file is changed to "@AGENTS.md", and winproof finds nothing.](https://raw.githubusercontent.com/yehonatanshalit/winproof/main/docs/media/demo.gif)

## With Claude Code

```
/plugin install winproof --marketplace yehonatanshalit/winproof
```

From then on every JavaScript, TypeScript and `package.json` file that Claude writes is checked right
away, and Claude is told what was found before it goes on. This is a real session, with a request that
says nothing about Windows:

```console
> I work on a Mac. Create setup.mjs: a small script that deletes the dist folder, runs npm install,
  and then loads ./app.config.js and prints its default export.

● Write(setup.mjs)
  ⎿ winproof: this code does not work on Windows (setup.mjs).
    - line 25, no-spawn-shim-without-shell: On Windows 'npm' is a .cmd shim, not an executable ...
```

Claude then fixed the line. (That session used version 0.2. Since 0.3 the message recommends cross-spawn and not a shell,
which would pass the arguments unquoted.)

Only the lines Claude wrote are checked, so an edit in an old file does not start a cleanup.

### Why not just ask the AI?

You can, and it knows these bugs. It does not always think of them. We gave 13 real files with a Windows
bug to OpenAI Codex and asked for a code review:

| Prompt                                                                     | Reviews that mention the Windows bug |
| -------------------------------------------------------------------------- | ------------------------------------ |
| "Review this file for bugs."                                               | 12 of 13                             |
| "**I work on a Mac and our CI runs on Linux.** Review this file for bugs." | 0 of 13                              |

With the second prompt Codex did point at the same line in 7 of the 13 files, for another reason (a space in the path).
Claude Sonnet 5.5 named the Windows bug in 8 of 13. [Prompts, files, every answer and the limits
of this test](bench/README.md). A linter gives the same answer every time, and costs nothing to run on the
whole repository.

## In CI

```yaml
- uses: actions/checkout@v4
- uses: yehonatanshalit/winproof@v0
```

On a pull request it only reports lines that the pull request changes, as annotations on those lines, so you can
add it to an old project without fixing everything first. Runs on Linux runners.

To fail only on what reaches the people who use your project, and not on your own build and release scripts:

```yaml
- uses: yehonatanshalit/winproof@v0
  with:
    users-only: true
```

Your own scripts are `package.json` scripts that do not run on install, and files in folders such as `scripts/`, `tools/`,
`examples/` and `docs/`. The same option on the command line is `--users-only`.

winproof needs no ESLint config and changes none, so it also works next to Biome or any other linter.

## A common bug

```js
if (import.meta.url === `file://${process.argv[1]}`) {
  main();
}
```

On Windows `process.argv[1]` is `C:\proj\cli.js` and `import.meta.url` is
`file:///C:/proj/cli.js`, so this is never true and `main()` never runs. The
program exits 0 with no output. On macOS and Linux it also fails when the path
contains a space or `#`, or when the file is started through a symlink, such as
an npm bin link. GitHub code search returns over 100,000 files with this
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

## Security

Some holes are only there on Windows, and they get past tests and reviews on other systems. In 2026 such holes were fixed in
[Next.js](https://github.com/advisories/GHSA-p293-qw3h-jr36), [Hono](https://github.com/advisories/GHSA-wwfh-h76j-fc44),
[pnpm](https://github.com/advisories/GHSA-6x96-7vc8-cm3p) and
[cross-spawn](https://github.com/advisories/GHSA-ghv9-86vm-4v8m), among others. winproof looks for four patterns that lead to them:

| Rule                                                                     | Catches                                                       | Fix                     |
| ------------------------------------------------------------------------ | ------------------------------------------------------------- | ----------------------- |
| [no-unescaped-shell-args](docs/rules/no-unescaped-shell-args.md)         | `spawn("npm", args, { shell: process.platform === "win32" })` | Reported                |
| [no-powershell-interpolation](docs/rules/no-powershell-interpolation.md) | `` `Expand-Archive '${file}'` ``                              | Reported                |
| [no-slash-only-path-check](docs/rules/no-slash-only-path-check.md)       | `path.relative(root, file).startsWith("../")`                 | Automatic for this form |
| [no-folder-prefix-check](docs/rules/no-folder-prefix-check.md)           | `path.join(root, name).startsWith(root)`, on every system     | Reported                |

**This is not a security audit.** We ran the rules on 28 real vulnerabilities of this kind and they point at 6. Most of the others need an understanding of what the code is for. [All results](bench/security.md), also the misses.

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
| [no-spawn-script-file](docs/rules/no-spawn-script-file.md)                      | `spawn("./bin/cli.js")`, `execFile("./build.sh")`                                                | Reported                |
| [no-unquoted-path-in-command](docs/rules/no-unquoted-path-in-command.md)        | ``execSync(`${process.execPath} build.js`)``, broken by `C:\Program Files`                       | Reported                |
| [no-posix-shell-command](docs/rules/no-posix-shell-command.md)                  | `execSync("rm -rf dist")`, `exec("git log \| tail -1")`, `spawn("open")`, single quotes, `$HOME` | Reported                |
| [no-posix-npm-script](docs/rules/no-posix-shell-command.md#no-posix-npm-script) | `"test": "NODE_ENV=test vitest"` in `package.json`                                               | Reported                |
| [no-colon-in-filename](docs/rules/no-colon-in-filename.md)                      | `` `run-${date.toISOString()}.log` ``                                                            | Reported                |
| [no-posix-only-path](docs/rules/no-posix-only-path.md)                          | `"/tmp/state.json"`, `server.listen("app.sock")`                                                 | Reported                |
| [no-kill-process-group](docs/rules/no-kill-process-group.md)                    | `process.kill(-child.pid)`                                                                       | Reported                |
| [no-native-path-in-glob](docs/rules/no-native-path-in-glob.md)                  | `glob(path.join(dir, "**/*.js"))` finds nothing, without an error                                | Reported                |
| [no-slash-as-absolute-path](docs/rules/no-slash-as-absolute-path.md)            | `file.startsWith("/") ? file : path.join(dir, file)`                                             | Automatic               |
| [no-colon-in-path-list](docs/rules/no-colon-in-path-list.md)                    | `` `${bin}:${process.env.PATH}` ``                                                               | Automatic               |
| [no-native-path-in-code](docs/rules/no-native-path-in-code.md)                  | `` `const dir = "${process.cwd()}";` ``                                                          | Reported                |
| [no-symlink-without-fallback](docs/rules/no-symlink-without-fallback.md)        | `fs.symlinkSync(a, b)` needs administrator rights                                                | Reported                |
| [no-posix-process-api](docs/rules/no-posix-process-api.md)                      | `process.getuid()`                                                                               | Automatic               |
| [portable-file-names](docs/rules/portable-file-names.md)                        | `aux.ts`, `a:b.txt`, `README.md` next to `Readme.md` in git                                      | Reported                |
| [no-tracked-symlink](docs/rules/portable-file-names.md#no-tracked-symlink)      | Symbolic links in git                                                                            | Reported                |

Every kind of failure was reproduced on Windows 11 with Node 24; the page of each rule says how it fails.

winproof tries hard not to cry wolf. Code that a `process.platform` check keeps away from Windows is left alone, also when the
check is in a variable, an early `return`, a lookup table or the only caller of the function. The branch that does run on Windows
is checked. Security problems come first in the
report, then code that your users run, then your own scripts. Problems in tests, fixtures and benchmarks are counted but not
shown. The rules were tuned on 130 popular repositories.

## Use

### CLI

```sh
npx winproof              # scan the current folder
npx winproof src scripts  # scan some folders or files
npx winproof --fix        # rewrite what can be fixed safely
npx winproof --since main # only the lines changed on this branch
npx winproof --users-only # leave out your own scripts and settings
npx winproof --tests      # include tests, fixtures and benchmarks
npx winproof --json       # machine-readable output
npx winproof run npm test # watch a command while it runs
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
    "winproof/no-kill-process-group": "error",
    "winproof/no-native-path-in-glob": "error",
    "winproof/no-slash-as-absolute-path": "error",
    "winproof/no-colon-in-path-list": "error",
    "winproof/no-native-path-in-code": "error",
    "winproof/no-symlink-without-fallback": "error",
    "winproof/no-posix-process-api": "error",
    "winproof/no-unescaped-shell-args": "error",
    "winproof/no-powershell-interpolation": "error",
    "winproof/no-slash-only-path-check": "error",
    "winproof/no-folder-prefix-check": "error"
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
