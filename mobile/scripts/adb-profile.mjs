import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import {
  computeStats,
  isExecutedAsMain,
  parseCliArgs,
  parsePositiveInt,
  round,
  writeExternalOutput,
} from "./lib/utils.mjs";

export const DEFAULT_PACKAGE_NAME = "com.daff77.betterlife";
export const LOW_RAM_THRESHOLD_MB = 4200;

export class AdbUnavailableError extends Error {
  /**
   * @param {string} code
   * @param {string} message
   * @param {Record<string, unknown>} [details]
   */
  constructor(code, message, details = {}) {
    super(message);
    this.name = "AdbUnavailableError";
    this.code = code;
    this.details = details;
  }
}

function sleepSync(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return;
  const end = Date.now() + ms;
  while (Date.now() < end) {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, Math.min(50, end - Date.now()));
  }
}

/**
 * Locate the `adb` binary without fabricating availability.
 */
export function resolveAdbBinary(options = {}) {
  const env = options.env || process.env;
  const existsSync = options.existsSync || fs.existsSync;
  const isWindows = options.isWindows ?? process.platform === "win32";
  const exeName = isWindows ? "adb.exe" : "adb";
  const searched = [];

  if (options.adbPath) {
    const explicit = path.resolve(options.adbPath);
    searched.push(explicit);
    if (existsSync(explicit)) {
      return { found: true, path: explicit, searched };
    }
    return { found: false, path: null, searched };
  }

  const pathVar = env.PATH || env.Path || "";
  for (const dir of pathVar.split(path.delimiter)) {
    const trimmed = dir.trim();
    if (!trimmed) continue;
    const candidate = path.join(trimmed, exeName);
    searched.push(candidate);
    if (existsSync(candidate)) {
      return { found: true, path: candidate, searched };
    }
  }

  const sdkCandidates = [];
  if (isWindows && env.LOCALAPPDATA) {
    sdkCandidates.push(
      path.join(env.LOCALAPPDATA, "Android", "Sdk", "platform-tools", "adb.exe")
    );
  }
  if (env.ANDROID_HOME) {
    sdkCandidates.push(path.join(env.ANDROID_HOME, "platform-tools", exeName));
  }
  if (env.ANDROID_SDK_ROOT) {
    sdkCandidates.push(path.join(env.ANDROID_SDK_ROOT, "platform-tools", exeName));
  }
  const homeDir = env.HOME || env.USERPROFILE;
  if (!isWindows && homeDir) {
    sdkCandidates.push(path.join(homeDir, "Android", "Sdk", "platform-tools", "adb"));
    sdkCandidates.push(
      path.join(homeDir, "Library", "Android", "sdk", "platform-tools", "adb")
    );
  }

  for (const candidate of sdkCandidates) {
    searched.push(candidate);
    if (existsSync(candidate)) {
      return { found: true, path: candidate, searched };
    }
  }

  return { found: false, path: null, searched };
}

/**
 * Parse output of `adb devices -l`.
 */
export function parseAdbDevices(output) {
  const devices = [];
  const lines = String(output || "").split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (
      !line ||
      line.startsWith("List of devices") ||
      line.startsWith("* daemon")
    ) {
      continue;
    }
    const tokens = line.split(/\s+/);
    if (tokens.length < 2) continue;
    const [serial, state, ...rest] = tokens;
    const attrs = {};
    for (const token of rest) {
      const idx = token.indexOf(":");
      if (idx > 0) {
        attrs[token.slice(0, idx)] = token.slice(idx + 1);
      }
    }
    devices.push({
      serial,
      state,
      product: attrs.product || null,
      model: attrs.model || null,
      device: attrs.device || null,
      transportId: attrs.transport_id || null,
    });
  }
  return devices;
}

/**
 * Select a single authorized device or throw a structured AdbUnavailableError.
 */
export function selectTargetDevice(devices, requestedSerial = null) {
  if (devices.length === 0) {
    throw new AdbUnavailableError(
      "NO_DEVICE_CONNECTED",
      "No Android devices or emulators attached (`adb devices -l` returned 0 devices).",
      { devices }
    );
  }

  if (requestedSerial) {
    const matched = devices.find((d) => d.serial === requestedSerial);
    if (!matched) {
      throw new AdbUnavailableError(
        "DEVICE_NOT_FOUND",
        `Requested device serial '${requestedSerial}' is not connected.`,
        { requestedSerial, devices }
      );
    }
    if (matched.state !== "device") {
      throw new AdbUnavailableError(
        "DEVICE_NOT_READY",
        `Device '${requestedSerial}' is in state '${matched.state}' (expected 'device').`,
        { device: matched, devices }
      );
    }
    return matched;
  }

  const ready = devices.filter((d) => d.state === "device");
  if (ready.length === 0) {
    const states = devices.map((d) => `${d.serial}:${d.state}`).join(", ");
    throw new AdbUnavailableError(
      "DEVICE_NOT_READY",
      `No authorized online Android device available (${states}).`,
      { devices }
    );
  }

  if (ready.length > 1) {
    const serials = ready.map((d) => d.serial).join(", ");
    throw new AdbUnavailableError(
      "MULTIPLE_DEVICES",
      `Multiple Android devices connected (${serials}). Re-run with --serial <id>.`,
      { devices }
    );
  }

  return ready[0];
}

function toKb(value, unit) {
  const num = Number.parseFloat(value);
  if (!Number.isFinite(num)) return null;
  const u = (unit || "kB").toLowerCase();
  if (u === "b") return round(num / 1024, 2);
  if (u === "mb" || u === "m") return round(num * 1024, 2);
  if (u === "gb" || u === "g") return round(num * 1024 * 1024, 2);
  return num;
}

/**
 * Parse `/proc/meminfo` text.
 */
export function parseProcMeminfo(output) {
  const map = {};
  for (const rawLine of String(output || "").split(/\r?\n/)) {
    const match = rawLine.match(/^([A-Za-z0-9_()]+):\s+(\d+)\s*([A-Za-z]*)$/);
    if (!match) continue;
    map[match[1]] = toKb(match[2], match[3]);
  }
  return {
    memTotalKb: map.MemTotal ?? null,
    memFreeKb: map.MemFree ?? null,
    memAvailableKb: map.MemAvailable ?? null,
    buffersKb: map.Buffers ?? null,
    cachedKb: map.Cached ?? null,
    swapTotalKb: map.SwapTotal ?? null,
    swapFreeKb: map.SwapFree ?? null,
  };
}

