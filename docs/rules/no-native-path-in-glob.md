# no-native-path-in-glob

Disallow native paths in glob patterns.

## Why

```js
const files = await glob(path.join(dir, "**/*.js"));
```

On Windows the pattern becomes `C:\app\**\*.js`. In the patterns of glob, fast-glob, globby and tinyglobby `\` escapes the next
character, so it matches nothing. There is no error: the list is empty. Reproduced on Windows 11 with the latest version of
each. (The package glob accepts an absolute folder before the first `/`, as in `` `${process.cwd()}/*.js` ``. The others do
not.) `fs.glob()` of Node accepts both and is not reported.

The same goes for `ignore: [path.join("dist", "**")]`: it ignores nothing, so you get more files than you asked for.

## Fix

```js
const files = await glob("**/*.js", { cwd: dir, absolute: true });
```

`glob` also has the option `windowsPathsNoEscape: true`, and fast-glob has `convertPathToPattern(dir)`.
