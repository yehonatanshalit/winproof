# Changelog

## 0.4.4

- The Claude Code plugin ran winproof 0.3.1. It now runs the version it is released with, so the new rules and the fewer false
  alarms since then also reach Claude.
- README: a shorter start, and [how the 200 projects were checked](bench/200-projects.md).

## 0.4.3

- `no-native-path-in-code` checks every string in generated code, not only imports: ``writeFileSync("config.mjs",
`const dir = '${process.cwd()}';`)`` gives `'C:\new\app'` on Windows, where `\n` is a line break. It also finds a parameter
  such as `outputDir` when the text is written to a source file or run.

## 0.4.2

- New option `--users-only`: leaves out your own scripts and settings, so that only problems in what the people who use your
  project run are reported and decide the exit code. `--fix` leaves those files alone too. The GitHub Action has it as
  `users-only: true`.
- An install script in `examples/package.json`, `docs/package.json` and similar folders is listed under your own scripts.
- Scanning a folder elsewhere, such as `winproof ../tools/app`, no longer lists all its code under your own scripts.

## 0.4.1

Fewer false alarms. This version was compared with 0.4.0 on 200 popular open source projects: it reports 21% less in the
code that users run, and none of the bugs that were confirmed by hand in these projects is missing.

No longer reported:

- `no-dev-null`: a redirect in a branch that does not run on Windows, and `/dev/null` as "no file" in the header of a patch.
- `no-posix-shell-command`: programs that only macOS or only Linux has, such as `codesign` and `systemctl`, and commands
  that read `/proc`.
- `no-process-env-home`: `process.env.HOME?.trim() || fallback`, and `{ HOME: process.env.HOME }` for another program.
- `no-url-pathname-as-path`: code that only looks at the extension, such as `url.pathname.endsWith(".ts")`.
- `no-spawn-shim-without-shell`: a call in `try` when `catch` runs the command again with `exec()`.
- `no-split-path-by-slash`: `path.dirname(file).split("/")` when nothing is known about `file`, because `dirname()` keeps
  its separators.
- `no-colon-in-filename`: `link.download = ...`, where the browser replaces the colons.
- `no-posix-only-path`: a folder in `/tmp` with the number of the user (`process.getuid()`) in its name.
- All rules for code that only runs on some systems: `isMacintosh` and `isOSX` are understood, and so is a class with a
  method that throws on Windows.

Files such as `__fixtures__/x.js`, `x.fixture.ts`, `x.scenarios.ts` and `e2e_tests/x.ts` count as tests, and the folder
`tooling` as your own scripts.

## 0.4.0

New rules:

- **`no-spawn-script-file`**: `spawn("./bin/cli.js")` and `execFile("./build.sh")`. Windows does not read the `#!` line, so
  they fail with `EFTYPE`. `winproof run` also finds scripts without an extension.
- **`no-unquoted-path-in-command`**: ``execSync(`${process.execPath} build.js`)`` is split at the space of
  `C:\Program Files\nodejs`. Also `spawn(process.execPath, args, { shell: true })`.

Finds more:

- The branch that runs **on** Windows is checked now: `if (process.platform === "win32") spawn("npm")` is wrong exactly
  there. Before, any check of the platform kept the code around it out of the report.
- `no-colon-in-path-list`: new lists, such as `process.env.PATH = [a, b].join(":")` and `env: { NODE_PATH: ... }`.
- `no-split-path-by-slash`: `process.env.NODE_PATH.split(":")`.
- `no-native-path-in-glob`: the `ignore` option, `patterns` of tinyglobby, and `windowsPathsNoEscape: false`. It no longer
  reports `fg.convertPathToPattern(path.join(...))`, nor ``glob(`${process.cwd()}/src/*.js`)``, which the package glob
  understands.
- `no-file-url-main-guard`: `process.argv[1]` and the URL in constants.

The report:

- Every script in `package.json` that fails has its own line and reason, and not only the first one. They are listed under
  your own scripts, except `preinstall`, `install` and `postinstall`, which run for your users.
- The same rule can be explained more than once, when the reasons differ.
- `--json` has `messageId`, and `script` for a script in `package.json`.

## 0.3.3

`--fix` is safer. These fixes could change what a program does:

