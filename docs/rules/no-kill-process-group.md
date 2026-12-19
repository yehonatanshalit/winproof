# no-kill-process-group

Disallow `process.kill(-pid)`.

## Why

```js
const child = spawn("npm", ["run", "dev"], { detached: true });
process.kill(-child.pid, "SIGTERM");
```

A negative pid means "this process group" on POSIX systems. Windows has no such groups:
the call throws `ESRCH`, and the server it should have stopped keeps running and keeps its port.
Reproduced on Windows 11 with Node 24.

The rule stays quiet when the `catch` block ends the process in another way.

## Fix

```js
if (process.platform === "win32") {
  spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"]);
} else {
  process.kill(-child.pid, "SIGTERM");
}
```

Or use a package such as `tree-kill`.
