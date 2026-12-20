# portable-file-names

Finds file names in the git repository that Windows cannot have. Works for a repository in any language.

## Why

- `aux.ts`, `con/index.js`, `nul`: device names, with any extension. `what?.md`, `a:b.txt`: characters that are not allowed.
  `foo.`: a dot at the end. With one such file, `git clone` on Windows ends with `error: invalid path` and
  `unable to checkout working tree`: **the folder is empty**.
- `Readme.md` next to `README.md`: only one of them is written, on macOS too.

# no-tracked-symlink

Finds symbolic links in the repository.

With its default setting (`core.symlinks=false`), Git for Windows writes a link as a text file with the path of its target. If
`CLAUDE.md` is a link to `AGENTS.md`, then on Windows `CLAUDE.md` is a file with nine characters in it, `AGENTS.md`, and that is
all the agent reads. Write `@AGENTS.md` in `CLAUDE.md` to include the other file. A linked skills folder has to become a real folder.
