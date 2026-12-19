# no-spawn-shim-without-shell

Disallow spawning `npm`, `npx` and other `.cmd` shims without a shell.

## Why

```js
import { spawn } from "node:child_process";

spawn("npm", ["install"]);
```

On Windows, `npm`, `npx`, `pnpm`, `yarn` and most tools installed from npm are
`.cmd` batch files, not executables. `spawn`, `spawnSync`, `execFile` and
`execFileSync` do not look for `.cmd` files, so the call fails with `ENOENT`.
Spawning `npm.cmd` directly does not work either: since Node 18.20.2 and 20.12.2
(the fix for CVE-2024-27980) Node refuses to run `.cmd` and `.bat` files without
a shell and throws `EINVAL`. Reproduced on Windows 11 with Node 24.

The files in `node_modules/.bin` have the same problem: `spawn("node_modules/.bin/vite")` finds a POSIX
script there and fails with `ENOENT`.

The rule also follows the command through a function in the same file:

```js
function run(command, args) {
  return spawnSync(command, args, { stdio: "inherit" });
}
run("npm", ["publish"]); // reported here
```

The rule only reports calls it can trace to `child_process` (named, default,
namespace import or `require`), with a literal command name. It stays quiet when
the options object sets `shell`, or when the options come from a variable it cannot
read.

## Fix

Use [cross-spawn](https://www.npmjs.com/package/cross-spawn) 7.1.1 or later, which finds and runs
shims and escapes their arguments. Earlier versions have
[known holes](https://github.com/advisories/GHSA-ghv9-86vm-4v8m).

```js
import spawn from "cross-spawn";

spawn("npm", ["install"]);
```

`shell: true` also starts them, but Node then puts the arguments into the command without quoting them. Only use it
when all of them are fixed text: see [no-unescaped-shell-args](no-unescaped-shell-args.md).

There is no automatic fix, because both choices change how arguments are passed.

## Options

```js
"winproof/no-spawn-shim-without-shell": ["error", { "commands": ["turbo", "tsx"] }]
```

`commands` adds more names to the default list
(`npm`, `npx`, `pnpm`, `pnpx`, `yarn`, `yarnpkg`, `corepack`). Names ending in
`.cmd` or `.bat` are always reported.