/**
 * Classify device RAM and flag low-end 3-4 GB Android targets (totalRamMb <= 4200).
 */
export function classifyDeviceRam(meminfo) {
  const totalKb = meminfo?.memTotalKb ?? null;
  const availableKb = meminfo?.memAvailableKb ?? null;
  const freeKb = meminfo?.memFreeKb ?? null;

  const totalRamMb = totalKb !== null ? round(totalKb / 1024, 1) : null;
  const availableRamMb =
    availableKb !== null ? round(availableKb / 1024, 1) : null;
  const freeRamMb = freeKb !== null ? round(freeKb / 1024, 1) : null;
  const availablePercent =
    totalKb && availableKb !== null ? round((availableKb / totalKb) * 100, 2) : null;

  const isLowRamTarget =
    totalRamMb !== null && totalRamMb <= LOW_RAM_THRESHOLD_MB;

  let ramTier = "unknown";
  if (totalRamMb !== null) {
    if (totalRamMb <= 2200) ramTier = "ultra-low-ram-<=2gb";
    else if (totalRamMb <= 3200) ramTier = "low-ram-3gb";
    else if (totalRamMb <= LOW_RAM_THRESHOLD_MB) ramTier = "low-ram-4gb";
    else if (totalRamMb <= 6400) ramTier = "mid-ram-6gb";
    else ramTier = "high-ram-8gb+";
  }

  return {
    totalRamMb,
    availableRamMb,
    freeRamMb,
    availablePercent,
    isLowRamTarget,
    lowRamThresholdMb: LOW_RAM_THRESHOLD_MB,
    ramTier,
  };
}

/**
 * Parse Android `Displayed ...: +1s420ms` or `+450ms` duration tokens into ms.
 */
export function parseDisplayedDurationMs(token) {
  if (!token) return null;
  const trimmed = String(token).trim();
  const minMatch = trimmed.match(/(\d+)\s*m(?!s)/i);
  const secMatch = trimmed.match(/(\d+)\s*s/i);
  const msMatch = trimmed.match(/(\d+)\s*ms/i);
  if (!minMatch && !secMatch && !msMatch) {
    const plain = Number.parseFloat(trimmed);
    return Number.isFinite(plain) ? plain : null;
  }
  const mins = minMatch ? Number.parseInt(minMatch[1], 10) : 0;
  const secs = secMatch ? Number.parseInt(secMatch[1], 10) : 0;
  const ms = msMatch ? Number.parseInt(msMatch[1], 10) : 0;
  return mins * 60_000 + secs * 1000 + ms;
}

/**
 * Parse `adb shell am start -W [-S]` output (plus optional Displayed log line).
 */
