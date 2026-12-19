import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import {
  computeDelta,
  formatBytes,
  formatDelta,
  isExecutedAsMain,
  parseCliArgs,
  parsePositiveInt,
  round,
  writeExternalOutput,
} from "./lib/utils.mjs";

const EOCD_SIG = 0x06054b50;
const ZIP64_LOCATOR_SIG = 0x07064b50;
const ZIP64_EOCD_SIG = 0x06064b50;
const CEN_SIG = 0x02014b50;
const LOC_SIG = 0x04034b50;

const METHOD_STORE = 0;
const METHOD_DEFLATE = 8;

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

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i += 1) {
    let c = i;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

export function crc32(buffer) {
  let crc = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) {
    crc = CRC32_TABLE[(crc ^ buffer[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export class ArchiveError extends Error {
  /**
   * @param {string} code
   * @param {string} message
   * @param {string} filePath
   */
  constructor(code, message, filePath) {
    super(message);
    this.name = "ArchiveError";
    this.code = code;
    this.filePath = filePath;
  }
}

function readRange(fd, position, length) {
  const buf = Buffer.allocUnsafe(length);
  let totalRead = 0;
  while (totalRead < length) {
    const bytesRead = fs.readSync(
      fd,
      buf,
      totalRead,
      length - totalRead,
      position + totalRead
    );
    if (bytesRead === 0) {
      throw new ArchiveError(
        "CORRUPT_ZIP",
        "Unexpected EOF while reading ZIP archive",
        ""
      );
    }
    totalRead += bytesRead;
  }
  return buf;
}

function parseZip64ExtraField(extraBuf, needUncompressed, needCompressed, needOffset) {
  let pos = 0;
  const result = {
    uncompressedSize: null,
    compressedSize: null,
    localHeaderOffset: null,
  };
  while (pos + 4 <= extraBuf.length) {
    const headerId = extraBuf.readUInt16LE(pos);
    const dataSize = extraBuf.readUInt16LE(pos + 2);
    pos += 4;
    if (pos + dataSize > extraBuf.length) break;
    if (headerId === 0x0001) {
      let fieldPos = pos;
      if (needUncompressed && fieldPos + 8 <= pos + dataSize) {
        result.uncompressedSize = Number(extraBuf.readBigUInt64LE(fieldPos));
        fieldPos += 8;
      }
      if (needCompressed && fieldPos + 8 <= pos + dataSize) {
        result.compressedSize = Number(extraBuf.readBigUInt64LE(fieldPos));
        fieldPos += 8;
      }
      if (needOffset && fieldPos + 8 <= pos + dataSize) {
        result.localHeaderOffset = Number(extraBuf.readBigUInt64LE(fieldPos));
      }
      break;
    }
    pos += dataSize;
  }
  return result;
}

/**
 * Pure Node.js ZIP Central Directory parser supporting Store (0), Deflate (8), and ZIP64.
 */
export function parseZipCentralDirectory(archivePath) {
  const resolvedPath = path.resolve(archivePath);
  if (!fs.existsSync(resolvedPath)) {
    throw new ArchiveError(
      "FILE_NOT_FOUND",
      `Archive file not found: ${resolvedPath}`,
      resolvedPath
    );
  }
  const stat = fs.statSync(resolvedPath);
  if (!stat.isFile()) {
    throw new ArchiveError(
      "NOT_A_FILE",
      `Archive path is not a regular file: ${resolvedPath}`,
      resolvedPath
    );
  }
  if (stat.size === 0) {
    throw new ArchiveError(
      "EMPTY_FILE",
      `Archive file is empty (0 bytes): ${resolvedPath}`,
      resolvedPath
    );
  }
  if (stat.size < 22) {
    throw new ArchiveError(
      "INVALID_ZIP",
      `File is too small (${stat.size} bytes) to be a valid ZIP archive: ${resolvedPath}`,
      resolvedPath
    );
  }

  const fd = fs.openSync(resolvedPath, "r");
  try {
    const tailLen = Math.min(stat.size, 65535 + 22);
    const tailStart = stat.size - tailLen;
    const tailBuf = readRange(fd, tailStart, tailLen);

    let eocdInTail = -1;
    for (let i = tailLen - 22; i >= 0; i -= 1) {
      if (tailBuf.readUInt32LE(i) === EOCD_SIG) {
        const commentLen = tailBuf.readUInt16LE(i + 20);
        if (tailStart + i + 22 + commentLen === stat.size) {
          eocdInTail = i;
          break;
        }
      }
    }

    if (eocdInTail === -1) {
      throw new ArchiveError(
        "INVALID_ZIP",
        `Missing ZIP End of Central Directory record: ${resolvedPath}`,
        resolvedPath
      );
    }

    const eocdOffset = tailStart + eocdInTail;
    const diskNumber = tailBuf.readUInt16LE(eocdInTail + 4);
    const cdDiskNumber = tailBuf.readUInt16LE(eocdInTail + 6);
    if (diskNumber !== 0 || cdDiskNumber !== 0) {
      throw new ArchiveError(
        "UNSUPPORTED_MULTIDISK",
        `Multi-disk ZIP archives are not supported: ${resolvedPath}`,
        resolvedPath
      );
    }

    let totalEntries = tailBuf.readUInt16LE(eocdInTail + 10);
    let cdSize = tailBuf.readUInt32LE(eocdInTail + 12);
    let cdOffset = tailBuf.readUInt32LE(eocdInTail + 16);

    if (
      totalEntries === 0xffff ||
      cdSize === 0xffffffff ||
      cdOffset === 0xffffffff
    ) {
      if (eocdOffset < 20) {
        throw new ArchiveError(
          "CORRUPT_ZIP",
          `Invalid ZIP64 locator position: ${resolvedPath}`,
          resolvedPath
        );
      }
      const locatorBuf = readRange(fd, eocdOffset - 20, 20);
      if (locatorBuf.readUInt32LE(0) !== ZIP64_LOCATOR_SIG) {
        throw new ArchiveError(
          "CORRUPT_ZIP",
          `Missing ZIP64 End of Central Directory locator: ${resolvedPath}`,
          resolvedPath
        );
      }
      const zip64EocdOffset = Number(locatorBuf.readBigUInt64LE(8));
      if (zip64EocdOffset < 0 || zip64EocdOffset + 56 > eocdOffset - 20) {
        throw new ArchiveError(
          "CORRUPT_ZIP",
          `ZIP64 End of Central Directory offset out of range: ${resolvedPath}`,
          resolvedPath
        );
      }
      const z64 = readRange(fd, zip64EocdOffset, 56);
      if (z64.readUInt32LE(0) !== ZIP64_EOCD_SIG) {
        throw new ArchiveError(
          "CORRUPT_ZIP",
          `Invalid ZIP64 End of Central Directory signature: ${resolvedPath}`,
          resolvedPath
        );
      }
      totalEntries = Number(z64.readBigUInt64LE(32));
      cdSize = Number(z64.readBigUInt64LE(40));
      cdOffset = Number(z64.readBigUInt64LE(48));
    }

    if (cdOffset < 0 || cdSize < 0 || cdOffset + cdSize > eocdOffset) {
      throw new ArchiveError(
        "CORRUPT_ZIP",
        `ZIP Central Directory bounds (${cdOffset}+${cdSize}) exceed archive bounds (${eocdOffset}): ${resolvedPath}`,
        resolvedPath
      );
    }

    const cdBuf = readRange(fd, cdOffset, cdSize);
    const entries = [];
    let cursor = 0;

    while (cursor < cdBuf.length) {
      if (cursor + 46 > cdBuf.length) {
        throw new ArchiveError(
          "CORRUPT_ZIP",
          `Truncated Central Directory header at offset ${cursor}: ${resolvedPath}`,
          resolvedPath
        );
      }
      const sig = cdBuf.readUInt32LE(cursor);
      if (sig !== CEN_SIG) {
        throw new ArchiveError(
          "CORRUPT_ZIP",
          `Invalid Central Directory header signature at offset ${cursor}: ${resolvedPath}`,
          resolvedPath
        );
      }

      const flags = cdBuf.readUInt16LE(cursor + 8);
      const compressionMethod = cdBuf.readUInt16LE(cursor + 10);
      const entryCrc32 = cdBuf.readUInt32LE(cursor + 16);
      let compressedSize = cdBuf.readUInt32LE(cursor + 20);
      let uncompressedSize = cdBuf.readUInt32LE(cursor + 24);
      const fileNameLength = cdBuf.readUInt16LE(cursor + 28);
      const extraFieldLength = cdBuf.readUInt16LE(cursor + 30);
      const fileCommentLength = cdBuf.readUInt16LE(cursor + 32);
      let localHeaderOffset = cdBuf.readUInt32LE(cursor + 42);

      const recordEnd =
        cursor + 46 + fileNameLength + extraFieldLength + fileCommentLength;
      if (recordEnd > cdBuf.length) {
        throw new ArchiveError(
          "CORRUPT_ZIP",
          `Truncated Central Directory record payload at offset ${cursor}: ${resolvedPath}`,
          resolvedPath
        );
      }

      const nameEncoding = (flags & 0x0800) !== 0 ? "utf8" : "latin1";
      const rawName = cdBuf.toString(
        nameEncoding,
        cursor + 46,
        cursor + 46 + fileNameLength
      );
      const fileName = rawName.replace(/\\/g, "/");

      if (
        uncompressedSize === 0xffffffff ||
        compressedSize === 0xffffffff ||
        localHeaderOffset === 0xffffffff
      ) {
        const extraStart = cursor + 46 + fileNameLength;
        const extraBuf = cdBuf.subarray(extraStart, extraStart + extraFieldLength);
        const z64Extra = parseZip64ExtraField(
          extraBuf,
          uncompressedSize === 0xffffffff,
          compressedSize === 0xffffffff,
          localHeaderOffset === 0xffffffff
        );
        if (z64Extra.uncompressedSize !== null) {
          uncompressedSize = z64Extra.uncompressedSize;
        }
        if (z64Extra.compressedSize !== null) {
          compressedSize = z64Extra.compressedSize;
        }
        if (z64Extra.localHeaderOffset !== null) {
          localHeaderOffset = z64Extra.localHeaderOffset;
        }
      }

      if (localHeaderOffset < 0 || localHeaderOffset >= cdOffset) {
        throw new ArchiveError(
          "CORRUPT_ZIP",
          `Invalid local header offset (${localHeaderOffset}) for entry ${fileName}`,
          resolvedPath
        );
      }

      entries.push({
        fileName,
        isDirectory: fileName.endsWith("/"),
        compressionMethod,
        crc32: entryCrc32,
        compressedSize,
        uncompressedSize,
        localHeaderOffset,
        flags,
      });

      cursor = recordEnd;
    }

    if (entries.length !== totalEntries) {
      throw new ArchiveError(
        "CORRUPT_ZIP",
        `Central Directory entry count (${entries.length}) does not match EOCD (${totalEntries})`,
        resolvedPath
      );
    }

    if (entries.length === 0) {
      throw new ArchiveError(
        "EMPTY_ARCHIVE",
        `ZIP archive contains 0 entries: ${resolvedPath}`,
        resolvedPath
      );
    }

    return {
      filePath: resolvedPath,
      fileSizeBytes: stat.size,
      entries,
    };
  } finally {
    fs.closeSync(fd);
  }
}

/**
 * Extract and decode an entry payload (supports Store method 0 and Deflate method 8).
 */
export function readZipEntry(archivePath, entry, options = {}) {
  const resolvedPath = path.resolve(archivePath);
  const verifyCrc = options.verifyCrc ?? true;
  const fd = fs.openSync(resolvedPath, "r");
  try {
    const stat = fs.fstatSync(fd);
    if (entry.localHeaderOffset + 30 > stat.size) {
      throw new ArchiveError(
        "CORRUPT_ZIP",
        `Local file header out of bounds for ${entry.fileName}`,
        resolvedPath
      );
    }
    const localHdr = readRange(fd, entry.localHeaderOffset, 30);
    if (localHdr.readUInt32LE(0) !== LOC_SIG) {
      throw new ArchiveError(
        "CORRUPT_ZIP",
        `Invalid local file header signature for ${entry.fileName}`,
        resolvedPath
      );
    }
    const nameLen = localHdr.readUInt16LE(26);
    const extraLen = localHdr.readUInt16LE(28);
    const dataOffset = entry.localHeaderOffset + 30 + nameLen + extraLen;
    if (dataOffset + entry.compressedSize > stat.size) {
      throw new ArchiveError(
        "CORRUPT_ZIP",
        `Compressed payload out of bounds for ${entry.fileName}`,
        resolvedPath
      );
    }

    const compressedBuf =
      entry.compressedSize === 0
        ? Buffer.alloc(0)
        : readRange(fd, dataOffset, entry.compressedSize);

    let outBuf;
    if (entry.compressionMethod === METHOD_STORE) {
      outBuf = compressedBuf;
    } else if (entry.compressionMethod === METHOD_DEFLATE) {
      try {
        outBuf = zlib.inflateRawSync(compressedBuf);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        throw new ArchiveError(
          "CORRUPT_ZIP",
          `Failed to inflate entry ${entry.fileName}: ${msg}`,
          resolvedPath
        );
      }
    } else {
      throw new ArchiveError(
        "UNSUPPORTED_COMPRESSION",
        `Unsupported compression method ${entry.compressionMethod} for ${entry.fileName}`,
        resolvedPath
      );
    }

    if (outBuf.length !== entry.uncompressedSize) {
      throw new ArchiveError(
        "CORRUPT_ZIP",
        `Uncompressed size mismatch for ${entry.fileName}: expected ${entry.uncompressedSize}, got ${outBuf.length}`,
        resolvedPath
      );
    }

    if (verifyCrc) {
      const actualCrc = crc32(outBuf);
      if (actualCrc !== entry.crc32) {
        throw new ArchiveError(
          "CORRUPT_ZIP",
          `CRC32 mismatch for ${entry.fileName}: expected 0x${entry.crc32.toString(16)}, got 0x${actualCrc.toString(16)}`,
          resolvedPath
        );
      }
    }

    return outBuf;
  } finally {
    fs.closeSync(fd);
  }
}

function makeBucket() {
  return {
    fileCount: 0,
    compressedBytes: 0,
    uncompressedBytes: 0,
  };
}

function addEntryToBucket(bucket, entry) {
  bucket.fileCount += 1;
  bucket.compressedBytes += entry.compressedSize;
  bucket.uncompressedBytes += entry.uncompressedSize;
}

function detectArchiveType(archivePath, entries) {
  const ext = path.extname(archivePath).toLowerCase();
  const hasAabLayout = entries.some(
    (e) =>
      e.fileName === "BundleConfig.pb" ||
      /^[^/]+\/dex\/classes\d*\.dex$/i.test(e.fileName) ||
      /^[^/]+\/manifest\/AndroidManifest\.xml$/i.test(e.fileName) ||
      /^[^/]+\/resources\.pb$/i.test(e.fileName)
  );
  if (hasAabLayout) return "aab";
  if (ext === ".aab") return "aab";
  return "apk";
}

function classifyNotableNativeLib(libName) {
  const lower = libName.toLowerCase();
  if (lower.includes("sqlcipher") || lower.includes("sqlite")) return "sqlcipher";
  if (lower.includes("hermes")) return "hermes";
  if (lower.includes("reanimated") || lower.includes("worklets")) return "reanimated";
  return null;
}

/**
 * Analyze an APK or AAB archive by inspecting its ZIP Central Directory.
 */
export function analyzeAndroidArchive(archivePath, options = {}) {
  const topN = options.top ?? 15;
  const verifyEntries = Boolean(options.verifyEntries);
  const parsedZip = parseZipCentralDirectory(archivePath);
  const archiveType = detectArchiveType(parsedZip.filePath, parsedZip.entries);

  const fileEntries = parsedZip.entries.filter((e) => !e.isDirectory);
  if (fileEntries.length === 0) {
    throw new ArchiveError(
      "EMPTY_ARCHIVE",
      `Archive contains no files: ${parsedZip.filePath}`,
      parsedZip.filePath
    );
  }

  if (verifyEntries) {
    for (const entry of fileEntries) {
      readZipEntry(parsedZip.filePath, entry, { verifyCrc: true });
    }
  }

  const compression = {
    store: makeBucket(),
    deflate: makeBucket(),
    other: makeBucket(),
  };

  const categories = {
    nativeLibs: makeBucket(),
    dex: makeBucket(),
    jsBundles: makeBucket(),
    assetFonts: makeBucket(),
    assetImages: makeBucket(),
    assetOther: makeBucket(),
    res: makeBucket(),
    resourcesTable: makeBucket(),
    manifest: makeBucket(),
    metaInf: makeBucket(),
    other: makeBucket(),
  };

  /** @type {Record<string, { fileCount: number, compressedBytes: number, uncompressedBytes: number }>} */
  const byAbi = {};
  const notableLibs = {
    sqlcipher: { ...makeBucket(), entries: [] },
    hermes: { ...makeBucket(), entries: [] },
    reanimated: { ...makeBucket(), entries: [] },
  };

  const nativeRegex =
    archiveType === "aab"
      ? /^[^/]+\/lib\/([^/]+)\/([^/]+\.so)$/i
      : /^lib\/([^/]+)\/([^/]+\.so)$/i;
  const dexRegex =
    archiveType === "aab"
      ? /^[^/]+\/dex\/classes\d*\.dex$/i
      : /^classes\d*\.dex$/i;
  const assetsRegex =
    archiveType === "aab" ? /^[^/]+\/assets\/(.+)$/i : /^assets\/(.+)$/i;
  const resRegex = archiveType === "aab" ? /^[^/]+\/res\//i : /^res\//i;
  const resourcesTableRegex =
    archiveType === "aab"
      ? /^[^/]+\/resources\.pb$/i
      : /^resources\.arsc$/i;
  const manifestRegex =
    archiveType === "aab"
      ? /^[^/]+\/manifest\/AndroidManifest\.xml$/i
      : /^AndroidManifest\.xml$/i;

  for (const entry of fileEntries) {
    if (entry.compressionMethod === METHOD_STORE) {
      addEntryToBucket(compression.store, entry);
    } else if (entry.compressionMethod === METHOD_DEFLATE) {
      addEntryToBucket(compression.deflate, entry);
    } else {
      addEntryToBucket(compression.other, entry);
    }

    const p = entry.fileName.replace(/^\/+/, "");
    const nativeMatch = p.match(nativeRegex);
    if (nativeMatch) {
      const abi = nativeMatch[1];
      const libName = nativeMatch[2];
      addEntryToBucket(categories.nativeLibs, entry);
      if (!byAbi[abi]) byAbi[abi] = makeBucket();
      addEntryToBucket(byAbi[abi], entry);

      const notableGroup = classifyNotableNativeLib(libName);
      if (notableGroup) {
        addEntryToBucket(notableLibs[notableGroup], entry);
        notableLibs[notableGroup].entries.push({
          abi,
          fileName: p,
          compressedBytes: entry.compressedSize,
          uncompressedBytes: entry.uncompressedSize,
        });
      }
      continue;
    }

    if (dexRegex.test(p)) {
      addEntryToBucket(categories.dex, entry);
      continue;
    }

    const assetMatch = p.match(assetsRegex);
    if (assetMatch) {
      const inner = assetMatch[1].toLowerCase();
      const ext = path.posix.extname(inner);
      if (
        inner.endsWith(".bundle") ||
        inner.endsWith(".hbc") ||
        inner.endsWith(".js")
      ) {
        addEntryToBucket(categories.jsBundles, entry);
      } else if (FONT_EXTS.has(ext)) {
        addEntryToBucket(categories.assetFonts, entry);
      } else if (IMAGE_EXTS.has(ext)) {
        addEntryToBucket(categories.assetImages, entry);
      } else {
        addEntryToBucket(categories.assetOther, entry);
      }
      continue;
    }

    if (resRegex.test(p)) {
      addEntryToBucket(categories.res, entry);
      continue;
    }

    if (resourcesTableRegex.test(p)) {
      addEntryToBucket(categories.resourcesTable, entry);
      continue;
    }

    if (manifestRegex.test(p)) {
      addEntryToBucket(categories.manifest, entry);
      continue;
    }

    if (
      /^META-INF\//i.test(p) ||
      /^BUNDLE-METADATA\//i.test(p) ||
      p === "BundleConfig.pb"
    ) {
      addEntryToBucket(categories.metaInf, entry);
      continue;
    }

    addEntryToBucket(categories.other, entry);
  }

  const totalCompressedBytes = fileEntries.reduce(
    (acc, e) => acc + e.compressedSize,
    0
  );
  const totalUncompressedBytes = fileEntries.reduce(
    (acc, e) => acc + e.uncompressedSize,
    0
  );

  const bundleAndAssets = {
    fileCount:
      categories.jsBundles.fileCount +
      categories.assetFonts.fileCount +
      categories.assetImages.fileCount +
      categories.assetOther.fileCount,
    compressedBytes:
      categories.jsBundles.compressedBytes +
      categories.assetFonts.compressedBytes +
      categories.assetImages.compressedBytes +
      categories.assetOther.compressedBytes,
    uncompressedBytes:
      categories.jsBundles.uncompressedBytes +
      categories.assetFonts.uncompressedBytes +
      categories.assetImages.uncompressedBytes +
      categories.assetOther.uncompressedBytes,
  };

  const manifestAndMeta = {
    fileCount:
      categories.manifest.fileCount +
      categories.metaInf.fileCount +
      categories.other.fileCount,
    compressedBytes:
      categories.manifest.compressedBytes +
      categories.metaInf.compressedBytes +
      categories.other.compressedBytes,
    uncompressedBytes:
      categories.manifest.uncompressedBytes +
      categories.metaInf.uncompressedBytes +
      categories.other.uncompressedBytes,
  };

  const abiNames = Object.keys(byAbi).sort();
  const maxAbiCompressed = abiNames.reduce(
    (max, abi) => Math.max(max, byAbi[abi].compressedBytes),
    0
  );
  const estimatedMultiAbiSavingsBytes =
    abiNames.length > 1
      ? categories.nativeLibs.compressedBytes - maxAbiCompressed
      : 0;

  const topEntries = [...fileEntries]
    .sort(
      (a, b) =>
        b.compressedSize - a.compressedSize ||
        b.uncompressedSize - a.uncompressedSize
    )
    .slice(0, topN)
    .map((e) => ({
      fileName: e.fileName,
      compressionMethod:
        e.compressionMethod === METHOD_STORE
          ? "store"
          : e.compressionMethod === METHOD_DEFLATE
            ? "deflate"
            : `method-${e.compressionMethod}`,
      compressedBytes: e.compressedSize,
      uncompressedBytes: e.uncompressedSize,
      sharePercent:
        totalCompressedBytes > 0
          ? round((e.compressedSize / totalCompressedBytes) * 100, 2)
          : 0,
    }));

  return {
    ok: true,
    archiveType,
    filePath: parsedZip.filePath,
    fileName: path.basename(parsedZip.filePath),
    fileSizeBytes: parsedZip.fileSizeBytes,
    entryCount: fileEntries.length,
    totalCompressedBytes,
    totalUncompressedBytes,
    zipOverheadBytes: parsedZip.fileSizeBytes - totalCompressedBytes,
    compression,
    categories: {
      ...categories,
      bundleAndAssets,
      manifestAndMeta,
    },
    nativeLibs: {
      ...categories.nativeLibs,
      abiCount: abiNames.length,
      abis: abiNames,
      byAbi,
      notableLibs,
      estimatedMultiAbiSavingsBytes,
    },
    topEntries,
  };
}

/**
 * Compare current archive analysis against a baseline archive analysis.
 */
export function compareArchiveAnalyses(current, baseline) {
  const fields = [
    ["fileSizeBytes", current.fileSizeBytes, baseline.fileSizeBytes],
    [
      "totalCompressedBytes",
      current.totalCompressedBytes,
      baseline.totalCompressedBytes,
    ],
    [
      "totalUncompressedBytes",
      current.totalUncompressedBytes,
      baseline.totalUncompressedBytes,
    ],
    [
      "nativeLibsCompressedBytes",
      current.categories.nativeLibs.compressedBytes,
      baseline.categories.nativeLibs.compressedBytes,
    ],
    [
      "dexCompressedBytes",
      current.categories.dex.compressedBytes,
      baseline.categories.dex.compressedBytes,
    ],
    [
      "jsBundlesCompressedBytes",
      current.categories.jsBundles.compressedBytes,
      baseline.categories.jsBundles.compressedBytes,
    ],
    [
      "bundleAndAssetsCompressedBytes",
      current.categories.bundleAndAssets.compressedBytes,
      baseline.categories.bundleAndAssets.compressedBytes,
    ],
    [
      "resCompressedBytes",
      current.categories.res.compressedBytes,
      baseline.categories.res.compressedBytes,
    ],
    [
      "resourcesTableCompressedBytes",
      current.categories.resourcesTable.compressedBytes,
      baseline.categories.resourcesTable.compressedBytes,
    ],
  ];

  /** @type {Record<string, ReturnType<typeof computeDelta>>} */
  const metrics = {};
  for (const [key, currVal, baseVal] of fields) {
    metrics[key] = computeDelta(currVal, baseVal);
  }

  return {
    baselineFile: baseline.fileName || baseline.filePath || "baseline",
    baselineType: baseline.archiveType || null,
    metrics,
  };
}

function formatBucketLine(label, bucket, totalCompressed) {
  const share =
    totalCompressed > 0
      ? round((bucket.compressedBytes / totalCompressed) * 100, 2).toFixed(2)
      : "0.00";
  return `  ${label.padEnd(22)} ${String(bucket.fileCount).padStart(4)} files | Compressed: ${formatBytes(bucket.compressedBytes).padEnd(27)} (${share.padStart(5)}%) | Uncompressed: ${formatBytes(bucket.uncompressedBytes)}`;
}

/**
 * Format archive analysis + optional baseline comparison into readable text.
 */
export function formatArchiveAnalysisText(analysis) {
  const totalComp = analysis.totalCompressedBytes;
  const lines = [
    `Android ${analysis.archiveType.toUpperCase()} Size Analysis: ${analysis.fileName}`,
    `Path: ${analysis.filePath}`,
    `Archive Size: ${formatBytes(analysis.fileSizeBytes)} | Entries: ${analysis.entryCount} | Compressed: ${formatBytes(totalComp)} | Uncompressed: ${formatBytes(analysis.totalUncompressedBytes)}`,
    `Compression -> Store: ${analysis.compression.store.fileCount} (${formatBytes(analysis.compression.store.compressedBytes)}) | Deflate: ${analysis.compression.deflate.fileCount} (${formatBytes(analysis.compression.deflate.compressedBytes)})`,
    "",
    "Category Breakdown:",
    formatBucketLine("Native Libs (.so)", analysis.categories.nativeLibs, totalComp),
    formatBucketLine("DEX (classes*.dex)", analysis.categories.dex, totalComp),
    formatBucketLine("JS/Hermes Bundles", analysis.categories.jsBundles, totalComp),
    formatBucketLine("Assets: Fonts", analysis.categories.assetFonts, totalComp),
    formatBucketLine("Assets: Images", analysis.categories.assetImages, totalComp),
    formatBucketLine("Assets: Other", analysis.categories.assetOther, totalComp),
    formatBucketLine("Resources (res/)", analysis.categories.res, totalComp),
    formatBucketLine(
      analysis.archiveType === "aab" ? "resources.pb" : "resources.arsc",
      analysis.categories.resourcesTable,
      totalComp
    ),
    formatBucketLine("Manifest", analysis.categories.manifest, totalComp),
    formatBucketLine("META-INF / Metadata", analysis.categories.metaInf, totalComp),
    formatBucketLine("Other", analysis.categories.other, totalComp),
  ];

  if (analysis.nativeLibs.abis.length > 0) {
    lines.push("", "Native Libraries by ABI:");
    for (const abi of analysis.nativeLibs.abis) {
      lines.push(
        formatBucketLine(`  ${abi}`, analysis.nativeLibs.byAbi[abi], totalComp)
      );
    }
    if (analysis.nativeLibs.abiCount > 1) {
      lines.push(
        `  Multi-ABI overhead vs single largest ABI: ~${formatBytes(analysis.nativeLibs.estimatedMultiAbiSavingsBytes)} (AAB / abiFilters potential savings)`
      );
    }
    lines.push("Notable Native Libraries:");
    for (const libGroup of ["sqlcipher", "hermes", "reanimated"]) {
      const info = analysis.nativeLibs.notableLibs[libGroup];
      lines.push(
        `  ${libGroup.padEnd(12)}: ${info.fileCount} files | Compressed: ${formatBytes(info.compressedBytes)} | Uncompressed: ${formatBytes(info.uncompressedBytes)}`
      );
    }
  }

  if (analysis.comparison) {
    lines.push(
      "",
      `Baseline Diff vs ${analysis.comparison.baselineFile}:`
    );
    for (const [key, delta] of Object.entries(analysis.comparison.metrics)) {
      if (delta) {
        lines.push(`  ${key.padEnd(30)}: ${formatDelta(delta)}`);
      }
    }
  }

  if (analysis.topEntries.length > 0) {
    lines.push("", `Top ${analysis.topEntries.length} Largest Entries (by compressed bytes):`);
    for (const item of analysis.topEntries) {
      lines.push(
        `  ${formatBytes(item.compressedBytes).padEnd(26)} (${item.compressionMethod.padEnd(7)}, ${item.sharePercent.toFixed(2)}%, raw ${formatBytes(item.uncompressedBytes)})  ${item.fileName}`
      );
    }
  }

  return lines.join("\n");
}

function getHelpText() {
  return [
    "Usage: node scripts/analyze-android-archive.mjs <archive.apk|archive.aab> [options]",
    "",
    "Options:",
    "  --file <path>           APK or AAB archive path (or pass positionally)",
    "  --baseline <path>       Baseline .apk, .aab, or --json report to diff against",
    "  --top <n>               Number of largest entries to show (default: 15)",
    "  --verify-entries        Inflate & CRC32-verify all Store/Deflate entries",
    "  --json                  Output JSON instead of text",
    "  --out <path>            Write output to file outside repository",
    "  -h, --help              Show help",
  ].join("\n");
}

export function runAnalyzeAndroidArchiveCli(argv = process.argv.slice(2)) {
  let parsed;
  try {
    parsed = parseCliArgs(argv, {
      booleans: ["verify-entries", "json", "help"],
      values: ["file", "baseline", "top", "out"],
      aliases: { h: "help", f: "file", b: "baseline", o: "out" },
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
  const targetFile =
    typeof flags.file === "string" ? flags.file : positionals[0] || null;

  try {
    if (!targetFile) {
      throw new ArchiveError(
        "MISSING_ARGUMENT",
        "Provide an .apk or .aab archive path via positional argument or --file.",
        ""
      );
    }

    const topN = parsePositiveInt(flags.top, "top", 15);
    const analysis = analyzeAndroidArchive(targetFile, {
      top: topN,
      verifyEntries: Boolean(flags["verify-entries"]),
    });

    let comparison = null;
    if (typeof flags.baseline === "string") {
      const baselinePath = path.resolve(flags.baseline);
      if (!fs.existsSync(baselinePath)) {
        throw new ArchiveError(
          "BASELINE_NOT_FOUND",
          `Baseline file not found: ${baselinePath}`,
          baselinePath
        );
      }
      const baselineReport = baselinePath.toLowerCase().endsWith(".json")
        ? JSON.parse(fs.readFileSync(baselinePath, "utf8"))
        : analyzeAndroidArchive(baselinePath, { top: topN });
      comparison = compareArchiveAnalyses(analysis, baselineReport);
    }

    const finalReport = { ...analysis, comparison };
    const outputText = jsonMode
      ? `${JSON.stringify(finalReport, null, 2)}\n`
      : `${formatArchiveAnalysisText(finalReport)}\n`;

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
    const code = err instanceof ArchiveError ? err.code : "ANALYSIS_FAILED";
    const message = err instanceof Error ? err.message : String(err);
    const filePath = err instanceof ArchiveError ? err.filePath : targetFile || "";

    if (jsonMode) {
      process.stderr.write(
        `${JSON.stringify({ ok: false, error: { code, message, filePath } }, null, 2)}\n`
      );
    } else {
      process.stderr.write(`Error [${code}]: ${message}\n`);
    }
    return 1;
  }
}

if (isExecutedAsMain(import.meta.url)) {
  process.exitCode = runAnalyzeAndroidArchiveCli();
}
