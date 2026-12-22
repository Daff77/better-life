import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import {
  MOBILE_ROOT,
  computeDelta,
  formatBytes,
  formatDelta,
  isExecutedAsMain,
  parseCliArgs,
  parsePositiveInt,
  round,
  writeExternalOutput,
} from "./lib/utils.mjs";

export const PHASE2_BASELINE = Object.freeze({
  label: "phase2-baseline",
  androidHermesBytes: 6436377,
  iosHermesBytes: 6437300,
});

const FONT_EXTS = new Set([".ttf", ".otf", ".woff", ".woff2"]);
const IMAGE_EXTS = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".gif",
  ".svg",
  ".ico",
  ".avif",
  ".bmp",
]);

function walkFiles(rootDir) {
  /** @type {{ relPath: string, size: number }[]} */
  const entries = [];

  function visit(currentDir) {
    const dirents = fs.readdirSync(currentDir, { withFileTypes: true });
    for (const dirent of dirents) {
      const fullPath = path.join(currentDir, dirent.name);
      if (dirent.isDirectory()) {
        visit(fullPath);
      } else if (dirent.isFile()) {
        const stat = fs.statSync(fullPath);
        const relPath = path.relative(rootDir, fullPath).replace(/\\/g, "/");
        entries.push({ relPath, size: stat.size });
      }
    }
  }

  visit(rootDir);
  entries.sort((a, b) => a.relPath.localeCompare(b.relPath));
  return entries;
}

function tryReadMetadata(exportDir) {
  const metadataPath = path.join(exportDir, "metadata.json");
  if (!fs.existsSync(metadataPath)) return null;
  try {
    return JSON.parse(fs.readFileSync(metadataPath, "utf8"));
  } catch {
    return null;
  }
}

function extractHtmlEntryScriptPaths(exportDir, htmlFiles) {
  const refs = new Set();
  for (const file of htmlFiles) {
    const fullPath = path.join(exportDir, file.relPath);
    let content = "";
    try {
      content = fs.readFileSync(fullPath, "utf8");
    } catch {
      continue;
    }
    const scriptRegex = /<script\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/gi;
    let match = scriptRegex.exec(content);
    while (match !== null) {
      const cleanRef = match[1].split("?")[0].replace(/^\/+/, "");
      refs.add(cleanRef);
      match = scriptRegex.exec(content);
    }
  }
  return refs;
}

function classifyAssetExt(relPath, metadataExtByPath) {
  const extFromName = path.extname(relPath).toLowerCase();
  if (extFromName) return extFromName;
  const metaExt = metadataExtByPath.get(relPath);
  if (metaExt) return metaExt.startsWith(".") ? metaExt.toLowerCase() : `.${metaExt.toLowerCase()}`;
  return "";
}

function buildMetadataAssetMap(metadata) {
  const extMap = new Map();
  const platformAssets = { android: [], ios: [] };
  const fileMetadata = metadata?.fileMetadata;
  if (!fileMetadata || typeof fileMetadata !== "object") {
    return { extMap, platformAssets };
  }

  for (const platform of ["android", "ios"]) {
    const list = fileMetadata[platform]?.assets;
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      if (!item || typeof item.path !== "string") continue;
      const normPath = item.path.replace(/\\/g, "/").replace(/^\/+/, "");
      const ext = typeof item.ext === "string" ? item.ext : "";
      if (ext) extMap.set(normPath, ext);
      platformAssets[platform].push(normPath);
    }
  }

  return { extMap, platformAssets };
}

function emptyPlatformBundle() {
  return {
    bytes: 0,
    hbcBytes: 0,
    jsBytes: 0,
    fileCount: 0,
    files: [],
    metadataReferencedAssetBytes: null,
    metadataReferencedAssetCount: null,
  };
}

/**
 * Measure all bundle, chunk, asset, and total sizes in an Expo export directory.
 * @param {string} exportDir
 * @param {{ top?: number, label?: string }} [options]
 */
