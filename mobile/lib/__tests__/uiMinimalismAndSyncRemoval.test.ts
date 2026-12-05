import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import * as ts from "typescript";

const MOBILE_ROOT = path.resolve(__dirname, "../..");

function collectCodeFiles(dir: string, options?: { excludeDirNames?: string[] }): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  const exclude = new Set(options?.excludeDirNames ?? []);

  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (exclude.has(entry.name)) continue;
      results.push(...collectCodeFiles(fullPath, options));
    } else if (/\.(ts|tsx|js|jsx)$/.test(entry.name)) {
      results.push(fullPath);
    }
  }
  return results;
}

function parseTsx(filePath: string): ts.SourceFile {
  const content = fs.readFileSync(filePath, "utf8");
  const scriptKind = filePath.endsWith(".tsx") || filePath.endsWith(".jsx")
    ? ts.ScriptKind.TSX
    : ts.ScriptKind.TS;
  return ts.createSourceFile(filePath, content, ts.ScriptTarget.Latest, true, scriptKind);
}

function rel(filePath: string): string {
  return path.relative(MOBILE_ROOT, filePath).replace(/\\/g, "/");
}

function extractStringExpressionText(node: ts.Expression): string {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
    return node.text;
  }
  if (ts.isTemplateExpression(node)) {
    return [
      node.head.text,
      ...node.templateSpans.map((s) => s.literal.text),
    ].join(" ");
  }
  if (ts.isBinaryExpression(node)) {
    return `${extractStringExpressionText(node.left)} ${extractStringExpressionText(node.right)}`;
  }
  if (ts.isConditionalExpression(node)) {
    return `${extractStringExpressionText(node.whenTrue)} ${extractStringExpressionText(node.whenFalse)}`;
  }
  if (ts.isParenthesizedExpression(node)) {
    return extractStringExpressionText(node.expression);
  }
  if (ts.isArrayLiteralExpression(node)) {
    return node.elements.map((e) => extractStringExpressionText(e)).join(" ");
  }
  if (ts.isCallExpression(node)) {
    return node.arguments.map((a) => extractStringExpressionText(a)).join(" ");
  }
  return "";
}