export function parseAmStartOutput(output) {
  const text = String(output || "");
  const statusMatch = text.match(/^\s*Status:\s*(.+)$/im);
  const launchStateMatch = text.match(/^\s*LaunchState:\s*([A-Z_]+)$/im);
  const activityMatch = text.match(/^\s*Activity:\s*(.+)$/im);
  const thisTimeMatch = text.match(/^\s*ThisTime:\s*(\d+)\s*$/im);
  const totalTimeMatch = text.match(/^\s*TotalTime:\s*(\d+)\s*$/im);
  const waitTimeMatch = text.match(/^\s*WaitTime:\s*(\d+)\s*$/im);
  const displayedMatch = text.match(/Displayed\s+([^\s:]+):\s*\+?([^\s(]+)/i);

  return {
    status: statusMatch ? statusMatch[1].trim() : null,
    launchState: launchStateMatch ? launchStateMatch[1].trim().toUpperCase() : null,
    activity: activityMatch ? activityMatch[1].trim() : null,
    thisTimeMs: thisTimeMatch ? Number.parseInt(thisTimeMatch[1], 10) : null,
    totalTimeMs: totalTimeMatch ? Number.parseInt(totalTimeMatch[1], 10) : null,
    waitTimeMs: waitTimeMatch ? Number.parseInt(waitTimeMatch[1], 10) : null,
    displayedActivity: displayedMatch ? displayedMatch[1].trim() : null,
    displayedMs: displayedMatch ? parseDisplayedDurationMs(displayedMatch[2]) : null,
  };
}

function parseDumpsysMemRowNumbers(line, label) {
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = line.match(new RegExp(`^\\s*${escaped}\\s+(.+)$`, "i"));
  if (!match) return null;
  const nums = match[1]
    .trim()
    .split(/\s+/)
    .map((tok) => Number.parseInt(tok, 10))
    .filter((n) => Number.isFinite(n));
  return nums.length > 0 ? nums : null;
}

/**
 * Parse `adb shell dumpsys meminfo <pkg>` output.
 */
export function parseDumpsysMeminfo(output) {
  const text = String(output || "");
  const lines = text.split(/\r?\n/);

  const pidMatch = text.match(/pid\s+(\d+)\s+\[([^\]]+)\]/i);
  const totalPssSummary = text.match(/TOTAL\s+PSS:\s*(\d+)/i);
  const totalRssSummary = text.match(/TOTAL\s+RSS:\s*(\d+)/i);
  const totalSwapPssSummary = text.match(/TOTAL\s+SWAP\s+PSS:\s*(\d+)/i);

  let inAppSummary = false;
  const appSummary = {
    javaHeapKb: null,
    nativeHeapKb: null,
    codeKb: null,
    stackKb: null,
    graphicsKb: null,
    privateOtherKb: null,
    systemKb: null,
  };

  let nativeHeapRow = null;
  let dalvikHeapRow = null;
  let eglMtrackRow = null;
  let glMtrackRow = null;
  let gfxDevRow = null;
  let totalRow = null;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (/^App Summary\b/i.test(line)) {
      inAppSummary = true;
      continue;
    }
    if (inAppSummary && /^Objects\b/i.test(line)) {
      inAppSummary = false;
    }

    if (inAppSummary) {
      const summaryPatterns = [
        ["javaHeapKb", /^Java Heap:\s*(\d+)/i],
        ["nativeHeapKb", /^Native Heap:\s*(\d+)/i],
        ["codeKb", /^Code:\s*(\d+)/i],
        ["stackKb", /^Stack:\s*(\d+)/i],
        ["graphicsKb", /^Graphics:\s*(\d+)/i],
        ["privateOtherKb", /^Private Other:\s*(\d+)/i],
        ["systemKb", /^System:\s*(\d+)/i],
      ];
      for (const [key, rx] of summaryPatterns) {
        const m = line.match(rx);
        if (m) {
          appSummary[key] = Number.parseInt(m[1], 10);
        }
      }
      continue;
    }

    nativeHeapRow = nativeHeapRow || parseDumpsysMemRowNumbers(rawLine, "Native Heap");
    dalvikHeapRow = dalvikHeapRow || parseDumpsysMemRowNumbers(rawLine, "Dalvik Heap");
    eglMtrackRow = eglMtrackRow || parseDumpsysMemRowNumbers(rawLine, "EGL mtrack");
    glMtrackRow = glMtrackRow || parseDumpsysMemRowNumbers(rawLine, "GL mtrack");
    gfxDevRow = gfxDevRow || parseDumpsysMemRowNumbers(rawLine, "Gfx dev");
    totalRow = totalRow || parseDumpsysMemRowNumbers(rawLine, "TOTAL");
  }

  const totalPssKb = totalPssSummary
    ? Number.parseInt(totalPssSummary[1], 10)
    : totalRow
      ? totalRow[0]
      : null;
  const totalRssKb = totalRssSummary
    ? Number.parseInt(totalRssSummary[1], 10)
    : null;
  const totalSwapPssKb = totalSwapPssSummary
    ? Number.parseInt(totalSwapPssSummary[1], 10)
    : totalRow && totalRow.length >= 4
      ? totalRow[3]
      : null;

  const nativeHeapPssKb = nativeHeapRow
    ? nativeHeapRow[0]
    : appSummary.nativeHeapKb;
  const dalvikHeapPssKb = dalvikHeapRow
    ? dalvikHeapRow[0]
    : appSummary.javaHeapKb;

  const eglMtrackKb = eglMtrackRow ? eglMtrackRow[0] : null;
  const glMtrackKb = glMtrackRow ? glMtrackRow[0] : null;
  const gfxDevKb = gfxDevRow ? gfxDevRow[0] : null;

  let graphicsKb = appSummary.graphicsKb;
  if (
    graphicsKb === null &&
    (eglMtrackKb !== null || glMtrackKb !== null || gfxDevKb !== null)
  ) {
    graphicsKb = (eglMtrackKb || 0) + (glMtrackKb || 0) + (gfxDevKb || 0);
  }

  return {
    pid: pidMatch ? Number.parseInt(pidMatch[1], 10) : null,
    processName: pidMatch ? pidMatch[2] : null,
    totalPssKb,
    totalPssMb: totalPssKb !== null ? round(totalPssKb / 1024, 2) : null,
    totalRssKb,
    totalRssMb: totalRssKb !== null ? round(totalRssKb / 1024, 2) : null,
    totalSwapPssKb,
    nativeHeap: {
      pssKb: nativeHeapPssKb,
      privateDirtyKb: nativeHeapRow?.[1] ?? null,
      heapSizeKb:
        nativeHeapRow && nativeHeapRow.length >= 6
          ? nativeHeapRow[nativeHeapRow.length - 3]
          : null,
      heapAllocKb:
        nativeHeapRow && nativeHeapRow.length >= 6
          ? nativeHeapRow[nativeHeapRow.length - 2]
          : null,
      heapFreeKb:
        nativeHeapRow && nativeHeapRow.length >= 6
          ? nativeHeapRow[nativeHeapRow.length - 1]
          : null,
    },
    dalvikHeap: {
      pssKb: dalvikHeapPssKb,
      privateDirtyKb: dalvikHeapRow?.[1] ?? null,
      heapSizeKb:
        dalvikHeapRow && dalvikHeapRow.length >= 6
          ? dalvikHeapRow[dalvikHeapRow.length - 3]
          : null,
      heapAllocKb:
        dalvikHeapRow && dalvikHeapRow.length >= 6
          ? dalvikHeapRow[dalvikHeapRow.length - 2]
          : null,
      heapFreeKb:
        dalvikHeapRow && dalvikHeapRow.length >= 6
          ? dalvikHeapRow[dalvikHeapRow.length - 1]
          : null,
    },
    graphics: {
      totalKb: graphicsKb,
      totalMb: graphicsKb !== null ? round(graphicsKb / 1024, 2) : null,
      eglMtrackKb,
      glMtrackKb,
      gfxDevKb,
    },
    appSummary,
  };
}

/**
 * Parse `adb shell dumpsys cpuinfo` output.
 */
export function parseDumpsysCpuinfo(output, packageName = DEFAULT_PACKAGE_NAME) {
  const text = String(output || "");
  const loadMatch = text.match(
    /^\s*Load:\s*([\d.]+)\s*\/\s*([\d.]+)\s*\/\s*([\d.]+)/im
  );
  const totalMatch = text.match(
    /^\s*([+-]?[\d.]+)%\s+TOTAL:\s*(.*)$/im
  );

  let totalUserPercent = null;
  let totalKernelPercent = null;
  let totalIowaitPercent = null;
  if (totalMatch) {
    const details = totalMatch[2];
    const u = details.match(/([\d.]+)%\s*user/i);
    const k = details.match(/([\d.]+)%\s*kernel/i);
    const io = details.match(/([\d.]+)%\s*iowait/i);
    totalUserPercent = u ? Number.parseFloat(u[1]) : null;
    totalKernelPercent = k ? Number.parseFloat(k[1]) : null;
    totalIowaitPercent = io ? Number.parseFloat(io[1]) : null;
  }

  const processes = [];
  const procRegex =
    /^\s*([+-]?[\d.]+)%\s+(\d+)\/([^\s:]+)(?::\s*([\d.]+)%\s*user\s*\+\s*([\d.]+)%\s*kernel)?/i;

  for (const line of text.split(/\r?\n/)) {
    const m = line.match(procRegex);
    if (!m) continue;
    const procName = m[3];
    if (
      procName === packageName ||
      procName.startsWith(`${packageName}:`)
    ) {
      processes.push({
        pid: Number.parseInt(m[2], 10),
        processName: procName,
        cpuPercent: Number.parseFloat(m[1]),
        userPercent: m[4] ? Number.parseFloat(m[4]) : null,
        kernelPercent: m[5] ? Number.parseFloat(m[5]) : null,
      });
    }
  }

  const appCpuPercent =
    processes.length > 0
      ? round(
          processes.reduce((acc, p) => acc + p.cpuPercent, 0),
          2
        )
      : null;

  return {
    loadAverage: loadMatch
      ? [
          Number.parseFloat(loadMatch[1]),
          Number.parseFloat(loadMatch[2]),
          Number.parseFloat(loadMatch[3]),
        ]
      : null,
    totalCpuPercent: totalMatch ? Number.parseFloat(totalMatch[1]) : null,
    totalUserPercent,
    totalKernelPercent,
    totalIowaitPercent,
    appCpuPercent,
    processes,
  };
}