export function measureExportDir(exportDir, options = {}) {
  const topN = options.top ?? 10;
  const resolvedDir = path.resolve(exportDir);

  if (!fs.existsSync(resolvedDir)) {
    throw new Error(`Export directory does not exist: ${resolvedDir}`);
  }
  const stat = fs.statSync(resolvedDir);
  if (!stat.isDirectory()) {
    throw new Error(`Export path is not a directory: ${resolvedDir}`);
  }

  const files = walkFiles(resolvedDir);
  if (files.length === 0) {
    throw new Error(`Export directory is empty: ${resolvedDir}`);
  }

  const sizeByPath = new Map(files.map((f) => [f.relPath, f.size]));
  const metadata = tryReadMetadata(resolvedDir);
  const { extMap: metadataExtByPath, platformAssets } = buildMetadataAssetMap(metadata);

  const android = emptyPlatformBundle();
  const ios = emptyPlatformBundle();

  const webJsFiles = [];
  const webCssFiles = [];
  const htmlFiles = [];
  const sourcemapFiles = [];
  const otherFiles = [];

  const assets = {
    bytes: 0,
    fileCount: 0,
    nativeHashedBytes: 0,
    nativeHashedCount: 0,
    webCopiedBytes: 0,
    webCopiedCount: 0,
    byType: {
      fonts: { bytes: 0, count: 0 },
      images: { bytes: 0, count: 0 },
      other: { bytes: 0, count: 0 },
    },
    files: [],
  };

  for (const file of files) {
    const p = file.relPath;
    const lower = p.toLowerCase();

    if (lower.endsWith(".map")) {
      sourcemapFiles.push(file);
      continue;
    }

    if (
      (p.startsWith("_expo/static/js/android/") ||
        p === "index.android.bundle" ||
        metadata?.fileMetadata?.android?.bundle === p) &&
      (lower.endsWith(".hbc") || lower.endsWith(".js") || lower.endsWith(".bundle"))
    ) {
      android.bytes += file.size;
      android.fileCount += 1;
      if (lower.endsWith(".hbc")) android.hbcBytes += file.size;
      else android.jsBytes += file.size;
      android.files.push(file);
      continue;
    }

    if (
      (p.startsWith("_expo/static/js/ios/") ||
        p === "main.jsbundle" ||
        metadata?.fileMetadata?.ios?.bundle === p) &&
      (lower.endsWith(".hbc") || lower.endsWith(".js") || lower.endsWith(".jsbundle"))
    ) {
      ios.bytes += file.size;
      ios.fileCount += 1;
      if (lower.endsWith(".hbc")) ios.hbcBytes += file.size;
      else ios.jsBytes += file.size;
      ios.files.push(file);
      continue;
    }

    if (
      p.startsWith("_expo/static/js/web/") &&
      (lower.endsWith(".js") || lower.endsWith(".mjs") || lower.endsWith(".hbc"))
    ) {
      webJsFiles.push(file);
      continue;
    }

    if (p.startsWith("_expo/static/css/") && lower.endsWith(".css")) {
      webCssFiles.push(file);
      continue;
    }

    if (!p.startsWith("assets/") && lower.endsWith(".html")) {
      htmlFiles.push(file);
      continue;
    }

    if (p.startsWith("assets/")) {
      assets.bytes += file.size;
      assets.fileCount += 1;
      assets.files.push(file);

      const isFlatHashed = !p.slice("assets/".length).includes("/");
      if (isFlatHashed) {
        assets.nativeHashedBytes += file.size;
        assets.nativeHashedCount += 1;
      } else {
        assets.webCopiedBytes += file.size;
        assets.webCopiedCount += 1;
      }

      const ext = classifyAssetExt(p, metadataExtByPath);
      if (FONT_EXTS.has(ext)) {
        assets.byType.fonts.bytes += file.size;
        assets.byType.fonts.count += 1;
      } else if (IMAGE_EXTS.has(ext)) {
        assets.byType.images.bytes += file.size;
        assets.byType.images.count += 1;
      } else {
        assets.byType.other.bytes += file.size;
        assets.byType.other.count += 1;
      }
      continue;
    }

    if (!p.startsWith("_expo/") && lower.endsWith(".css")) {
      webCssFiles.push(file);
      continue;
    }

    if (!p.startsWith("_expo/") && (lower.endsWith(".js") || lower.endsWith(".mjs"))) {
      webJsFiles.push(file);
      continue;
    }

    otherFiles.push(file);
  }

  for (const [platformName, bundleObj] of [
    ["android", android],
    ["ios", ios],
  ]) {
    const refPaths = platformAssets[platformName];
    if (refPaths.length > 0) {
      let sum = 0;
      let count = 0;
      const seen = new Set();
      for (const refPath of refPaths) {
        if (seen.has(refPath)) continue;
        seen.add(refPath);
        const sz = sizeByPath.get(refPath);
        if (typeof sz === "number") {
          sum += sz;
          count += 1;
        }
      }
      bundleObj.metadataReferencedAssetBytes = sum;
      bundleObj.metadataReferencedAssetCount = count;
    }
  }

  const htmlEntryScripts = extractHtmlEntryScriptPaths(resolvedDir, htmlFiles);
  let webInitialJsBytes = 0;
  let webJsBytes = 0;
  for (const chunk of webJsFiles) {
    webJsBytes += chunk.size;
    const base = path.posix.basename(chunk.relPath);
    const isInitial =
      htmlEntryScripts.has(chunk.relPath) ||
      base.startsWith("entry-") ||
      base.startsWith("__common-") ||
      base.startsWith("__expo-metro-runtime-");
    if (isInitial) {
      webInitialJsBytes += chunk.size;
    }
  }

  const webCssBytes = webCssFiles.reduce((acc, f) => acc + f.size, 0);
  const htmlBytes = htmlFiles.reduce((acc, f) => acc + f.size, 0);
  const sourcemapBytes = sourcemapFiles.reduce((acc, f) => acc + f.size, 0);
  const otherBytes = otherFiles.reduce((acc, f) => acc + f.size, 0);
  const totalBytes = files.reduce((acc, f) => acc + f.size, 0);

  const sortedWebJs = [...webJsFiles].sort((a, b) => b.size - a.size);
  const sortedAssets = [...assets.files].sort((a, b) => b.size - a.size);

  return {
    ok: true,
    label: options.label || path.basename(resolvedDir),
    exportDir: resolvedDir,
    hasMetadataJson: metadata !== null,
    android,
    ios,
    web: {
      jsBytes: webJsBytes,
      initialJsBytes: webInitialJsBytes,
      routeJsBytes: webJsBytes - webInitialJsBytes,
      jsChunkCount: webJsFiles.length,
      cssBytes: webCssBytes,
      cssFileCount: webCssFiles.length,
      htmlBytes,
      htmlFileCount: htmlFiles.length,
      totalWebBytes: webJsBytes + webCssBytes + htmlBytes,
      topJsChunks: sortedWebJs.slice(0, topN),
    },
    assets: {
      bytes: assets.bytes,
      fileCount: assets.fileCount,
      nativeHashedBytes: assets.nativeHashedBytes,
      nativeHashedCount: assets.nativeHashedCount,
      webCopiedBytes: assets.webCopiedBytes,
      webCopiedCount: assets.webCopiedCount,
      byType: assets.byType,
      topAssets: sortedAssets.slice(0, topN),
    },
    sourcemaps: {
      bytes: sourcemapBytes,
      fileCount: sourcemapFiles.length,
    },
    other: {
      bytes: otherBytes,
      fileCount: otherFiles.length,
      files: otherFiles,
    },
    totals: {
      totalFiles: files.length,
      totalBytes,
      nativeAndroidFootprintBytes:
        android.bytes + (android.metadataReferencedAssetBytes ?? assets.nativeHashedBytes),
      nativeIosFootprintBytes:
        ios.bytes + (ios.metadataReferencedAssetBytes ?? assets.nativeHashedBytes),
      webTotalWithAssetsBytes:
        webJsBytes + webCssBytes + htmlBytes + assets.webCopiedBytes,
    },
  };
}

