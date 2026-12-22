const typescriptParser = require("@typescript-eslint/parser");
const prettier = require("eslint-config-prettier");

module.exports = [
  {
    ignores: [
      "dist/**",
      ".expo/**",
      "node_modules/**",
      "web-build/**",
      "coverage/**",
      "android/**",
      "ios/**",
    ],
  },
  {
    files: ["**/*.ts", "**/*.tsx"],
    languageOptions: {
      parser: typescriptParser,
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    rules: { "no-debugger": "error", "no-unreachable": "error" },
  },
  {
    files: ["**/*.js", "**/*.cjs", "**/*.mjs"],
    rules: {
      "no-unused-vars": "warn",
    },
  },
  prettier,
];