/**
 * Parse `adb shell top -b -n 1` (toybox Android format) output.
 */
export function parseTopOutput(output, packageName = DEFAULT_PACKAGE_NAME) {
  const text = String(output || "");
  const cpuLineMatch = text.match(
    /^\s*(\d+)%cpu\s+(\d+)%user\s+(\d+)%nice\s+(\d+)%sys\s+(\d+)%idle(?:\s+(\d+)%iow)?/im
  );

  let cpuCapacityPercent = null;
  let userPercent = null;
  let sysPercent = null;
  let idlePercent = null;
  let totalLoadPercent = null;
  let totalLoadNormalizedPercent = null;

  if (cpuLineMatch) {
    cpuCapacityPercent = Number.parseInt(cpuLineMatch[1], 10);
    userPercent = Number.parseInt(cpuLineMatch[2], 10);
    sysPercent = Number.parseInt(cpuLineMatch[4], 10);
    idlePercent = Number.parseInt(cpuLineMatch[5], 10);
    totalLoadPercent = cpuCapacityPercent - idlePercent;
    totalLoadNormalizedPercent =
      cpuCapacityPercent > 0
        ? round((totalLoadPercent / cpuCapacityPercent) * 100, 2)
        : null;
  }

  const processes = [];
  const truncatedNeedle =
    packageName.length >= 15 ? packageName.slice(0, 15) : packageName;

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!/^\d+\s+/.test(line)) continue;
    const cols = line.split(/\s+/);
    if (cols.length < 10) continue;

    let cpuRaw;
    let memPercent;
    let args;
    const gluedStateCpu = cols[7]?.match(/^[RSDZT]([\d.]+)$/i);
    if (gluedStateCpu && cols.length >= 11) {
      cpuRaw = Number.parseFloat(gluedStateCpu[1]);
      memPercent = Number.parseFloat(cols[8]);
      args = cols.slice(10).join(" ");
    } else if (cols.length >= 12) {
      cpuRaw = Number.parseFloat(cols[8]);
      memPercent = Number.parseFloat(cols[9]);
      args = cols.slice(11).join(" ");
    } else {
      continue;
    }

    const matchesPkg =
      args === packageName ||
      args.startsWith(`${packageName}:`) ||
      args.includes(packageName) ||
      (truncatedNeedle.length >= 12 && args === truncatedNeedle);
    if (!matchesPkg) continue;

    const pid = Number.parseInt(cols[0], 10);
    if (!Number.isFinite(pid) || !Number.isFinite(cpuRaw)) continue;

    const cpuNormalized =
      cpuCapacityPercent && cpuCapacityPercent > 0
        ? round((cpuRaw / cpuCapacityPercent) * 100, 2)
        : null;

    processes.push({
      pid,
      cpuPercentRaw: cpuRaw,
      cpuPercentNormalized: cpuNormalized,
      memPercent: Number.isFinite(memPercent) ? memPercent : null,
      args,
    });
  }

  const appCpuPercentRaw =
    processes.length > 0
      ? round(
          processes.reduce((acc, p) => acc + p.cpuPercentRaw, 0),
          2
        )
      : null;

  const appCpuPercentNormalized =
    appCpuPercentRaw !== null && cpuCapacityPercent && cpuCapacityPercent > 0
      ? round((appCpuPercentRaw / cpuCapacityPercent) * 100, 2)
      : null;

  return {
    cpuCapacityPercent,
    userPercent,
    sysPercent,
    idlePercent,
    totalLoadPercent,
    totalLoadNormalizedPercent,
    appCpuPercentRaw,
    appCpuPercentNormalized,
    processes,
  };
}

/**
 * Parse `adb shell dumpsys gfxinfo <pkg>` output.
 */