/**
 * Normalize either a full measure-export report or a flat baseline JSON object.
 */
export function normalizeBaselineInput(baselineInput) {
  if (!baselineInput || typeof baselineInput !== "object") {
    throw new Error("Invalid baseline object");
  }
  if (baselineInput.android && baselineInput.ios && baselineInput.totals) {
    return {
      label: baselineInput.label || "baseline-report",
      androidHermesBytes: baselineInput.android.bytes ?? null,
      iosHermesBytes: baselineInput.ios.bytes ?? null,
      webJsBytes: baselineInput.web?.jsBytes ?? null,
      webInitialJsBytes: baselineInput.web?.initialJsBytes ?? null,
      webCssBytes: baselineInput.web?.cssBytes ?? null,
      htmlBytes: baselineInput.web?.htmlBytes ?? null,
      assetsBytes: baselineInput.assets?.bytes ?? null,
      totalBytes: baselineInput.totals?.totalBytes ?? null,
    };
  }
  return {
    label: baselineInput.label || "baseline-json",
    androidHermesBytes:
      typeof baselineInput.androidHermesBytes === "number"
        ? baselineInput.androidHermesBytes
        : null,
    iosHermesBytes:
      typeof baselineInput.iosHermesBytes === "number"
        ? baselineInput.iosHermesBytes
        : null,
    webJsBytes:
      typeof baselineInput.webJsBytes === "number" ? baselineInput.webJsBytes : null,
    webInitialJsBytes:
      typeof baselineInput.webInitialJsBytes === "number"
        ? baselineInput.webInitialJsBytes
        : null,
    webCssBytes:
      typeof baselineInput.webCssBytes === "number" ? baselineInput.webCssBytes : null,
    htmlBytes:
      typeof baselineInput.htmlBytes === "number" ? baselineInput.htmlBytes : null,
    assetsBytes:
      typeof baselineInput.assetsBytes === "number" ? baselineInput.assetsBytes : null,
    totalBytes:
      typeof baselineInput.totalBytes === "number" ? baselineInput.totalBytes : null,
  };
}

