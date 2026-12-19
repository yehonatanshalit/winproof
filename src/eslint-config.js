import plugin from "./index.js";

/** The ESLint configuration for a scan. It takes no account of the project's own. */
export async function eslintConfig({ sourceType, typescript }) {
  const jsx = { ecmaFeatures: { jsx: true } };
  const config = [
    {
      files: ["**/*.{js,mjs,cjs,jsx,ts,mts,cts,tsx}"],
      plugins: { winproof: plugin },
      rules: plugin.configs.recommended.rules,
      linterOptions: { reportUnusedDisableDirectives: "off" },
    },
    {
      files: ["**/*.{js,mjs,cjs,jsx}"],
      languageOptions: { ecmaVersion: "latest", sourceType, parserOptions: jsx },
    },
  ];
  if (typescript) {
    const parser = (await import("@typescript-eslint/parser")).default;
    config.push(
      { files: ["**/*.{ts,mts,cts}"], languageOptions: { parser, sourceType } },
      { files: ["**/*.tsx"], languageOptions: { parser, parserOptions: jsx } },
    );
  }
  return config;
}