export function parseDumpsysGfxinfo(output) {
  const text = String(output || "");
  const totalFramesMatch = text.match(/Total frames rendered:\s*(\d+)/i);
  const jankyMatch = text.match(
    /Janky frames:\s*(\d+)(?:\s*\(([\d.]+)%\))?/i
  );
  const jankyLegacyMatch = text.match(
    /Janky frames \(legacy\):\s*(\d+)(?:\s*\(([\d.]+)%\))?/i
  );

  const p50Match = text.match(/^\s*50th percentile:\s*([\d.]+)\s*ms/im);
  const p90Match = text.match(/^\s*90th percentile:\s*([\d.]+)\s*ms/im);
  const p95Match = text.match(/^\s*95th percentile:\s*([\d.]+)\s*ms/im);
  const p99Match = text.match(/^\s*99th percentile:\s*([\d.]+)\s*ms/im);

  const gpuP50Match = text.match(/^\s*50th gpu percentile:\s*([\d.]+)\s*ms/im);
  const gpuP90Match = text.match(/^\s*90th gpu percentile:\s*([\d.]+)\s*ms/im);
  const gpuP95Match = text.match(/^\s*95th gpu percentile:\s*([\d.]+)\s*ms/im);
  const gpuP99Match = text.match(/^\s*99th gpu percentile:\s*([\d.]+)\s*ms/im);

  const missedVsyncMatch = text.match(/Number Missed Vsync:\s*(\d+)/i);
  const highInputLatencyMatch = text.match(
    /Number High input latency:\s*(\d+)/i
  );
  const slowUiThreadMatch = text.match(/Number Slow UI thread:\s*(\d+)/i);
  const slowBitmapMatch = text.match(/Number Slow bitmap uploads:\s*(\d+)/i);
  const slowIssueDrawMatch = text.match(
    /Number Slow issue draw commands:\s*(\d+)/i
  );
  const deadlineMissedMatch = text.match(
    /Number Frame deadline missed:\s*(\d+)/i
  );

  const totalFramesRendered = totalFramesMatch
    ? Number.parseInt(totalFramesMatch[1], 10)
    : null;
  const jankyFrames = jankyMatch ? Number.parseInt(jankyMatch[1], 10) : null;
  const jankPercent =
    jankyMatch && jankyMatch[2] !== undefined
      ? Number.parseFloat(jankyMatch[2])
      : totalFramesRendered && totalFramesRendered > 0 && jankyFrames !== null
        ? round((jankyFrames / totalFramesRendered) * 100, 2)
        : null;

  const p95Ms = p95Match ? Number.parseFloat(p95Match[1]) : null;

  return {
    totalFramesRendered,
    jankyFrames,
    jankPercent,
    jankyFramesLegacy: jankyLegacyMatch
      ? Number.parseInt(jankyLegacyMatch[1], 10)
      : null,
    jankLegacyPercent:
      jankyLegacyMatch && jankyLegacyMatch[2] !== undefined
        ? Number.parseFloat(jankyLegacyMatch[2])
        : null,
    percentilesMs: {
      p50: p50Match ? Number.parseFloat(p50Match[1]) : null,
      p90: p90Match ? Number.parseFloat(p90Match[1]) : null,
      p95: p95Ms,
      p99: p99Match ? Number.parseFloat(p99Match[1]) : null,
    },
    gpuPercentilesMs: {
      p50: gpuP50Match ? Number.parseFloat(gpuP50Match[1]) : null,
      p90: gpuP90Match ? Number.parseFloat(gpuP90Match[1]) : null,
      p95: gpuP95Match ? Number.parseFloat(gpuP95Match[1]) : null,
      p99: gpuP99Match ? Number.parseFloat(gpuP99Match[1]) : null,
    },
    jankBreakdown: {
      missedVsync: missedVsyncMatch
        ? Number.parseInt(missedVsyncMatch[1], 10)
        : null,
      highInputLatency: highInputLatencyMatch
        ? Number.parseInt(highInputLatencyMatch[1], 10)
        : null,
      slowUiThread: slowUiThreadMatch
        ? Number.parseInt(slowUiThreadMatch[1], 10)
        : null,
      slowBitmapUploads: slowBitmapMatch
        ? Number.parseInt(slowBitmapMatch[1], 10)
        : null,
      slowIssueDrawCommands: slowIssueDrawMatch
        ? Number.parseInt(slowIssueDrawMatch[1], 10)
        : null,
      frameDeadlineMissed: deadlineMissedMatch
        ? Number.parseInt(deadlineMissedMatch[1], 10)
        : null,
    },
    within60FpsP95Budget: p95Ms !== null ? p95Ms <= 16.67 : null,
  };
}

function summarizeStartupRuns(runs) {
  return {
    iterations: runs.length,
    launchStates: runs.map((r) => r.launchState).filter(Boolean),
    thisTimeMs: computeStats(runs.map((r) => r.thisTimeMs)),
    totalTimeMs: computeStats(runs.map((r) => r.totalTimeMs)),
    waitTimeMs: computeStats(runs.map((r) => r.waitTimeMs)),
    displayedMs: computeStats(runs.map((r) => r.displayedMs)),
    runs,
  };
}

/**
 * Parse local fixture files for offline parser validation (explicitly non-live).
 */
export function parseFixturesDirectory(dirPath, options = {}) {
  const packageName = options.packageName || DEFAULT_PACKAGE_NAME;
  const resolvedDir = path.resolve(dirPath);
  if (!fs.existsSync(resolvedDir) || !fs.statSync(resolvedDir).isDirectory()) {
    throw new AdbUnavailableError(
      "FIXTURES_NOT_FOUND",
      `Fixtures directory not found: ${resolvedDir}`,
      { dirPath: resolvedDir }
    );
  }

  const readIfExists = (name) => {
    const p = path.join(resolvedDir, name);
    return fs.existsSync(p) ? fs.readFileSync(p, "utf8") : null;
  };

  let recognizedCount = 0;

  const deviceMetaRaw = readIfExists("device.json");
  const deviceMeta = deviceMetaRaw ? JSON.parse(deviceMetaRaw) : {};
  if (deviceMetaRaw) recognizedCount += 1;

  const procMemRaw =
    readIfExists("proc-meminfo.txt") || readIfExists("meminfo.proc.txt");
  let systemMemory = null;
  if (procMemRaw !== null) {
    recognizedCount += 1;
    const parsedMem = parseProcMeminfo(procMemRaw);
    systemMemory = {
      ...parsedMem,
      classification: classifyDeviceRam(parsedMem),
    };
  }

  const startup = {};
  for (const kind of ["cold", "warm", "hot"]) {
    const single =
      readIfExists(`am-start-${kind}.txt`) || readIfExists(`startup-${kind}.txt`);
    const prefix = `am-start-${kind}-`;
    const multiFiles = fs
      .readdirSync(resolvedDir)
      .filter((f) => f.startsWith(prefix) && f.endsWith(".txt"))
      .sort();

    const texts = [];
    if (single !== null) texts.push(single);
    for (const mf of multiFiles) {
      texts.push(fs.readFileSync(path.join(resolvedDir, mf), "utf8"));
    }
    if (texts.length > 0) {
      recognizedCount += texts.length;
      startup[kind] = summarizeStartupRuns(texts.map((t) => parseAmStartOutput(t)));
    }
  }

  const dumpsysMemRaw = readIfExists("dumpsys-meminfo.txt");
  let ram = null;
  if (dumpsysMemRaw !== null) {
    recognizedCount += 1;
    ram = parseDumpsysMeminfo(dumpsysMemRaw);
  }

  const cpuRaw = readIfExists("dumpsys-cpuinfo.txt");
  const topRaw = readIfExists("top.txt");
  let cpu = null;
  if (cpuRaw !== null || topRaw !== null) {
    if (cpuRaw !== null) recognizedCount += 1;
    if (topRaw !== null) recognizedCount += 1;
    cpu = {
      dumpsysCpuinfo: cpuRaw !== null ? parseDumpsysCpuinfo(cpuRaw, packageName) : null,
      top: topRaw !== null ? parseTopOutput(topRaw, packageName) : null,
    };
  }

  const gfxRaw = readIfExists("dumpsys-gfxinfo.txt");
  let gfx = null;
  if (gfxRaw !== null) {
    recognizedCount += 1;
    gfx = parseDumpsysGfxinfo(gfxRaw);
  }

  if (recognizedCount === 0) {
    throw new AdbUnavailableError(
      "NO_FIXTURES_FOUND",
      `No recognized fixture files found in ${resolvedDir}`,
      { dirPath: resolvedDir }
    );
  }

  return {
    ok: true,
    status: "fixture-validation",
    mode: "fixture-parse-validation",
    source: "fixtures",
    isLiveDevice: false,
    warning:
      "FIXTURE VALIDATION ONLY — parsed from offline text files, NOT a live device measurement.",
    packageName,
    fixturesDir: resolvedDir,
    device: {
      serial: deviceMeta.serial || null,
      model: deviceMeta.model || null,
      androidVersion: deviceMeta.androidVersion || null,
      sdkInt: deviceMeta.sdkInt || null,
      abi: deviceMeta.abi || null,
      systemMemory,
    },
    metrics: {
      startup: Object.keys(startup).length > 0 ? startup : null,
      ram,
      cpu,
      gfx,
    },
  };
}