/**
 * Compute byte & percentage deltas between the measured report and a baseline.
 */
export function compareExportReports(report, rawBaseline) {
  const baseline = normalizeBaselineInput(rawBaseline);
  const metrics = {
    androidHermesBytes: computeDelta(report.android.bytes, baseline.androidHermesBytes),
    iosHermesBytes: computeDelta(report.ios.bytes, baseline.iosHermesBytes),
    webJsBytes: computeDelta(report.web.jsBytes, baseline.webJsBytes),
    webInitialJsBytes: computeDelta(
      report.web.initialJsBytes,
      baseline.webInitialJsBytes
    ),
    webCssBytes: computeDelta(report.web.cssBytes, baseline.webCssBytes),
    htmlBytes: computeDelta(report.web.htmlBytes, baseline.htmlBytes),
    assetsBytes: computeDelta(report.assets.bytes, baseline.assetsBytes),
    totalBytes: computeDelta(report.totals.totalBytes, baseline.totalBytes),
  };

  return {
    label: baseline.label,
    metrics,
  };
}

/**
 * Run `npx expo export` into a caller-provided temporary directory.
 */
export function runExpoExport({ projectDir = MOBILE_ROOT, outputDir, platform = "all" }) {
  const resolvedProject = path.resolve(projectDir);
  const expoCliJs = path.join(resolvedProject, "node_modules", "expo", "bin", "cli");
  const args = ["export", "--output-dir", outputDir];
  if (platform && platform !== "all") {
    args.push("--platform", platform);
  }

  let result;
  if (fs.existsSync(expoCliJs)) {
    result = spawnSync(process.execPath, [expoCliJs, ...args], {
      cwd: resolvedProject,
      stdio: ["ignore", "pipe", "pipe"],
      encoding: "utf8",
    });
  } else if (process.platform === "win32") {
    result = spawnSync("cmd.exe", ["/c", "npx", "expo", ...args], {
      cwd: resolvedProject,
      stdio: ["ignore", "pipe", "pipe"],
      encoding: "utf8",
    });
  } else {
    result = spawnSync("npx", ["expo", ...args], {
      cwd: resolvedProject,
      stdio: ["ignore", "pipe", "pipe"],
      encoding: "utf8",
    });
  }

  if (result.error) {
    throw new Error(`Failed to invoke expo export: ${result.error.message}`);
  }
  if (result.status !== 0) {
    const stderrSnippet = (result.stderr || result.stdout || "").trim().slice(-1200);
    throw new Error(
      `expo export exited with code ${result.status}${stderrSnippet ? `: ${stderrSnippet}` : ""}`
    );
  }
}

/**
 * Format a measured export report + optional baseline diff into readable text.
 */
