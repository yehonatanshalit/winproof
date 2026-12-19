# no-powershell-interpolation

Disallow putting unknown text into a PowerShell command. **Security.**

## Why

```js
execFile("powershell", ["-Command", `Expand-Archive -Path '${file}' -DestinationPath '${folder}'`]);
```

`execFile` protects against the shell, but PowerShell itself reads the text as code. A `'` in `file` ends the string, and
what follows runs. A user called O'Brien is enough to break it, because the name is in the path of every temporary file.
PowerShell also accepts the curly quotes `‘ ’` in place of `'`, which is how an
[earlier fix in systeminformation](https://github.com/advisories/GHSA-3f7j-7jwc-fxfj) was passed by.

Values whose name says that they are a number (`pid`, `port`...) are not reported.

## Fix

Keep the script fixed and pass the values in the environment:

```js
execFile("powershell", ["-NoProfile", "-Command", "Expand-Archive -LiteralPath $env:FILE -DestinationPath $env:TO"], {
  env: { ...process.env, FILE: file, TO: folder },
});
```
