# no-native-path-in-code

Disallow native paths in the strings of generated code.

## Why

```js
writeFileSync("next.config.mjs", `const dir = '${process.cwd()}';`);
```

On Windows the file gets `const dir = 'C:\new\app';`. In JavaScript `\n` is a line break and `\a` is `a`, so the code works with a
path that does not exist. The same happens to a path that somebody types: `--dir .\src\emails` becomes `.srcemails`.

```js
writeFileSync("entry.js", `import app from "${path.resolve("app.js")}";`);
```

Here the import fails, and even with `\\`, `import` does not accept `C:\...`.

## Fix

Let `JSON.stringify()` write the quotes. It also helps with a `'` in the name of a folder.

```js
writeFileSync("next.config.mjs", `const dir = ${JSON.stringify(process.cwd())};`);
```

For an import:

```js
writeFileSync("entry.js", `import app from ${JSON.stringify(pathToFileURL(file).href)};`);
```

For a relative path: `path.relative(from, file).split(path.sep).join("/")`, with `./` in front.

## What it reports

A path from `process.cwd()`, `__dirname`, `path.join()` and similar calls, between quotes in a text that is written to a
JavaScript or TypeScript file, run with `eval()`, `new Function()` or `node -e`, or has a line such as `const x =`.

A parameter is reported when its name says that it is a path, such as `outputDir`, and the text is surely written or run as code.
