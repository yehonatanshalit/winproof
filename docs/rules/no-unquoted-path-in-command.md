# no-unquoted-path-in-command

Disallow paths without quotes in a command for the shell.

## Why

```js
execSync(`${process.execPath} ${script} --build`);
```

The shell splits a command at its spaces. On Windows Node is installed in `C:\Program Files\nodejs`, so this fails for almost
everybody:

```
'C:\Program' is not recognized as an internal or external command
```

Folders of users often have a space as well: `C:\Users\First Last\project`. On macOS and Linux the same code fails only when
the project is in a folder with a space. Reproduced on Windows 11 with Node 24.

`spawn(process.execPath, args, { shell: true })` has the same problem, because Node does not add quotes.

The rule reports paths that surely are absolute: `process.execPath`, `process.cwd()`, `__dirname`, `import.meta.dirname`,
`fileURLToPath()`, `path.resolve()`, and `path.join()` with one of these. It accepts a path inside quotes, one that goes
through a function such as `JSON.stringify()` or `quote()`, and `cd ${path}`, which cmd.exe understands.

## Fix

```js
execFileSync(process.execPath, [script, "--build"]);
```

Without a shell there is nothing to quote. If the command needs one, for a pipe for example, put double quotes around the
path: `` `"${process.execPath}" "${script}" | tool` ``. cmd.exe does not know single quotes.
