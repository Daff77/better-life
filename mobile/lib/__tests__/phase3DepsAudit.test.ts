import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const MOBILE_ROOT = path.resolve(__dirname, "../..");

function collectSourceFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (
        entry.name === "node_modules" ||
        entry.name === ".git" ||
        entry.name === ".expo" ||
        entry.name === "dist" ||
        entry.name === "web-build" ||
        entry.name === "__tests__"
      ) {
        continue;
      }
      results.push(...collectSourceFiles(path.join(dir, entry.name)));
    } else if (/\.(ts|tsx|js|jsx|cjs|mjs)$/.test(entry.name)) {
      results.push(path.join(dir, entry.name));
    }
  }
  return results;
}

describe("Phase 3 Dependency & Build Config Audit", () => {
  it("1. Keeps package.json and package-lock.json aligned (lockfileVersion 3), retains required deps/overrides, and removes unused expo-auth-session", () => {
    const pkg = JSON.parse(
      fs.readFileSync(path.join(MOBILE_ROOT, "package.json"), "utf8")
    );
    const lock = JSON.parse(
      fs.readFileSync(path.join(MOBILE_ROOT, "package-lock.json"), "utf8")
    );

    assert.equal(lock.lockfileVersion, 3);
    assert.equal(pkg.dependencies["expo-auth-session"], undefined);
    assert.equal(lock.packages[""]?.dependencies?.["expo-auth-session"], undefined);
    assert.equal(lock.packages["node_modules/expo-auth-session"], undefined);

    const requiredDeps = [
      "@better-life/shared",
      "@react-native-google-signin/google-signin",
      "@tanstack/react-query",
      "expo",
      "expo-constants",
      "expo-crypto",
      "expo-dev-client",
      "expo-linking",
      "expo-notifications",
      "expo-router",
      "expo-secure-store",
      "expo-sensors",
      "expo-splash-screen",
      "expo-sqlite",
      "expo-web-browser",
      "nativewind",
      "react",
      "react-dom",
      "react-native",
      "react-native-gesture-handler",
      "react-native-health-connect",
      "react-native-reanimated",
      "react-native-screens",
      "react-native-svg-transformer",
      "react-native-web",
      "react-native-worklets",
      "tailwindcss",
      "zod",
      "zustand",
    ];
    for (const dep of requiredDeps) {
      assert.ok(pkg.dependencies[dep], `Missing required dependency ${dep}`);
      assert.ok(
        lock.packages[""]?.dependencies?.[dep],
        `Missing ${dep} in lockfile root dependencies`
      );
    }

    assert.ok(pkg.devDependencies["@expo/ngrok"]);
    assert.ok(pkg.devDependencies["babel-preset-expo"]);
    assert.ok(pkg.devDependencies["tsx"]);
    assert.ok(pkg.devDependencies["typescript"]);

    assert.deepEqual(Object.keys(pkg.overrides ?? {}).sort(), [
      "@expo/fingerprint",
      "@expo/ngrok",
      "cross-spawn",
      "css-what",
      "minimatch@11",
    ]);

    const sourceFiles = [
      ...collectSourceFiles(path.join(MOBILE_ROOT, "app")),
      ...collectSourceFiles(path.join(MOBILE_ROOT, "components")),
      ...collectSourceFiles(path.join(MOBILE_ROOT, "constants")),
      ...collectSourceFiles(path.join(MOBILE_ROOT, "hooks")),
      ...collectSourceFiles(path.join(MOBILE_ROOT, "lib")),
      ...collectSourceFiles(path.join(MOBILE_ROOT, "stores")),
    ];
    for (const file of sourceFiles) {
      const content = fs.readFileSync(file, "utf8");
      assert.equal(
        content.includes("expo-auth-session"),
        false,
        `Unexpected reference to pruned expo-auth-session in ${file}`
      );
    }
  });

  it("2. Keeps Babel, Tailwind, ESLint, and TypeScript configs clean without duplicate worklets plugin or dead content globs", () => {
    const babelConfigFn = require(path.join(MOBILE_ROOT, "babel.config.js"));
    let cacheCalledWith: unknown = null;
    const babelConfig = babelConfigFn({
      cache: (val: unknown) => {
        cacheCalledWith = val;
      },
    });
    assert.equal(cacheCalledWith, true);
    assert.deepEqual(babelConfig.presets, [
      ["babel-preset-expo", { jsxImportSource: "nativewind" }],
    ]);
    assert.equal(babelConfig.compact, true);
    const plugins: unknown[] = babelConfig.plugins ?? [];
    assert.equal(
      plugins.includes("react-native-reanimated/plugin") ||
        plugins.includes("react-native-worklets/plugin"),
      false,
      "babel.config.js must not duplicate worklets plugin already injected by babel-preset-expo"
    );

    const tailwindConfig = require(path.join(MOBILE_ROOT, "tailwind.config.js"));
    assert.deepEqual(tailwindConfig.content, [
      "./app/**/*.{js,jsx,ts,tsx}",
      "./components/**/*.{js,jsx,ts,tsx}",
    ]);
    assert.ok(Array.isArray(tailwindConfig.presets) && tailwindConfig.presets.length === 1);

    const eslintConfig = require(path.join(MOBILE_ROOT, "eslint.config.js"));
    const ignores: string[] = eslintConfig[0]?.ignores ?? [];
    for (const dir of ["dist/**", ".expo/**", "node_modules/**", "web-build/**", "android/**", "ios/**"]) {
      assert.ok(ignores.includes(dir), `eslint.config.js ignores missing ${dir}`);
    }

    const tsconfig = JSON.parse(
      fs.readFileSync(path.join(MOBILE_ROOT, "tsconfig.json"), "utf8")
    );
    assert.equal(tsconfig.compilerOptions?.strict, true);
    assert.ok(tsconfig.exclude?.includes("node_modules"));
    assert.ok(tsconfig.exclude?.includes("dist"));
    assert.ok(tsconfig.exclude?.includes("web-build"));
    assert.ok(tsconfig.exclude?.includes("android"));
    assert.ok(tsconfig.exclude?.includes("ios"));
    assert.ok(tsconfig.exclude?.includes("lib/__tests__/**/*"));
  });
});