function runAdbCommand(adbPath, args, timeoutMs = 30000) {
  const result = spawnSync(adbPath, args, {
    stdio: ["ignore", "pipe", "pipe"],
    encoding: "utf8",
    timeout: timeoutMs,
  });
  if (result.error) {
    throw new AdbUnavailableError(
      "ADB_EXEC_FAILED",
      `Failed executing adb (${args.join(" ")}): ${result.error.message}`,
      { adbPath, args }
    );
  }
  return result;
}

function runAdbShell(adbPath, serial, shellArgs, timeoutMs = 30000) {
  const res = runAdbCommand(adbPath, ["-s", serial, "shell", ...shellArgs], timeoutMs);
  if (res.status !== 0) {
    const errText = (res.stderr || res.stdout || "").trim();
    throw new AdbUnavailableError(
      "ADB_SHELL_FAILED",
      `adb shell '${shellArgs.join(" ")}' failed with code ${res.status}${errText ? `: ${errText}` : ""}`,
      { serial, shellArgs, exitCode: res.status }
    );
  }
  return res.stdout || "";
}

function resolveActivityComponent(adbPath, serial, pkg, overrideActivity) {
  if (overrideActivity) {
    return overrideActivity.includes("/")
      ? overrideActivity
      : `${pkg}/${overrideActivity}`;
  }
  const res = runAdbCommand(
    adbPath,
    ["-s", serial, "shell", "cmd", "package", "resolve-activity", "--brief", pkg],
    15000
  );
  if (res.status === 0 && res.stdout) {
    const lines = res.stdout
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const last = lines[lines.length - 1];
    if (last && last.includes("/")) return last;
  }
  return `${pkg}/.MainActivity`;
}

function parseModesList(rawMode) {
  const valid = new Set(["startup", "ram", "cpu", "gfx"]);
  if (!rawMode || rawMode === "all") return valid;
  const parts = String(rawMode)
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (parts.length === 0) return valid;
  for (const part of parts) {
    if (!valid.has(part)) {
      throw new Error(
        `Invalid --mode '${part}'. Expected all or comma-separated subset of: startup, ram, cpu, gfx.`
      );
    }
  }
  return new Set(parts);
}

/**
 * Run live ADB release profiling against a real attached Android device.
 * Strictly fails without fabricating metrics if adb, device, or app is missing.
 */
