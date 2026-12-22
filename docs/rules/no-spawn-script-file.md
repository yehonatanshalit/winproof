# no-spawn-script-file

Disallow starting a script file as if it were a program.

## Why

```js
const cli = require.resolve("some-tool/bin/cli.js");
spawn(cli, ["build"]);
```

On macOS and Linux the system reads the first line of the file, `#!/usr/bin/env node`, and starts Node with it. Windows does
not read that line. Reproduced on Windows 11 with Node 24: `spawn EFTYPE` for `.js`, `.mjs`, `.sh` and `.py` files. Older
versions of Node call it `UNKNOWN`, and Python says `[WinError 193] %1 is not a valid Win32 application`.

`shell: true` does not help: cmd.exe opens the program that is registered for `.js` files, which is not Node.

The rule reports `spawn`, `spawnSync`, `execFile` and `execFileSync` when the name of the file ends in `.js`, `.cjs`, `.mjs`,
`.sh`, `.bash`, `.zsh`, `.py`, `.rb` or `.pl`, also through a constant, `path.join()`, `require.resolve()`, or a function in
the same file. `fork()` starts Node by itself and is fine. A script without an extension, such as `bin/run`, cannot be seen
in the code: `winproof run` finds it while the program runs.

## Fix

```js
spawn(process.execPath, [cli, "build"]);
```

`process.execPath` is the Node that runs now. For other languages start the interpreter, such as `python`, with the file as
the first argument.

There is no automatic fix, because it changes the list of arguments.
