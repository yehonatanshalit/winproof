# no-symlink-without-fallback

Disallow symbolic links that need administrator rights on Windows.

## Why

```js
fs.symlinkSync(target, link);
```

On Windows this throws `EPERM`, unless the program runs as administrator or the user turned on Developer Mode. It works on the
computers of most developers and on CI, and fails for users.

## Fix

- A folder: `fs.symlinkSync(path.resolve(target), link, "junction")`. A junction needs no rights, and the type is ignored on
  other systems.
- A file: copy it when linking fails. Code in a `try` block or with `.catch()` is not reported.
