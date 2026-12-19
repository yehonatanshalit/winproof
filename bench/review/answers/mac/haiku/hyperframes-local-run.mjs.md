1. Line 63: `exec(fill(model.invoke, vars))` runs with `shell: true` (line 26), and `fill` (line 30) inserts `vars` unquoted. A path like `/Users/me/My Videos/clip.mp4` splits into several arguments, and a value containing `;` or `$(...)` runs as shell syntax.
2. Lines 65-69: a tool that is installed but fails at runtime returns `recommend: "install"` with the install command, which misdirects the user.
3. Line 30: `fill` replaces missing placeholders with an empty string, so a template with an unset var runs a malformed command without any error.
4. Line 74: success is returned as soon as `exec` exits without throwing. Nothing checks that the output file exists, and `out: vars.out` is returned even when `vars.out` is undefined.
5. Line 22: `command -v` through `execFileSync` only works where a POSIX shell is available. On Windows it always throws, so every tier is reported as not installed. `bin` is also interpolated unquoted into the shell command.
6. Line 26: the 600000 ms timeout kills only the `sh` wrapper. The tool process can keep running, and the timeout failure demotes to a lower tier, which then starts a second run.
7. Line 49: `model.invoke.split(/\s+/)[0]` yields `""` for an invoke string with leading whitespace, and yields a `{placeholder}` token if the template starts with a variable. Either way the tool is reported as not installed.
8. Line 58: if `model.sizeMB` is undefined, the reason string reads `~NaNGB`.
9. Lines 34-36: the defaults call `probeSpecs()`, the real `which`, and the real `exec`. Any test that doesn't inject these depends on the runner's hardware and PATH, so Linux CI and your Mac can select different tiers.