export function formatExportReportText(report) {
  const lines = [
    `Expo Export Measurement (${report.label})`,
    `Directory: ${report.exportDir}`,
    `Total Files: ${report.totals.totalFiles} | Total Size: ${formatBytes(report.totals.totalBytes)}`,
    "",
    "Native Bundles:",
    `  Android (${report.android.fileCount} file): ${formatBytes(report.android.bytes)} [HBC: ${formatBytes(report.android.hbcBytes)}, JS: ${formatBytes(report.android.jsBytes)}]`,
    `  iOS     (${report.ios.fileCount} file): ${formatBytes(report.ios.bytes)} [HBC: ${formatBytes(report.ios.hbcBytes)}, JS: ${formatBytes(report.ios.jsBytes)}]`,
  ];

  if (report.android.metadataReferencedAssetBytes !== null) {
    lines.push(
      `  Android referenced assets (metadata.json): ${formatBytes(report.android.metadataReferencedAssetBytes)} (${report.android.metadataReferencedAssetCount} assets)`
    );
  }
  if (report.ios.metadataReferencedAssetBytes !== null) {
    lines.push(
      `  iOS referenced assets (metadata.json):     ${formatBytes(report.ios.metadataReferencedAssetBytes)} (${report.ios.metadataReferencedAssetCount} assets)`
    );
  }

  lines.push(
    "",
    "Web Chunks:",
    `  Web JS total (${report.web.jsChunkCount} chunks): ${formatBytes(report.web.jsBytes)}`,
    `    Initial/startup JS: ${formatBytes(report.web.initialJsBytes)}`,
    `    Lazy/route JS:      ${formatBytes(report.web.routeJsBytes)}`,
    `  Web CSS (${report.web.cssFileCount} file):  ${formatBytes(report.web.cssBytes)}`,
    `  HTML    (${report.web.htmlFileCount} file):  ${formatBytes(report.web.htmlBytes)}`,
    "",
    "Assets (on disk):",
    `  Total (${report.assets.fileCount} files):         ${formatBytes(report.assets.bytes)}`,
    `  Native hashed (${report.assets.nativeHashedCount} files): ${formatBytes(report.assets.nativeHashedBytes)}`,
    `  Web named     (${report.assets.webCopiedCount} files): ${formatBytes(report.assets.webCopiedBytes)}`,
    `  By type -> Fonts: ${formatBytes(report.assets.byType.fonts.bytes)} (${report.assets.byType.fonts.count}) | Images: ${formatBytes(report.assets.byType.images.bytes)} (${report.assets.byType.images.count}) | Other: ${formatBytes(report.assets.byType.other.bytes)} (${report.assets.byType.other.count})`
  );

  if (report.sourcemaps.fileCount > 0 || report.other.fileCount > 0) {
    lines.push(
      `  Sourcemaps (${report.sourcemaps.fileCount}): ${formatBytes(report.sourcemaps.bytes)} | Other (${report.other.fileCount}): ${formatBytes(report.other.bytes)}`
    );
  }

  if (report.comparison) {
    lines.push("", `Baseline Comparison (${report.comparison.label}):`);
    const rows = [
      ["Android Hermes", report.comparison.metrics.androidHermesBytes],
      ["iOS Hermes", report.comparison.metrics.iosHermesBytes],
      ["Web JS total", report.comparison.metrics.webJsBytes],
      ["Web Initial JS", report.comparison.metrics.webInitialJsBytes],
      ["Web CSS", report.comparison.metrics.webCssBytes],
      ["HTML", report.comparison.metrics.htmlBytes],
      ["Assets total", report.comparison.metrics.assetsBytes],
      ["Export total", report.comparison.metrics.totalBytes],
    ];
    for (const [label, delta] of rows) {
      if (delta) {
        const shareNote =
          delta.baselineBytes > 0
            ? ` (baseline ${formatBytes(delta.baselineBytes)}, ${round((delta.currentBytes / delta.baselineBytes) * 100, 2).toFixed(2)}% of baseline)`
            : "";
        lines.push(`  ${label.padEnd(16)}: ${formatDelta(delta)}${shareNote}`);
      }
    }
  }

  if (report.web.topJsChunks.length > 0) {
    lines.push("", "Largest Web JS Chunks:");
    for (const chunk of report.web.topJsChunks) {
      lines.push(`  ${formatBytes(chunk.size).padEnd(28)} ${chunk.relPath}`);
    }
  }

  if (report.assets.topAssets.length > 0) {
    lines.push("", "Largest Assets:");
    for (const asset of report.assets.topAssets) {
      lines.push(`  ${formatBytes(asset.size).padEnd(28)} ${asset.relPath}`);
    }
  }

  return lines.join("\n");
}