export function profileLiveDevice(options = {}) {
  const packageName = options.packageName || DEFAULT_PACKAGE_NAME;
  const iterations = options.iterations ?? 5;
  const settleMs = options.settleMs ?? 800;
  const gfxWindowMs = options.gfxWindowMs ?? 3000;
  const modes = parseModesList(options.mode || "all");

  const adbLookup = resolveAdbBinary({
    adbPath: options.adbPath,
    env: options.env,
  });
  if (!adbLookup.found || !adbLookup.path) {
    throw new AdbUnavailableError(
      "ADB_NOT_FOUND",
      "Android Debug Bridge (adb) binary not found in PATH, %LOCALAPPDATA%\\Android\\Sdk\\platform-tools, ANDROID_HOME, or ANDROID_SDK_ROOT.",
      { searched: adbLookup.searched }
    );
  }
  const adbPath = adbLookup.path;

  const devicesRes = runAdbCommand(adbPath, ["devices", "-l"], 15000);
  if (devicesRes.status !== 0) {
    throw new AdbUnavailableError(
      "ADB_DEVICES_FAILED",
      `adb devices -l exited with code ${devicesRes.status}: ${(devicesRes.stderr || "").trim()}`,
      { adbPath }
    );
  }

  const devices = parseAdbDevices(devicesRes.stdout);
  const targetDevice = selectTargetDevice(devices, options.serial || null);
  const serial = targetDevice.serial;

  const pmPathRes = runAdbCommand(
    adbPath,
    ["-s", serial, "shell", "pm", "path", packageName],
    15000
  );
  if (pmPathRes.status !== 0 || !(pmPathRes.stdout || "").trim().includes("package:")) {
    throw new AdbUnavailableError(
      "PACKAGE_NOT_INSTALLED",
      `Target package '${packageName}' is not installed on device '${serial}'.`,
      { adbPath, serial, packageName }
    );
  }

  const manufacturer = runAdbShell(adbPath, serial, ["getprop", "ro.product.manufacturer"]).trim();
  const model = runAdbShell(adbPath, serial, ["getprop", "ro.product.model"]).trim();
  const androidVersion = runAdbShell(adbPath, serial, ["getprop", "ro.build.version.release"]).trim();
  const sdkRaw = runAdbShell(adbPath, serial, ["getprop", "ro.build.version.sdk"]).trim();
  const abi = runAdbShell(adbPath, serial, ["getprop", "ro.product.cpu.abi"]).trim();
  const abiListRaw = runAdbShell(adbPath, serial, ["getprop", "ro.product.cpu.abilist"]).trim();
  const procMemRaw = runAdbShell(adbPath, serial, ["cat", "/proc/meminfo"]);
  const parsedProcMem = parseProcMeminfo(procMemRaw);
  const ramClassification = classifyDeviceRam(parsedProcMem);

  const metrics = {
    startup: null,
    ram: null,
    cpu: null,
    gfx: null,
  };

  if (modes.has("startup")) {
    const component = resolveActivityComponent(
      adbPath,
      serial,
      packageName,
      options.activity
    );

    const coldRuns = [];
    for (let i = 0; i < iterations; i += 1) {
      runAdbShell(adbPath, serial, ["am", "force-stop", packageName]);
      sleepSync(settleMs);
      const out = runAdbShell(adbPath, serial, ["am", "start", "-W", "-S", component], 60000);
      coldRuns.push(parseAmStartOutput(out));
    }

    const warmRuns = [];
    for (let i = 0; i < iterations; i += 1) {
      runAdbShell(adbPath, serial, ["input", "keyevent", "KEYCODE_HOME"]);
      sleepSync(settleMs);
      const out = runAdbShell(adbPath, serial, ["am", "start", "-W", component], 60000);
      warmRuns.push(parseAmStartOutput(out));
    }

    const hotRuns = [];
    for (let i = 0; i < iterations; i += 1) {
      sleepSync(Math.min(400, settleMs));
      const out = runAdbShell(adbPath, serial, ["am", "start", "-W", component], 60000);
      hotRuns.push(parseAmStartOutput(out));
    }

    metrics.startup = {
      activity: component,
      cold: summarizeStartupRuns(coldRuns),
      warm: summarizeStartupRuns(warmRuns),
      hot: summarizeStartupRuns(hotRuns),
    };
  }

  if (modes.has("ram")) {
    const meminfoOut = runAdbShell(adbPath, serial, ["dumpsys", "meminfo", packageName]);
    const latestProcMem = parseProcMeminfo(
      runAdbShell(adbPath, serial, ["cat", "/proc/meminfo"])
    );
    metrics.ram = {
      ...parseDumpsysMeminfo(meminfoOut),
      systemHeadroom: classifyDeviceRam(latestProcMem),
    };
  }

  if (modes.has("cpu")) {
    const cpuinfoOut = runAdbShell(adbPath, serial, ["dumpsys", "cpuinfo"]);
    const topRes = runAdbCommand(
      adbPath,
      ["-s", serial, "shell", "top", "-b", "-n", "1"],
      15000
    );
    metrics.cpu = {
      dumpsysCpuinfo: parseDumpsysCpuinfo(cpuinfoOut, packageName),
      top: topRes.status === 0 ? parseTopOutput(topRes.stdout, packageName) : null,
    };
  }

  if (modes.has("gfx")) {
    if (options.gfxReset) {
      runAdbShell(adbPath, serial, ["dumpsys", "gfxinfo", packageName, "reset"]);
      sleepSync(gfxWindowMs);
    }
    const gfxOut = runAdbShell(adbPath, serial, ["dumpsys", "gfxinfo", packageName]);
    metrics.gfx = parseDumpsysGfxinfo(gfxOut);
  }

  return {
    ok: true,
    status: "measured",
    mode: "live-adb",
    source: "adb",
    isLiveDevice: true,
    adbPath,
    packageName,
    device: {
      serial,
      manufacturer: manufacturer || null,
      model: model || targetDevice.model || null,
      androidVersion: androidVersion || null,
      sdkInt: sdkRaw ? Number.parseInt(sdkRaw, 10) : null,
      abi: abi || null,
      abiList: abiListRaw ? abiListRaw.split(",").filter(Boolean) : [],
      systemMemory: {
        ...parsedProcMem,
        classification: ramClassification,
      },
    },
    metrics,
  };
}

function formatStatsLine(label, stats) {
  if (!stats) return `  ${label.padEnd(14)}: n/a`;
  return `  ${label.padEnd(14)}: min=${stats.min}ms median=${stats.median}ms p95=${stats.p95}ms max=${stats.max}ms (n=${stats.count})`;
}

/**
 * Format an ADB profile (or fixture parse validation) report as readable text.
 */
