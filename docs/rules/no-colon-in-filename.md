# no-colon-in-filename

Disallow `toISOString()` in a file name while it still has its colons.

## Why

```js
fs.writeFileSync(path.join(dir, `run-${new Date().toISOString()}.log`), text);
```

The timestamp is `2026-01-31T09:05:07.123Z`, and Windows does not allow `:` in file names.
Creating the file fails with `ENOENT`, creating a folder with `EINVAL`. Reproduced on
Windows 11 with Node 24.

The rule follows the timestamp through string methods. `.slice(0, 10)`, `.split("T")[0]` and
`.replace(/[:.]/g, "-")` are fine. `.replace(":", "-")` is reported, because it only replaces
the first colon.

## Fix

```js
const stamp = new Date().toISOString().replaceAll(":", "-");
```

There is no automatic fix, because the new name would also be used on other systems.
