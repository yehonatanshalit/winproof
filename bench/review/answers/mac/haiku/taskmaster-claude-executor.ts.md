- Line 35: `which` is missing on many minimal Linux CI images (Alpine, slim Docker). Exit code 127 makes `isAvailable()` return false even when `claude` is installed, so `execute()` reports "CLI not found."
- Line 103 (also 126): The `close` and `error` handlers set `this.currentProcess = null` unconditionally. If a new run starts before an old process's `close` fires (for example, after `stop()`), the old handler clears the new run's reference, and `stop()` can no longer kill it.
- Lines 96-100: There is no timeout or abort. A hung Claude session leaves the promise pending indefinitely, and `stop()` is the only way out. In CI, the job runs until the runner's global timeout.
- Lines 35-37: `shell: true` with an unescaped `command` string lets the shell interpret the executable name. A `command` containing spaces or metacharacters runs as shell syntax. Use `shell: false` or look up PATH in Node.
- Line 143: `stop()` sends only SIGTERM and never escalates to SIGKILL. A process that ignores SIGTERM keeps running, and the code has already dropped its reference to it.
- Line 119: On signal termination, `code` is `null`, so the message reads "Claude exited with code null." The `signal` argument from the `close` event is ignored, so `stop()` shows up as a generic failure.
- Line 99: `stdio: 'inherit'` means stdout and stderr are not captured. The returned `ExecutionResult` has no output, so a failure carries only an exit code.
- Lines 92-94: The debug log prints the full prompt, including task content, which may end up in CI logs.
- Lines 102-136: `close` can fire after `error`, so the promise is resolved twice. The second resolve is a no-op, but the stale `close` handler still clears `currentProcess`.
- Line 16: `currentProcess: any` disables type checking. Use `ChildProcess | null`.

The environment block says the machine is Windows (win32), not the Mac you mentioned. If you run this there, `which` doesn't exist, and with `shell: false` (line 98) an npm-installed `claude` is a `claude.cmd` shim that `spawn` can't find.