function getHelpText() {
  return [
    "Usage: node scripts/measure-export.mjs [options]",
    "",
    "Options:",
    "  --dir <path>            Existing Expo export directory to measure",
    "  --export                Run `npx expo export` into OS temp dir, measure, and clean up",
    "  --platform <name>       Platform for --export (all, android, ios, web; default: all)",
    "  --project-dir <path>    Expo project root for --export (default: mobile/)",
    "  --baseline-dir <path>   Compare against another Expo export directory",
    "  --baseline-json <file>  Compare against a previous JSON report or baseline JSON",
    "  --phase2-baseline       Compare against Phase 2 baseline (6,436,377 / 6,437,300 B)",
    "  --no-baseline           Disable default Phase 2 baseline comparison",
    "  --top <n>               Number of largest chunks/assets to list (default: 10)",
    "  --json                  Output JSON instead of text",
    "  --out <path>            Write output to file outside repository",
    "  -h, --help              Show help",
  ].join("\n");
}

export function runMeasureExportCli(argv = process.argv.slice(2)) {
  let parsed;
  try {
    parsed = parseCliArgs(argv, {
      booleans: ["export", "phase2-baseline", "no-baseline", "json", "help"],
      values: [
        "dir",
        "platform",
        "project-dir",
        "baseline-dir",
        "baseline-json",
        "top",
        "out",
      ],
      aliases: { h: "help", d: "dir", o: "out" },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    process.stderr.write(`Error: ${msg}\n`);
    return 1;
  }

  const { flags, positionals } = parsed;
  if (flags.help) {
    process.stdout.write(`${getHelpText()}\n`);
    return 0;
  }

  const jsonMode = Boolean(flags.json);
  const topN = parsePositiveInt(flags.top, "top", 10);
  const explicitDir =
    typeof flags.dir === "string"
      ? flags.dir
      : positionals[0] || null;

  let tempExportDir = null;
  try {
    let targetDir = explicitDir;
    if (flags.export) {
      tempExportDir = fs.mkdtempSync(path.join(os.tmpdir(), "better-life-export-"));
      runExpoExport({
        projectDir:
          typeof flags["project-dir"] === "string" ? flags["project-dir"] : MOBILE_ROOT,
        outputDir: tempExportDir,
        platform: typeof flags.platform === "string" ? flags.platform : "all",
      });
      targetDir = tempExportDir;
    }

    if (!targetDir) {
      throw new Error(
        "Provide --dir <exportDir> (or positional path) or pass --export to run a temporary export."
      );
    }

    const report = measureExportDir(targetDir, { top: topN });

    let comparison = null;
    if (typeof flags["baseline-dir"] === "string") {
      const baselineReport = measureExportDir(flags["baseline-dir"], {
        top: topN,
        label: path.basename(path.resolve(flags["baseline-dir"])),
      });
      comparison = compareExportReports(report, baselineReport);
    } else if (typeof flags["baseline-json"] === "string") {
      const baselinePath = path.resolve(flags["baseline-json"]);
      if (!fs.existsSync(baselinePath)) {
        throw new Error(`Baseline JSON file not found: ${baselinePath}`);
      }
      const baselineJson = JSON.parse(fs.readFileSync(baselinePath, "utf8"));
      comparison = compareExportReports(report, baselineJson);
    } else if (flags["phase2-baseline"] || !flags["no-baseline"]) {
      comparison = compareExportReports(report, PHASE2_BASELINE);
    }

    const finalReport = {
      ...report,
      comparison,
    };

    const outputText = jsonMode
      ? `${JSON.stringify(finalReport, null, 2)}\n`
      : `${formatExportReportText(finalReport)}\n`;

    if (typeof flags.out === "string") {
      const savedPath = writeExternalOutput(flags.out, outputText);
      if (!jsonMode) {
        process.stdout.write(`Report written to ${savedPath}\n`);
      } else {
        process.stdout.write(outputText);
      }
    } else {
      process.stdout.write(outputText);
    }
    return 0;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (jsonMode) {
      process.stderr.write(
        `${JSON.stringify({ ok: false, error: { message } }, null, 2)}\n`
      );
    } else {
      process.stderr.write(`Error: ${message}\n`);
    }
    return 1;
  } finally {
    if (tempExportDir && fs.existsSync(tempExportDir)) {
      fs.rmSync(tempExportDir, { recursive: true, force: true });
    }
  }
}

if (isExecutedAsMain(import.meta.url)) {
  process.exitCode = runMeasureExportCli();
}
