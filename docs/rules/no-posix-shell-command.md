# no-posix-shell-command

Disallow running commands and shell syntax that only exist on POSIX systems.

## Why

`exec()` and `execSync()` run the command with `cmd.exe` on Windows. Reproduced on Windows 11,
with Git for Windows installed in its default setup:

| Code                                    | On Windows                                                  |
| --------------------------------------- | ----------------------------------------------------------- |
| `execSync("rm -rf dist")`               | `'rm' is not recognized as an internal or external command` |
| `execSync("git log \| tail -1")`        | the same for `tail`, and the output of `git log` is lost    |
| `execSync("NODE_ENV=test node x.js")`   | `'NODE_ENV' is not recognized...`                           |
| `execSync("mkdir -p a/b")`              | `The syntax of the command is incorrect.`                   |
| `execSync("git commit -m 'two words'")` | the message is `'two`, and `words'` is taken as a file name |
| `execSync("node -e 'run()'")`           | exit code 0, and nothing runs                               |
| `execSync("echo $HOME")`                | prints `$HOME`                                              |
| `spawn("open", [url])`                  | `ENOENT`                                                    |
| `spawnSync("which", ["git"])`           | `ENOENT`                                                    |

These are often inside `try { ... } catch { return null }`, so the program does not fail: it says
that git is not installed, or that there is no version.

Programs started from Git Bash find more of these commands, which is why the author of a project may
not see the problem on their own Windows machine.

Code in a branch for another platform is left alone, and so are calls with `shell: "/bin/bash"`.

## Fix

Use Node's own functions: `fs.rmSync(dir, { recursive: true, force: true })`,
`fs.cpSync()`, `fs.mkdirSync(dir, { recursive: true })`. Pass variables in the `env` option, and
use `execFile("git", ["commit", "-m", message])` instead of quoting. For the rest, add a branch for
`process.platform === "win32"`.

# no-posix-npm-script

The same check for the scripts in `package.json`, which npm runs with `cmd.exe` on Windows. It is part
of the CLI, not of the ESLint plugin. Each script that fails is
reported with its own line and reason. `preinstall`, `install` and `postinstall` also run for the people who install the
package, so they are listed under the code that users run.

```json
{
  "scripts": {
    "clean": "rm -rf dist",
    "test": "NODE_ENV=test vitest",
    "format": "prettier --write 'src/**/*.ts'"
  }
}
```

Use `rimraf` or `shx`, `cross-env`, and escaped double quotes.