describe("Mobile Static UI Compliance & Sync-Removal Verification", () => {
  const uiFiles = [
    ...collectCodeFiles(path.join(MOBILE_ROOT, "app")),
    ...collectCodeFiles(path.join(MOBILE_ROOT, "components")),
  ];

  const runtimeFiles = [
    ...uiFiles,
    ...collectCodeFiles(path.join(MOBILE_ROOT, "stores")),
    ...collectCodeFiles(path.join(MOBILE_ROOT, "lib"), { excludeDirNames: ["__tests__"] }),
  ];

  it("1. Zero sync status pills, banners, hooks, or sync strings in mobile/app/ and mobile/components/", () => {
    const forbiddenTextPattern =
      /Belum tersinkron|Menunggu sinkronisasi|Gagal sinkronisasi|Sinkronkan langkah|disinkronkan|tersinkron|\bsinkron\b/i;
    const forbiddenIdentifiers = new Set([
      "useJournalSyncStore",
      "getSyncStatusDisplay",
      "syncError",
    ]);

    const violations: string[] = [];

    for (const filePath of uiFiles) {
      const sf = parseTsx(filePath);
      const visit = (node: ts.Node) => {
        if (ts.isImportDeclaration(node)) {
          // Check imported bindings (e.g. useJournalSyncStore, getSyncStatusDisplay)
          node.importClause?.forEachChild(visit);
          return;
        }
        if (ts.isIdentifier(node) && forbiddenIdentifiers.has(node.text)) {
          const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf));
          violations.push(`${rel(filePath)}:${line + 1} identifier "${node.text}"`);
        }
        if (
          ts.isJsxText(node) ||
          ts.isStringLiteral(node) ||
          ts.isNoSubstitutionTemplateLiteral(node) ||
          ts.isTemplateHead(node) ||
          ts.isTemplateMiddle(node) ||
          ts.isTemplateTail(node)
        ) {
          const text = node.text;
          if (forbiddenTextPattern.test(text)) {
            const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf));
            violations.push(`${rel(filePath)}:${line + 1} text "${text.trim()}"`);
          }
        }
        if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
          if (node.tagName.getText(sf) === "StatusPill") {
            const attrsText = node.attributes.getText(sf);
            if (/sync/i.test(attrsText)) {
              const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf));
              violations.push(`${rel(filePath)}:${line + 1} <StatusPill ...sync...>`);
            }
          }
        }
        ts.forEachChild(node, visit);
      };
      visit(sf);
    }

    assert.deepEqual(
      violations,
      [],
      `Found forbidden sync UI references/strings:\n${violations.join("\n")}`
    );
  });

  it("2. Zero user-facing em-dash (—) characters in JSX text or string literals in mobile/app/ and mobile/components/", () => {
    const violations: string[] = [];

    for (const filePath of uiFiles) {
      const sf = parseTsx(filePath);
      const visit = (node: ts.Node) => {
        if (ts.isImportDeclaration(node)) return;

        if (
          ts.isJsxText(node) ||
          ts.isStringLiteral(node) ||
          ts.isNoSubstitutionTemplateLiteral(node) ||
          ts.isTemplateHead(node) ||
          ts.isTemplateMiddle(node) ||
          ts.isTemplateTail(node)
        ) {
          if (node.text.includes("\u2014")) {
            const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf));
            violations.push(`${rel(filePath)}:${line + 1} "${node.text.trim()}"`);
          }
        }
        ts.forEachChild(node, visit);
      };
      visit(sf);
    }

    assert.deepEqual(
      violations,
      [],
      `Found em-dash (—) in user-facing UI strings/JSX text:\n${violations.join("\n")}`
    );
  });

  it("3. Zero leaked backend env var names or plaintext password123 in non-test runtime files", () => {
    const forbiddenLiterals = [
      "STRIPE_SECRET_KEY",
      "STRIPE_WEBHOOK_SECRET",
      "ENABLE_PAYMENT_SANDBOX",
      "password123",
    ];
    const violations: string[] = [];

    for (const filePath of runtimeFiles) {
      const sf = parseTsx(filePath);
      const visit = (node: ts.Node) => {
        if (ts.isImportDeclaration(node)) return;

        if (
          ts.isJsxText(node) ||
          ts.isStringLiteral(node) ||
          ts.isNoSubstitutionTemplateLiteral(node) ||
          ts.isTemplateHead(node) ||
          ts.isTemplateMiddle(node) ||
          ts.isTemplateTail(node)
        ) {
          for (const forbidden of forbiddenLiterals) {
            if (node.text.includes(forbidden)) {
              const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf));
              violations.push(`${rel(filePath)}:${line + 1} contains "${forbidden}"`);
            }
          }
        }
        ts.forEachChild(node, visit);
      };
      visit(sf);
    }

    assert.deepEqual(
      violations,
      [],
      `Found leaked internal env var names or plaintext demo passwords:\n${violations.join("\n")}`
    );
  });

  it("4. Zero LogBox.ignoreAllLogs(true) in _layout.tsx and zero RECORD_AUDIO permission in mobile/app.json", () => {
    const layoutPath = path.join(MOBILE_ROOT, "app", "_layout.tsx");
    const layoutContent = fs.readFileSync(layoutPath, "utf8");
    assert.ok(
      !/LogBox\s*\.\s*ignoreAllLogs\s*\(\s*true\s*\)/.test(layoutContent),
      "mobile/app/_layout.tsx must not call LogBox.ignoreAllLogs(true)"
    );
    assert.ok(
      !/Value being stored in SecureStore/.test(layoutContent),
      "mobile/app/_layout.tsx must not suppress SecureStore size warnings"
    );

    const appJsonPath = path.join(MOBILE_ROOT, "app.json");
    const appJson = JSON.parse(fs.readFileSync(appJsonPath, "utf8"));
    const permissions: string[] = appJson?.expo?.android?.permissions ?? [];
    assert.ok(
      !permissions.some((p) => p.includes("RECORD_AUDIO")),
      `mobile/app.json must not declare RECORD_AUDIO permission, found: ${JSON.stringify(permissions)}`
    );
    assert.ok(
      !JSON.stringify(appJson).includes("RECORD_AUDIO"),
      "mobile/app.json must not reference RECORD_AUDIO anywhere"
    );
  });

  it("5. Zero unpadded tiny w-6/w-7 interactive buttons or sub-44px hotspots in audited UI files", () => {
    const hotspotRelativePaths = [
      "components/ui/CreateRecipeModal.tsx",
      "app/(app)/analytics.tsx",
      "app/(app)/(tabs)/index.tsx",
      "app/(app)/(tabs)/meals.tsx",
      "app/(app)/(tabs)/recipes.tsx",
      "app/(app)/meal-planner.tsx",
      "components/ui/MealLogModal.tsx",
      "components/ui/FilterChip.tsx",
      "components/ui/Flow.tsx",
      "components/ui/Surface.tsx",
    ];

    const interactiveTags = new Set([
      "Pressable",
      "PressableScale",
      "TouchableOpacity",
      "TouchableHighlight",
    ]);

    const violations: string[] = [];

    for (const relPath of hotspotRelativePaths) {
      const fullPath = path.join(MOBILE_ROOT, relPath);
      assert.ok(fs.existsSync(fullPath), `Expected audited hotspot file to exist: ${relPath}`);
      const sf = parseTsx(fullPath);

      const visit = (node: ts.Node) => {
        if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
          const tag = node.tagName.getText(sf);
          if (interactiveTags.has(tag)) {
            let classNameText = "";
            let hasHitSlop = false;

            for (const prop of node.attributes.properties) {
              if (!ts.isJsxAttribute(prop)) continue;
              const attrName = prop.name.getText(sf);
              if (attrName === "hitSlop") {
                hasHitSlop = true;
              }
              if (attrName === "className" && prop.initializer) {
                if (ts.isStringLiteral(prop.initializer)) {
                  classNameText += " " + prop.initializer.text;
                } else if (ts.isJsxExpression(prop.initializer) && prop.initializer.expression) {
                  classNameText += " " + extractStringExpressionText(prop.initializer.expression);
                }
              }
            }

            const hasTinySize = /\b(?:w-6|h-6|w-7|h-7)\b/.test(classNameText);
            const hasMin44 =
              /\bmin-h-\[44px\]\b/.test(classNameText) && /\bmin-w-\[44px\]\b/.test(classNameText);
            const has44Box = /\bw-11\b/.test(classNameText) && /\bh-11\b/.test(classNameText);

            if (hasTinySize && !hasHitSlop && !hasMin44 && !has44Box) {
              const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf));
              violations.push(
                `${relPath}:${line + 1} <${tag}> uses w-6/h-6/w-7/h-7 without hitSlop or 44px min sizing ("${classNameText.trim()}")`
              );
            }

            // Specific hotspot regressions from SPEC.md §3.1
            if (relPath === "components/ui/FilterChip.tsx") {
              if (/\bh-10\b/.test(classNameText) && !/\b(?:min-h-\[44px\]|h-11)\b/.test(classNameText) && !hasHitSlop) {
                const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf));
                violations.push(`${relPath}:${line + 1} FilterChip <${tag}> must be >= 44px height`);
              }
            }
            if (relPath === "app/(app)/(tabs)/meals.tsx") {
              if (/\bh-8\b/.test(classNameText) && !/\b(?:min-h-\[44px\]|h-11)\b/.test(classNameText) && !hasHitSlop) {
                const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf));
                violations.push(`${relPath}:${line + 1} meals quick button <${tag}> has h-8 without >= 44px height`);
              }
            }
            if (relPath === "components/ui/Surface.tsx") {
              if (/\bh-9\b/.test(classNameText) && !/\b(?:min-h-\[44px\]|h-11)\b/.test(classNameText) && !hasHitSlop) {
                const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf));
                violations.push(`${relPath}:${line + 1} Surface <${tag}> has h-9 without >= 44px height or hitSlop`);
              }
            }
          }
        }
        ts.forEachChild(node, visit);
      };
      visit(sf);
    }

    assert.deepEqual(
      violations,
      [],
      `Found undersized interactive touch targets in audited hotspots:\n${violations.join("\n")}`
    );
  });
});
