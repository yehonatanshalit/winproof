import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { checkPackageScripts } from "../src/package-scripts.js";
import { findPosixShell, splitCommands } from "../src/utils/shell.cjs";

describe("splitCommands", () => {
  it("splits at operators outside quotes", () => {
    assert.deepEqual(splitCommands("a && b || c; d | e & f"), ["a", "b", "c", "d", "e", "f"]);
    assert.deepEqual(splitCommands(`echo "a && b" 2>&1 && c`), [`echo "a && b" 2>&1`, "c"]);
  });
});

describe("findPosixShell", () => {
  const fine = [
    "tsc -p .",
    "rimraf dist && tsc",
    "shx rm -rf dist",
    "cross-env NODE_ENV=test vitest",
    "node --test",
    'eslint "src/**/*.ts"',
    "echo 100%",
    "mkdir dist",
    "npm run rm",
    "node build.js --out=dist",
    "bash -c 'rm -rf $DIR'".replace("'rm -rf $DIR'", '"rm -rf $DIR"'),
    'node -e "const s = `it\'s ok`"',
  ];
  for (const command of fine) it(`accepts ${command}`, () => assert.equal(findPosixShell(command), null));

  const broken = {
    "rm -rf dist": "command",
    "tsc && cp a b": "command",
    "tsc || true": "command",
    "NODE_ENV=test vitest": "assignment",
    "tsc && FOO=1 node x": "assignment",
    "mkdir -p dist/a": "mkdir",
    "./scripts/build.sh": "script",
    "prettier --write 'src/**/*.ts'": "quotes",
    "git tag v$npm_package_version": "variable",
    "docs --rev $(git rev-parse HEAD)": "variable",
  };
  for (const [command, kind] of Object.entries(broken)) {
    it(`rejects ${command}`, () => assert.equal(findPosixShell(command)?.kind, kind));
  }
});

describe("checkPackageScripts", () => {
  it("ignores files without scripts and broken JSON", () => {
    assert.deepEqual(checkPackageScripts("{"), []);
    assert.deepEqual(checkPackageScripts('{"scripts":[]}'), []);
    assert.deepEqual(checkPackageScripts('{"name":"x"}'), []);
  });

  it("finds the name of a script, and not the same text somewhere else", () => {
    const text = [
      "{",
      '  "description": "scripts: \\"build\\" { and [",',
      '  "wireit": { "scripts": { "build": "x" } },',
      '  "scripts": {',
      '    "pretest": "build",',
      '    "build": "rm -rf dist"',
      "  }",
      "}",
    ];
    for (const end of ["\n", "\r\n"]) {
      const [problem, ...rest] = checkPackageScripts(text.join(end));
      assert.equal(rest.length, 0);
      assert.deepEqual([problem.name, problem.line, problem.column], ["build", 6, 5]);
    }
    const [inOneLine] = checkPackageScripts('{"scripts":{"a":"b","b":"cp x y"}}');
    assert.deepEqual([inOneLine.line, inOneLine.column], [1, 21]);
  });
});
