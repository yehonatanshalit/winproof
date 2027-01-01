---
name: windows-check
description: Find and fix Node.js code that breaks on Windows. Use when the user asks whether a JavaScript or TypeScript project works on Windows, reports that a CLI, script or MCP server does nothing or fails on Windows, or wants cross-platform support.
---

# Check a Node.js project for Windows problems

1. Run `npx --yes winproof --json` in the project root. Exit code 1 means problems were found.
   Add `--since main` to look only at the lines changed on this branch, and `--users-only` to leave out
   the project's own scripts.
2. Show the user what was found, grouped by rule, before changing anything. Say which findings
   affect people who use the project, and which only affect its own developers (build and
   release scripts).
3. With the user's agreement run `npx --yes winproof --fix`. Review the diff.
4. Fix the rest by hand. The message of each finding names the replacement, and
   `https://github.com/yehonatanshalit/winproof/blob/main/docs/rules/<rule>.md` explains why it fails.
   - Do not silence a spawn problem with a bare `shell: true` when an argument can contain spaces or
     user input: Node joins the arguments without quoting them. Prefer the cross-spawn package.
   - Code that is meant for one system only belongs behind a `process.platform` check.
5. Run winproof again, then the project's tests.

winproof reads code. It does not prove that the rest of the program works on Windows, so do not
claim that it does: suggest `windows-latest` in the CI matrix for that.
