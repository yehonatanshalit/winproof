import { after, describe, it } from "node:test";
import { RuleTester } from "eslint";
import tsParser from "@typescript-eslint/parser";

RuleTester.describe = describe;
RuleTester.it = it;
RuleTester.itOnly = it.only;
RuleTester.afterAll = after;

export const esm = new RuleTester({
  languageOptions: { ecmaVersion: "latest", sourceType: "module" },
});

export const cjs = new RuleTester({
  languageOptions: { ecmaVersion: "latest", sourceType: "commonjs" },
});

export const ts = new RuleTester({
  languageOptions: { parser: tsParser, ecmaVersion: "latest", sourceType: "module" },
});