export function formatAdbProfileText(report) {
  const lines = [];
  if (!report.isLiveDevice) {
    lines.push(`[${report.warning}]`);
  }
  const d = report.device || {};
  const sysCls = d.systemMemory?.classification;
  const ramSummary = sysCls?.totalRamMb
    ? `${sysCls.totalRamMb} MiB total (${sysCls.availableRamMb ?? "?"} MiB avail, ${sysCls.availablePercent ?? "?"}% | tier=${sysCls.ramTier}, lowRam3To4Gb=${sysCls.isLowRamTarget})`
    : "unknown";

  lines.push(
    `Android Profile (${report.source}) -> ${report.packageName}`,
    `Device: ${d.manufacturer ? `${d.manufacturer} ` : ""}${d.model || d.serial || "unknown"} | Android ${d.androidVersion || "?"} (SDK ${d.sdkInt ?? "?"}) | ABI ${d.abi || "?"}`,
    `System RAM: ${ramSummary}`
  );

  const { startup, ram, cpu, gfx } = report.metrics || {};

  if (startup) {
    lines.push("", "Startup Latency (ms):");
    for (const phase of ["cold", "warm", "hot"]) {
      const s = startup[phase];
      if (!s) continue;
      lines.push(`  [${phase.toUpperCase()}] states=${s.launchStates.join(",") || "unknown"}`);
      lines.push(formatStatsLine("    TotalTime", s.totalTimeMs));
      lines.push(formatStatsLine("    ThisTime", s.thisTimeMs));
      lines.push(formatStatsLine("    WaitTime", s.waitTimeMs));
      if (s.displayedMs) {
        lines.push(formatStatsLine("    Displayed", s.displayedMs));
      }
    }
  }

  if (ram) {
    lines.push(
      "",
      "Process Memory (dumpsys meminfo):",
      `  TOTAL PSS: ${ram.totalPssKb ?? "n/a"} KB (${ram.totalPssMb ?? "n/a"} MiB) | TOTAL RSS: ${ram.totalRssKb ?? "n/a"} KB (${ram.totalRssMb ?? "n/a"} MiB) | SWAP PSS: ${ram.totalSwapPssKb ?? "n/a"} KB`,
      `  Native Heap PSS: ${ram.nativeHeap?.pssKb ?? "n/a"} KB | Dalvik Heap PSS: ${ram.dalvikHeap?.pssKb ?? "n/a"} KB | Graphics: ${ram.graphics?.totalKb ?? "n/a"} KB (EGL=${ram.graphics?.eglMtrackKb ?? "n/a"}, GL=${ram.graphics?.glMtrackKb ?? "n/a"}, Gfx=${ram.graphics?.gfxDevKb ?? "n/a"})`
    );
  }

  if (cpu) {
    lines.push("", "CPU:");
    if (cpu.dumpsysCpuinfo) {
      lines.push(
        `  dumpsys cpuinfo -> App: ${cpu.dumpsysCpuinfo.appCpuPercent ?? "n/a"}% | Total: ${cpu.dumpsysCpuinfo.totalCpuPercent ?? "n/a"}% | Load: ${cpu.dumpsysCpuinfo.loadAverage ? cpu.dumpsysCpuinfo.loadAverage.join(" / ") : "n/a"}`
      );
    }
    if (cpu.top) {
      lines.push(
        `  top -b -n 1     -> App: ${cpu.top.appCpuPercentRaw ?? "n/a"}% raw (${cpu.top.appCpuPercentNormalized ?? "n/a"}% normalized of ${cpu.top.cpuCapacityPercent ?? "?"}%cap) | System Load: ${cpu.top.totalLoadNormalizedPercent ?? "n/a"}%`
      );
    }
  }

  if (gfx) {
    lines.push(
      "",
      "Frame Rendering / Jank (dumpsys gfxinfo):",
      `  Total frames: ${gfx.totalFramesRendered ?? "n/a"} | Janky: ${gfx.jankyFrames ?? "n/a"} (${gfx.jankPercent ?? "n/a"}%)`,
      `  Percentiles (ms): p50=${gfx.percentilesMs?.p50 ?? "n/a"} | p90=${gfx.percentilesMs?.p90 ?? "n/a"} | p95=${gfx.percentilesMs?.p95 ?? "n/a"} | p99=${gfx.percentilesMs?.p99 ?? "n/a"} | 60fps p95<=16.67ms: ${gfx.within60FpsP95Budget ?? "n/a"}`,
      `  Causes -> Missed Vsync: ${gfx.jankBreakdown?.missedVsync ?? "n/a"}, High input latency: ${gfx.jankBreakdown?.highInputLatency ?? "n/a"}, Slow UI thread: ${gfx.jankBreakdown?.slowUiThread ?? "n/a"}, Slow bitmap uploads: ${gfx.jankBreakdown?.slowBitmapUploads ?? "n/a"}, Slow issue draw: ${gfx.jankBreakdown?.slowIssueDrawCommands ?? "n/a"}`
    );
  }

  return lines.join("\n");
}

function getHelpText() {
  return [
    "Usage: node scripts/adb-profile.mjs [options]",
    "",
    "Options:",
    `  --package <pkg>         Android package name (default: ${DEFAULT_PACKAGE_NAME})`,
    "  --activity <name>       Activity component (default: auto-resolved)",
    "  --serial <id>           Target adb device serial (required if >1 attached)",
    "  --adb <path>            Explicit path to adb binary",
    "  --mode <list>           all | comma-separated subset of startup,ram,cpu,gfx",
    "  --iterations <n>        Startup iterations per phase (default: 5)",
    "  --settle-ms <ms>        Delay before each startup launch (default: 800)",
    "  --gfx-reset             Reset gfxinfo counters and sample for --window-ms",
    "  --window-ms <ms>        Interaction sampling window after --gfx-reset (default: 3000)",
    "  --parse-fixtures <dir>  Offline parser validation on text fixtures (non-live)",
    "  --json                  Output JSON instead of text",
    "  --out <path>            Write output to file outside repository",
    "  -h, --help              Show help",
  ].join("\n");
}

export function runAdbProfileCli(argv = process.argv.slice(2)) {
  let parsed;
  try {
    parsed = parseCliArgs(argv, {
      booleans: ["gfx-reset", "json", "help"],
      values: [
        "package",
        "activity",
        "serial",
        "adb",
        "mode",
        "iterations",
        "settle-ms",
        "window-ms",
        "parse-fixtures",
        "out",
      ],
      aliases: { h: "help", p: "package", s: "serial", o: "out" },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    process.stderr.write(`Error: ${msg}\n`);
    return 1;
  }

  const { flags } = parsed;
  if (flags.help) {
    process.stdout.write(`${getHelpText()}\n`);
    return 0;
  }

  const jsonMode = Boolean(flags.json);
  const packageName =
    typeof flags.package === "string" ? flags.package : DEFAULT_PACKAGE_NAME;

  try {
    let report;
    if (typeof flags["parse-fixtures"] === "string") {
      report = parseFixturesDirectory(flags["parse-fixtures"], { packageName });
    } else {
      report = profileLiveDevice({
        packageName,
        activity: typeof flags.activity === "string" ? flags.activity : null,
        serial: typeof flags.serial === "string" ? flags.serial : null,
        adbPath: typeof flags.adb === "string" ? flags.adb : null,
        mode: typeof flags.mode === "string" ? flags.mode : "all",
        iterations: parsePositiveInt(flags.iterations, "iterations", 5),
        settleMs: parsePositiveInt(flags["settle-ms"], "settle-ms", 800),
        gfxReset: Boolean(flags["gfx-reset"]),
        gfxWindowMs: parsePositiveInt(flags["window-ms"], "window-ms", 3000),
      });
    }

    const outputText = jsonMode
      ? `${JSON.stringify(report, null, 2)}\n`
      : `${formatAdbProfileText(report)}\n`;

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
    const errorCode =
      err instanceof AdbUnavailableError ? err.code : "PROFILE_FAILED";
    const message = err instanceof Error ? err.message : String(err);
    const details = err instanceof AdbUnavailableError ? err.details : {};

    const failurePayload = {
      ok: false,
      status: "unavailable",
      isLiveDevice: false,
      errorCode,
      message,
      details,
      metrics: null,
    };

    if (jsonMode) {
      process.stderr.write(`${JSON.stringify(failurePayload, null, 2)}\n`);
    } else {
      process.stderr.write(
        `Unavailable [${errorCode}]: ${message} (No device metrics collected; refusing synthetic fallback.)\n`
      );
    }
    return 1;
  }
}

if (isExecutedAsMain(import.meta.url)) {
  process.exitCode = runAdbProfileCli();
}
