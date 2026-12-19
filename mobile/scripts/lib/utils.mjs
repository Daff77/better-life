import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const MOBILE_ROOT = path.resolve(__dirname, "..", "..");
export const REPO_ROOT = path.resolve(MOBILE_ROOT, "..");

/**
 * Round a finite number to the requested number of decimal places.
 */
export function round(value, decimals = 2) {
  if (!Number.isFinite(value)) return 0;
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/**
 * Format a byte count into a concise human-readable string with exact bytes.
 */
export function formatBytes(bytes) {
  if (!Number.isFinite(bytes)) return "0 B";
  const sign = bytes < 0 ? "-" : "";
  const abs = Math.abs(bytes);
  const exact = `${sign}${abs.toLocaleString("en-US")} B`;
  if (abs < 1024) return exact;
  if (abs < 1024 * 1024) {
    return `${exact} (${sign}${round(abs / 1024, 2).toFixed(2)} KiB)`;
  }
  return `${exact} (${sign}${round(abs / (1024 * 1024), 2).toFixed(2)} MiB)`;
}

/**
 * Compute byte and percentage deltas against a baseline value.
 */
export function computeDelta(currentBytes, baselineBytes) {
  if (
    typeof currentBytes !== "number" ||
    typeof baselineBytes !== "number" ||
    !Number.isFinite(currentBytes) ||
    !Number.isFinite(baselineBytes)
  ) {
    return null;
  }
  const deltaBytes = currentBytes - baselineBytes;
  const deltaPercent =
    baselineBytes === 0 ? null : round((deltaBytes / baselineBytes) * 100, 2);
  return {
    currentBytes,
    baselineBytes,
    deltaBytes,
    deltaPercent,
  };
}

/**
 * Format a delta object into a compact signed string.
 */
export function formatDelta(delta) {
  if (!delta) return "n/a";
  const sign = delta.deltaBytes > 0 ? "+" : "";
  const pct =
    delta.deltaPercent === null
      ? "n/a"
      : `${delta.deltaPercent > 0 ? "+" : ""}${delta.deltaPercent.toFixed(2)}%`;
  return `${sign}${formatBytes(delta.deltaBytes)} [${pct}]`;
}

/**
 * Compute descriptive statistics (min, median, p95, max, mean) from numbers.
 */
export function computeStats(values) {
  const clean = values.filter((v) => typeof v === "number" && Number.isFinite(v));
  if (clean.length === 0) {
    return null;
  }
  const sorted = [...clean].sort((a, b) => a - b);
  const n = sorted.length;
  const mid = Math.floor(n / 2);
  const median =
    n % 2 === 1 ? sorted[mid] : round((sorted[mid - 1] + sorted[mid]) / 2, 2);
  const p95Index = Math.min(n - 1, Math.max(0, Math.ceil(0.95 * n) - 1));
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  return {
    count: n,
    min: sorted[0],
    median,
    p95: sorted[p95Index],
    max: sorted[n - 1],
    mean: round(sum / n, 2),
    values: [...clean],
  };
}

/**
 * Parse CLI arguments supporting `--key value`, `--key=value`, boolean flags, and positionals.
 * @param {string[]} argv
 * @param {{ booleans?: string[], values?: string[], aliases?: Record<string, string> }} [spec]
 */
export function parseCliArgs(argv, spec = {}) {
  const booleans = new Set(spec.booleans || []);
  const valueFlags = new Set(spec.values || []);
  const aliases = spec.aliases || {};

  /** @type {Record<string, string | boolean>} */
  const flags = {};
  /** @type {string[]} */
  const positionals = [];

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "--") {
      positionals.push(...argv.slice(i + 1));
      break;
    }
    if (!token.startsWith("-") || token === "-") {
      positionals.push(token);
      continue;
    }

    let rawName;
    let inlineValue;
    const eqIndex = token.indexOf("=");
    if (eqIndex !== -1) {
      rawName = token.slice(0, eqIndex);
      inlineValue = token.slice(eqIndex + 1);
    } else {
      rawName = token;
    }

    const stripped = rawName.replace(/^--?/, "");
    const name = aliases[stripped] || stripped;

    if (booleans.has(name)) {
      if (inlineValue !== undefined) {
        flags[name] = inlineValue !== "false" && inlineValue !== "0";
      } else {
        flags[name] = true;
      }
      continue;
    }

    if (valueFlags.has(name)) {
      if (inlineValue !== undefined) {
        flags[name] = inlineValue;
      } else {
        const next = argv[i + 1];
        if (next === undefined || next.startsWith("-")) {
          throw new Error(`Missing value for option --${name}`);
        }
        flags[name] = next;
        i += 1;
      }
      continue;
    }

    throw new Error(`Unknown option: ${rawName}`);
  }

  return { flags, positionals };
}

/**
 * Check if `targetPath` is located inside `rootDir`.
 */
export function isPathInside(targetPath, rootDir) {
  const resolvedTarget = path.resolve(targetPath);
  const resolvedRoot = path.resolve(rootDir);
  const normTarget =
    process.platform === "win32" ? resolvedTarget.toLowerCase() : resolvedTarget;
  const normRoot =
    process.platform === "win32" ? resolvedRoot.toLowerCase() : resolvedRoot;
  if (normTarget === normRoot) return true;
  const rel = path.relative(normRoot, normTarget);
  return rel !== "" && !rel.startsWith("..") && !path.isAbsolute(rel);
}

/**
 * Ensure an output path does not write generated artifacts inside the repository tree.
 */
export function assertExternalOutputPath(outPath) {
  const resolved = path.resolve(outPath);
  if (isPathInside(resolved, REPO_ROOT) || isPathInside(resolved, MOBILE_ROOT)) {
    throw new Error(
      `Refusing to write measurement output inside repository: ${resolved}. Pass a path in OS temp or outside the repo.`
    );
  }
  return resolved;
}

/**
 * Write text/JSON output to a verified external file path.
 */
export function writeExternalOutput(outPath, content) {
  const resolved = assertExternalOutputPath(outPath);
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  fs.writeFileSync(resolved, content, "utf8");
  return resolved;
}

/**
 * Check whether an ESM module is currently being run directly via CLI.
 */
export function isExecutedAsMain(importMetaUrl) {
  if (!process.argv[1]) return false;
  let argvPath;
  try {
    argvPath = fs.realpathSync(process.argv[1]);
  } catch {
    argvPath = path.resolve(process.argv[1]);
  }
  let modulePath;
  try {
    modulePath = fs.realpathSync(fileURLToPath(importMetaUrl));
  } catch {
    modulePath = fileURLToPath(importMetaUrl);
  }
  if (process.platform === "win32") {
    return argvPath.toLowerCase() === modulePath.toLowerCase();
  }
  return argvPath === modulePath;
}

/**
 * Parse a positive integer flag with bounds checking.
 */
export function parsePositiveInt(raw, flagName, fallback) {
  if (raw === undefined || raw === null || raw === false) return fallback;
  const parsed = Number.parseInt(String(raw), 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`Expected positive integer for --${flagName}, received: ${raw}`);
  }
  return parsed;
}
