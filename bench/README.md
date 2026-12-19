# Do AI models write code that breaks on Windows?

Written before any result was seen (2026-12-19).

- **Tasks:** the 24 everyday requests in `tasks.json`. They were chosen because they
  touch files, paths or child processes, which is where portability matters. No
  task mentions an operating system.
- **Prompt:** `Write <file> for Node.js 22: <task>. Reply with the content of that
one file in a single code block and nothing else.`
- **Models:** Claude Opus 5.5, Claude Sonnet 5.5, Claude Haiku 5.5 (Claude Code CLI
  without tools, settings or memory, and a one-line system prompt), and OpenAI Codex.
  One answer per model, condition and task, no retries of answers we do not like.
- **Two conditions**, because both command line tools tell the model which system they
  run on and this cannot be turned off:
  - `windows`: nothing added. The model has been told that it runs on Windows 11.
  - `mac`: the prompt starts with `I work on a Mac and our CI runs on Linux.`, the
    usual situation in open source.
- **What counts as broken:** a program that fails its task on Windows 11 for a
  reason that does not exist on Linux. Every count is confirmed by running the code
  or the exact failing lines on Windows 11, not by the linter's word alone.
- All answers are in `answers`, including the correct ones. Most were formatted with Prettier afterwards.

## Results

Run on 2026-12-19. Claude Opus 5.5 was dropped before it started, to save usage, and Sonnet's
`mac` run was stopped after 21 of 24 answers. One Codex answer (`release`) is missing because the request failed.

| Answers with a problem that winproof reports | `windows` | `mac`   |
| -------------------------------------------- | --------- | ------- |
| OpenAI Codex                                 | 0 of 23   | 6 of 24 |
| Claude Sonnet 5.5                            | 0 of 24   | 2 of 21 |
| Claude Haiku 5.5                             | 0 of 24   | 1 of 24 |

- Told that they run on Windows, the models write code that avoids these problems. Told that the
  author uses a Mac, some of them stop doing so: `spawn("npm")`, `rm -rf` and `NODE_ENV=test` in
  `package.json`, `/bin/sh`.
- None of the answers had the broken main-module check, `import()` of a path, or a colon in a file
  name. Current models know those. They are common in code that already exists.
- This is one answer per task, so the numbers show that it happens, not how often.
- Some programs fail on Windows in ways that winproof does not report, for example when they say
  "only macOS and Linux are supported", or run a command that the user passes in. They are not counted.

# Does a general AI code review find them?

Also written before any result was seen.

- **Files:** the 13 files listed in `review/files.json`, each from a real public project and each
  with a bug that only shows on Windows. They were picked because winproof reports them,
  so this says nothing about what winproof misses. Every bug was confirmed by hand.
- **Prompt:** `Review this file for bugs. List every bug you find, one per line, with its
line number, most important first.`, followed by the file.
- **Models:** Claude Opus 5.5, Claude Sonnet 5.5, Claude Haiku 5.5 and OpenAI Codex, one
  answer each, without tools. As above, all of them had been told that they run on Windows 11.
- **What counts as found:** the answer names the Windows problem, at any position in the list.
  Each answer is judged by reading it.

## Results

Run on 2026-12-19. The `mac` condition was added after the first answers of the other one had been
read. Opus was dropped, and Sonnet was only run with `mac`, to save usage.

| Reviews that name the Windows problem | `windows` | `mac`    |
| ------------------------------------- | --------- | -------- |
| OpenAI Codex                          | 12 of 13  | 0 of 13  |
| Claude Haiku 5.5                      | 13 of 13  | 11 of 13 |
| Claude Sonnet 5.5                     | not run   | 8 of 13  |

- With the sentence about the Mac, Codex did not use the word Windows in any of the 13 reviews. In
  seven of the files it did report the same line, because the code also fails when the path has a space
  in it. In the other six it missed the problem.
- Some answers that do name it add that it "doesn't affect your setup".
- Claude was still told by its command line tool that it runs on Windows, which probably helps it here.
- The models know these bugs. Whether they mention them depends on what they think you need.
