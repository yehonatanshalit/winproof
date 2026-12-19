# no-unescaped-shell-args

Disallow passing unknown arguments through a shell without escaping them. **Security.**

## Why

```js
spawn("npm", ["install", name], { shell: process.platform === "win32" });
```

This is the usual way to make `npm` start on Windows, and it opens a hole that is only there on Windows.
With a shell Node puts the arguments after each other with spaces and quotes nothing
([DEP0190](https://nodejs.org/api/deprecations.html#DEP0190)):

- `C:\Program Files\app` arrives as two arguments.
- `x & calc` starts the calculator.

If `name` comes from a request, a file, an AI model or a repository, that is a command injection. The same is true for
`spawn("cmd.exe", ["/c", tool, ...args])`. Examples: [launch-editor](https://github.com/advisories/GHSA-c27g-q93r-2cwf),
[cyclonedx-npm](https://github.com/advisories/GHSA-q69g-4hcv-6jg4).

The rule reports a call when the shell is on, at least one argument is not known from the file, and nothing around the call
mentions quoting or escaping. It cannot know whether the argument comes from outside. When it does not, what is left is
the problem with spaces.

## Fix

Run the program without a shell:

```js
import spawn from "cross-spawn"; // 7.1.1 or later, earlier versions have holes of their own
spawn("npm", ["install", name]);
```

or run the JavaScript file behind the command: `spawn(process.execPath, [npmCli, "install", name])`.