- `no-file-url-main-guard` could call another function of the file instead of its own helper, when that function
  mentioned `import.meta.url` and `realpathSync(process.argv[1])`. It now only uses exactly the helper it wrote.
- `no-import-absolute-path` put a query inside the path: `import(path.resolve(file) + "?v=1")` then looked for a file
  with `%3Fv=1` in its name. The query now stays outside, and when it is not clear where the path ends there is no fix.
  `import(path.join("pkg", "plugin.js"))` has its own message and no fix, because it can name a file in a package.
- `no-colon-in-path-list` replaced only one `:` in a list with several, and one in a text such as
  `` `PATH:${process.env.PATH}` ``.
- Files for one other system, such as `open.linux.js`, were left out of the report but still rewritten.

Also:

- Code in a function such as `machineInfo` or `createHmac` was skipped, because of the "mac" in its name.
- `import(require.resolve("node:fs"))` is no longer reported.

## 0.3.2

- `no-dev-null` no longer reports `/dev/null` as the value of a `GIT_*` variable, such as `GIT_CONFIG_GLOBAL` or
  `GIT_GRAFT_FILE`. Git reads it, and Git for Windows understands it. (Found on Cline.)

## 0.3.1

- Fixed: in a repository without JavaScript or TypeScript files, the problems with file names and links were found but
  not shown (and the exit code was 1).
- A link to the instructions for AI agents is listed with your own scripts and settings, and the message names the
  setting of Git for Windows that causes it (`core.symlinks=false`).

## 0.3.0

- **`winproof run <command>`** watches a program while it runs, on any system, and reports calls that would fail on Windows.
- **Security rules**, for holes that are often only there on Windows: `no-unescaped-shell-args`,
  `no-powershell-interpolation`, `no-slash-only-path-check`, `no-folder-prefix-check`.
- **Names in the git repository**: `portable-file-names` finds files that break `git clone` on Windows, and
  `no-tracked-symlink` finds links that become text files there, such as a `CLAUDE.md` that links to `AGENTS.md`.
- Six more rules: `no-native-path-in-glob`, `no-native-path-in-code`, `no-slash-as-absolute-path`, `no-colon-in-path-list`,
  `no-symlink-without-fallback`, `no-posix-process-api`.
- The report shows security first, then code that users run, then your own scripts, and explains each rule once.
- **Changed advice:** the message about `npm` and other `.cmd` files no longer suggests `shell: true`. With a shell Node does not
  quote the arguments, which can be a command injection. It also names the version of cross-spawn that is safe (7.1.1).
- Functions wrapped in `promisify()` are followed, and so is the code that TypeScript makes of imports.
- Fixed: `--fix --since` also rewrote lines that were not changed.
- `--json` has three new fields: `code`, `security` and `developer` (a script or setting, not something users run).

## 0.2.1

- Much faster on large projects: files in which no rule can find anything are no longer parsed, and the
  rest is checked by several workers. Backstage (8,000 files) went from 23 to 4 seconds, and Qwen Code
  (17,000 files) from 184 to 42. The results are the same.
- In a folder that is not a git repository, every `package.json` is checked, not only the first one, and the
  number of checked files is right.

## 0.2.0

- **Claude Code plugin**: checks each file right after Claude writes it, and has Claude fix what is found.
  `winproof hook` is the command behind it.
- **GitHub Action**: `uses: yehonatanshalit/winproof@v0`, with annotations on the changed lines of a pull request.
- `--since <ref>` only reports lines changed since the branch left `<ref>`.
- Seven new checks: `no-import-absolute-path`, `no-split-path-by-slash`, `no-posix-shell-command`,
  `no-colon-in-filename`, `no-posix-only-path`, `no-kill-process-group`, and the scripts in `package.json`
  (`no-posix-npm-script`).
- `no-spawn-shim-without-shell` follows commands through helper functions, and reports files in
  `node_modules/.bin` and names such as `` `npm${isWindows ? ".cmd" : ""}` ``.
- Problems in tests, fixtures and benchmarks are counted but no longer shown. Use `--tests` to see them.
- Fewer false alarms: platform checks kept in variables, early returns, lookup tables and callers are understood,
  `process.env.HOME` next to `USERPROFILE` or `homedir()` is fine, and so is `/dev/null` as an argument for git.
- Fixed: files outside the current folder were skipped without a message.

## 0.1.0

First release.
