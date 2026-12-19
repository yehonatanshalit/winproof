Line 1 is the shebang line.

- Line 58: The deadline is set once at startup (line 54) and shared by both wait phases, so a long wait for the live check can leave the install check with little or no time before it throws.
- Line 95: `moveDistTags` has no error handling, so one transient `npm view` or `dist-tag` failure aborts the loop partway through. Some packages get promoted and others don't, and nothing retries.
- Line 101: If `current` has no entry in the publish-time map, `publishTime` returns `''`, and `'' > publishedAt` is false, so the tag gets overwritten with the older version.
- Line 98: If `publishedAt` is `''`, the newer-version guard is skipped entirely. That decision rests on a single read of the time map, which is cached (lines 126-127) and never refreshed.
- Line 34: The JSON input isn't validated. An empty `packages` list makes the script print "Done." without promoting anything.
- Line 49: `isLive` catches every error, including auth and bad-name errors, and treats them as "not live yet," so a permanent failure looks like registry lag and burns the full 5-hour timeout.
- Line 86: `canInstall` has the same catch-all problem. Any install failure is retried until the deadline, with no distinction between transient and permanent errors.
- Line 95 and line 127: If `npm view` prints nothing (for example, no dist-tags), `JSON.parse` throws an unhelpful SyntaxError.
- Line 61: `waitFor` checks the deadline before sleeping, not after, so the final sleep can overshoot the deadline by up to 60 seconds.
- Line 23: The usage text says `promote_npm_packages.js`, but the file is `playwright-promote-npm-packages.js`.
- Line 42: `execFileSync('npm', ...)` fails on Windows because npm is `npm.cmd` there. This doesn't affect your Mac or Linux setup.
