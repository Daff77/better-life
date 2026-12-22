import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { spawnSync } from "node:child_process";

import {
  PHASE2_BASELINE,
  compareExportReports,
  measureExportDir,
} from "../../scripts/measure-export.mjs";
import {
  ArchiveError,
  analyzeAndroidArchive,
  compareArchiveAnalyses,
  crc32,
  parseZipCentralDirectory,
  readZipEntry,
} from "../../scripts/analyze-android-archive.mjs";
import {
  DEFAULT_PACKAGE_NAME,
  classifyDeviceRam,
  parseAdbDevices,
  parseAmStartOutput,
  parseDumpsysCpuinfo,
  parseDumpsysGfxinfo,
  parseDumpsysMeminfo,
  parseProcMeminfo,
  parseTopOutput,
  resolveAdbBinary,
  selectTargetDevice,
} from "../../scripts/adb-profile.mjs";
import { computeStats } from "../../scripts/lib/utils.mjs";

const MOBILE_ROOT = path.resolve(__dirname, "..", "..");
const SCRIPTS_DIR = path.join(MOBILE_ROOT, "scripts");

function makeTempDir(prefix: string): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function runNodeScript(
  scriptName: string,
  args: string[],
  envOverrides?: Record<string, string | undefined>
) {
  const scriptPath = path.join(SCRIPTS_DIR, scriptName);
  const env = envOverrides ? { ...process.env, ...envOverrides } : process.env;
  if (envOverrides) {
    for (const [k, v] of Object.entries(envOverrides)) {
      if (v === undefined) delete env[k];
    }
  }
  return spawnSync(process.execPath, [scriptPath, ...args], {
    cwd: MOBILE_ROOT,
    env,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
}

interface ZipSpecEntry {
  name: string;
  data: Buffer;
  method: 0 | 8;
}

/**
 * Pure Node.js ZIP builder producing valid Store (0) & Deflate (8) archives for tests.
 */
function buildSyntheticZip(entries: ZipSpecEntry[]): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, "utf8");
    const raw = entry.data;
    const checksum = crc32(raw);
    const compressed =
      entry.method === 8 ? zlib.deflateRawSync(raw) : raw;

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4); // version needed
    localHeader.writeUInt16LE(0x0800, 6); // UTF-8 flag
    localHeader.writeUInt16LE(entry.method, 8);
    localHeader.writeUInt16LE(0, 10); // mod time
    localHeader.writeUInt16LE(0x5421, 12); // mod date
    localHeader.writeUInt32LE(checksum, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(raw.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28); // extra len

    localParts.push(localHeader, nameBuf, compressed);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4); // version made by
    centralHeader.writeUInt16LE(20, 6); // version needed
    centralHeader.writeUInt16LE(0x0800, 8); // UTF-8 flag
    centralHeader.writeUInt16LE(entry.method, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0x5421, 14);
    centralHeader.writeUInt32LE(checksum, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(raw.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressed.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDir, eocd]);
}

function writeSyntheticExportFixture(rootDir: string, sizes: {
  androidHbc: number;
  iosHbc: number;
  webCommon: number;
  webEntry: number;
  webRoute: number;
  webCss: number;
  fontAsset: number;
  imageAsset: number;
}) {
  const writeSized = (rel: string, byteLen: number) => {
    const full = path.join(rootDir, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, Buffer.alloc(byteLen, 0x61));
  };

  writeSized("_expo/static/js/android/entry-abc123.hbc", sizes.androidHbc);
  writeSized("_expo/static/js/ios/entry-def456.hbc", sizes.iosHbc);
  writeSized("_expo/static/js/web/__common-111.js", sizes.webCommon);
  writeSized("_expo/static/js/web/entry-222.js", sizes.webEntry);
  writeSized("_expo/static/js/web/meals-333.js", sizes.webRoute);
  writeSized("_expo/static/css/web-444.css", sizes.webCss);
  writeSized("assets/font111hash", sizes.fontAsset);
  writeSized("assets/img222hash", sizes.imageAsset);
  writeSized("assets/assets/fonts/Urbanist-Regular.font111.ttf", sizes.fontAsset);
  writeSized("assets/assets/images/meals/lunch.img222.png", sizes.imageAsset);

  const html = [
    "<!doctype html><html><head>",
    '<link rel="stylesheet" href="/_expo/static/css/web-444.css">',
    "</head><body>",
    '<script src="/_expo/static/js/web/__common-111.js" defer></script>',
    '<script src="/_expo/static/js/web/entry-222.js" defer></script>',
    "</body></html>",
  ].join("");
  fs.writeFileSync(path.join(rootDir, "index.html"), html, "utf8");

  const metadata = {
    version: 0,
    bundler: "metro",
    fileMetadata: {
      android: {
        bundle: "_expo/static/js/android/entry-abc123.hbc",
        assets: [
          { path: "assets/font111hash", ext: "ttf" },
          { path: "assets/img222hash", ext: "png" },
        ],
      },
      ios: {
        bundle: "_expo/static/js/ios/entry-def456.hbc",
        assets: [{ path: "assets/img222hash", ext: "png" }],
      },
    },
  };
  fs.writeFileSync(
    path.join(rootDir, "metadata.json"),
    JSON.stringify(metadata),
    "utf8"
  );
}

describe("Phase 3 release measurement tools", () => {
  describe("measure-export.mjs", () => {
    it("measures the Phase 2 reference export dir when present with exact byte counts", (t) => {
      const phase2Dir = path.join(
        os.tmpdir(),
        "better-life-phase2-3303564d-534e-4bbc-bf85-71d90c5ad1f6"
      );
      if (!fs.existsSync(phase2Dir)) {
        t.skip("Phase 2 export directory is not present in OS temp on this machine");
        return;
      }

      const report = measureExportDir(phase2Dir);
      assert.equal(report.android.bytes, 6436377);
      assert.equal(report.android.hbcBytes, 6436377);
      assert.equal(report.ios.bytes, 6437300);
      assert.equal(report.ios.hbcBytes, 6437300);
      assert.ok(report.web.jsBytes > 0);
      assert.ok(report.web.cssBytes > 0);
      assert.ok(report.web.htmlBytes > 0);
      assert.ok(report.assets.bytes > 0);

      const categorySum =
        report.android.bytes +
        report.ios.bytes +
        report.web.jsBytes +
        report.web.cssBytes +
        report.web.htmlBytes +
        report.assets.bytes +
        report.sourcemaps.bytes +
        report.other.bytes;
      assert.equal(categorySum, report.totals.totalBytes);

      const comparison = compareExportReports(report, PHASE2_BASELINE);
      assert.ok(comparison.metrics.androidHermesBytes);
      assert.ok(comparison.metrics.iosHermesBytes);
      assert.equal(comparison.metrics.androidHermesBytes.deltaBytes, 0);
      assert.equal(comparison.metrics.androidHermesBytes.deltaPercent, 0);
      assert.equal(comparison.metrics.iosHermesBytes.deltaBytes, 0);
      assert.equal(comparison.metrics.iosHermesBytes.deltaPercent, 0);
    });

    it("measures synthetic exports, computes baseline diffs, writes external --out, and blocks repo --out", () => {
      const tmpBase = makeTempDir("bl-measure-export-test-");
      try {
        const exportA = path.join(tmpBase, "export-a");
        const exportB = path.join(tmpBase, "export-b");
        writeSyntheticExportFixture(exportA, {
          androidHbc: 6000000,
          iosHbc: 6000000,
          webCommon: 200000,
          webEntry: 100000,
          webRoute: 50000,
          webCss: 12000,
          fontAsset: 40000,
          imageAsset: 80000,
        });
        writeSyntheticExportFixture(exportB, {
          androidHbc: 5400000,
          iosHbc: 5500000,
          webCommon: 180000,
          webEntry: 90000,
          webRoute: 40000,
          webCss: 10000,
          fontAsset: 40000,
          imageAsset: 60000,
        });

        const reportB = measureExportDir(exportB);
        assert.equal(reportB.android.bytes, 5400000);
        assert.equal(reportB.ios.bytes, 5500000);
        assert.equal(reportB.web.initialJsBytes, 270000);
        assert.equal(reportB.web.routeJsBytes, 40000);
        assert.equal(reportB.web.jsBytes, 310000);
        assert.equal(reportB.web.cssBytes, 10000);
        assert.equal(reportB.android.metadataReferencedAssetBytes, 100000);
        assert.equal(reportB.ios.metadataReferencedAssetBytes, 60000);

        const jsonOutPath = path.join(tmpBase, "out", "report-a.json");
        const cliA = runNodeScript("measure-export.mjs", [
          "--dir",
          exportA,
          "--phase2-baseline",
          "--json",
          "--out",
          jsonOutPath,
        ]);
        assert.equal(cliA.status, 0, cliA.stderr);
        const parsedA = JSON.parse(fs.readFileSync(jsonOutPath, "utf8"));
        assert.equal(parsedA.android.bytes, 6000000);
        assert.equal(
          parsedA.comparison.metrics.androidHermesBytes.deltaBytes,
          6000000 - 6436377
        );

        const cliB = runNodeScript("measure-export.mjs", [
          "--dir",
          exportB,
          "--baseline-json",
          jsonOutPath,
          "--json",
        ]);
        assert.equal(cliB.status, 0, cliB.stderr);
        const parsedB = JSON.parse(cliB.stdout);
        assert.equal(
          parsedB.comparison.metrics.androidHermesBytes.deltaBytes,
          -600000
        );
        assert.equal(
          parsedB.comparison.metrics.androidHermesBytes.deltaPercent,
          -10
        );

        const cliDirDiff = runNodeScript("measure-export.mjs", [
          "--dir",
          exportB,
          "--baseline-dir",
          exportA,
        ]);
        assert.equal(cliDirDiff.status, 0, cliDirDiff.stderr);
        assert.match(cliDirDiff.stdout, /Baseline Comparison/);

        const repoOutAttempt = runNodeScript("measure-export.mjs", [
          "--dir",
          exportB,
          "--out",
          path.join(MOBILE_ROOT, "forbidden-report.json"),
        ]);
        assert.notEqual(repoOutAttempt.status, 0);
        assert.match(repoOutAttempt.stderr, /Refusing to write/);

        const missingDirRes = runNodeScript("measure-export.mjs", [
          "--dir",
          path.join(tmpBase, "does-not-exist"),
          "--json",
        ]);
        assert.notEqual(missingDirRes.status, 0);
        const errPayload = JSON.parse(missingDirRes.stderr);
        assert.equal(errPayload.ok, false);
      } finally {
        fs.rmSync(tmpBase, { recursive: true, force: true });
      }
    });
  });

  describe("analyze-android-archive.mjs", () => {
    it("analyzes synthetic multi-ABI APK and single-ABI AAB (Store & Deflate) and diffs them", () => {
      const tmpBase = makeTempDir("bl-archive-test-");
      try {
        const apkPath = path.join(tmpBase, "better-life-universal.apk");
        const aabPath = path.join(tmpBase, "better-life-release.aab");

        const repText = (fill: string, len: number) =>
          Buffer.from(fill.repeat(Math.ceil(len / fill.length)).slice(0, len), "utf8");

        const apkEntries: ZipSpecEntry[] = [
          {
            name: "AndroidManifest.xml",
            data: repText("MANIFEST_BINARY_", 2048),
            method: 8,
          },
          {
            name: "resources.arsc",
            data: repText("ARSC_TABLE_", 8192),
            method: 0,
          },
          {
            name: "classes.dex",
            data: repText("DEX1_", 24000),
            method: 8,
          },
          {
            name: "classes2.dex",
            data: repText("DEX2_", 12000),
            method: 8,
          },
          {
            name: "assets/index.android.bundle",
            data: repText("HERMES_BYTECODE_", 40000),
            method: 0,
          },
          {
            name: "assets/fonts/Urbanist-Regular.ttf",
            data: repText("TTF_FONT_", 10000),
            method: 8,
          },
          {
            name: "assets/images/meal.png",
            data: repText("PNG_BYTES_", 6000),
            method: 0,
          },
          {
            name: "assets/config.json",
            data: Buffer.from('{"env":"prod"}', "utf8"),
            method: 8,
          },
          {
            name: "res/drawable-xxhdpi/splash.png",
            data: repText("SPLASH_PNG_", 5000),
            method: 0,
          },
          {
            name: "META-INF/CERT.SF",
            data: repText("SIG_", 1024),
            method: 8,
          },
          {
            name: "lib/arm64-v8a/libsqlcipher.so",
            data: repText("ARM64_SQLCIPHER_", 18000),
            method: 8,
          },
          {
            name: "lib/arm64-v8a/libhermes.so",
            data: repText("ARM64_HERMES_", 16000),
            method: 8,
          },
          {
            name: "lib/arm64-v8a/libreanimated.so",
            data: repText("ARM64_REANIMATED_", 12000),
            method: 8,
          },
          {
            name: "lib/armeabi-v7a/libsqlcipher.so",
            data: repText("ARM32_SQLCIPHER_", 14000),
            method: 8,
          },
          {
            name: "lib/armeabi-v7a/libhermes.so",
            data: repText("ARM32_HERMES_", 13000),
            method: 8,
          },
          {
            name: "lib/x86_64/libhermes.so",
            data: repText("X64_HERMES_", 15000),
            method: 8,
          },
        ];

        const aabEntries: ZipSpecEntry[] = [
          {
            name: "BundleConfig.pb",
            data: Buffer.from("BUNDLE_CONFIG_PROTO", "utf8"),
            method: 8,
          },
          {
            name: "base/manifest/AndroidManifest.xml",
            data: repText("MANIFEST_PROTO_", 2048),
            method: 8,
          },
          {
            name: "base/resources.pb",
            data: repText("RES_PB_", 7000),
            method: 8,
          },
          {
            name: "base/dex/classes.dex",
            data: repText("DEX1_", 20000),
            method: 8,
          },
          {
            name: "base/assets/index.android.bundle",
            data: repText("HERMES_BYTECODE_", 36000),
            method: 8,
          },
          {
            name: "base/assets/fonts/Urbanist-Regular.ttf",
            data: repText("TTF_FONT_", 10000),
            method: 8,
          },
          {
            name: "base/res/drawable-xxhdpi/splash.png",
            data: repText("SPLASH_PNG_", 5000),
            method: 0,
          },
          {
            name: "base/lib/arm64-v8a/libsqlcipher.so",
            data: repText("ARM64_SQLCIPHER_", 18000),
            method: 8,
          },
          {
            name: "base/lib/arm64-v8a/libhermes.so",
            data: repText("ARM64_HERMES_", 16000),
            method: 8,
          },
          {
            name: "base/lib/arm64-v8a/libreanimated.so",
            data: repText("ARM64_REANIMATED_", 12000),
            method: 8,
          },
        ];

        fs.writeFileSync(apkPath, buildSyntheticZip(apkEntries));
        fs.writeFileSync(aabPath, buildSyntheticZip(aabEntries));

        const apkAnalysis = analyzeAndroidArchive(apkPath, { verifyEntries: true });
        assert.equal(apkAnalysis.archiveType, "apk");
        assert.equal(apkAnalysis.entryCount, apkEntries.length);
        assert.ok(apkAnalysis.compression.store.fileCount >= 3);
        assert.ok(apkAnalysis.compression.deflate.fileCount >= 10);
        assert.deepEqual(apkAnalysis.nativeLibs.abis, [
          "arm64-v8a",
          "armeabi-v7a",
          "x86_64",
        ]);
        assert.equal(apkAnalysis.nativeLibs.notableLibs.sqlcipher.fileCount, 2);
        assert.equal(apkAnalysis.nativeLibs.notableLibs.hermes.fileCount, 3);
        assert.equal(apkAnalysis.nativeLibs.notableLibs.reanimated.fileCount, 1);
        assert.equal(apkAnalysis.categories.dex.uncompressedBytes, 36000);
        assert.equal(apkAnalysis.categories.jsBundles.uncompressedBytes, 40000);
        assert.equal(apkAnalysis.categories.assetFonts.uncompressedBytes, 10000);
        assert.equal(apkAnalysis.categories.assetImages.uncompressedBytes, 6000);
        assert.equal(apkAnalysis.categories.res.uncompressedBytes, 5000);
        assert.equal(apkAnalysis.categories.resourcesTable.uncompressedBytes, 8192);
        assert.ok(apkAnalysis.nativeLibs.estimatedMultiAbiSavingsBytes > 0);

        const categoryCompressedSum =
          apkAnalysis.categories.nativeLibs.compressedBytes +
          apkAnalysis.categories.dex.compressedBytes +
          apkAnalysis.categories.jsBundles.compressedBytes +
          apkAnalysis.categories.assetFonts.compressedBytes +
          apkAnalysis.categories.assetImages.compressedBytes +
          apkAnalysis.categories.assetOther.compressedBytes +
          apkAnalysis.categories.res.compressedBytes +
          apkAnalysis.categories.resourcesTable.compressedBytes +
          apkAnalysis.categories.manifest.compressedBytes +
          apkAnalysis.categories.metaInf.compressedBytes +
          apkAnalysis.categories.other.compressedBytes;
        assert.equal(categoryCompressedSum, apkAnalysis.totalCompressedBytes);

        // Verify readZipEntry decodes deflated config.json exactly
        const parsedApk = analyzeAndroidArchive(apkPath);
        assert.equal(parsedApk.topEntries[0].fileName, "assets/index.android.bundle");
        const rawDir = parseZipCentralDirectory(apkPath);
        const configEntry = rawDir.entries.find(
          (e: { fileName: string }) => e.fileName === "assets/config.json"
        );
        assert.ok(configEntry);
        const decodedConfig = readZipEntry(apkPath, configEntry);
        assert.equal(decodedConfig.toString("utf8"), '{"env":"prod"}');

        const archiveOutPath = path.join(tmpBase, "apk-report.json");
        const cliArchiveOut = runNodeScript("analyze-android-archive.mjs", [
          apkPath,
          "--json",
          "--out",
          archiveOutPath,
        ]);
        assert.equal(cliArchiveOut.status, 0, cliArchiveOut.stderr);
        assert.ok(fs.existsSync(archiveOutPath));

        const repoOutAttempt = runNodeScript("analyze-android-archive.mjs", [
          apkPath,
          "--out",
          path.join(MOBILE_ROOT, "forbidden-archive.json"),
        ]);
        assert.notEqual(repoOutAttempt.status, 0);
        assert.match(repoOutAttempt.stderr, /Refusing to write/);

        const aabAnalysis = analyzeAndroidArchive(aabPath, { verifyEntries: true });
        assert.equal(aabAnalysis.archiveType, "aab");
        assert.deepEqual(aabAnalysis.nativeLibs.abis, ["arm64-v8a"]);
        assert.equal(aabAnalysis.nativeLibs.estimatedMultiAbiSavingsBytes, 0);
        assert.equal(aabAnalysis.categories.dex.uncompressedBytes, 20000);
        assert.equal(aabAnalysis.categories.jsBundles.uncompressedBytes, 36000);
        assert.equal(aabAnalysis.categories.resourcesTable.uncompressedBytes, 7000);

        const diff = compareArchiveAnalyses(aabAnalysis, apkAnalysis);
        assert.ok(diff.metrics.fileSizeBytes);
        assert.ok(diff.metrics.nativeLibsCompressedBytes);
        assert.ok(diff.metrics.fileSizeBytes.deltaBytes < 0);
        assert.ok(diff.metrics.nativeLibsCompressedBytes.deltaBytes < 0);

        const cliDiff = runNodeScript("analyze-android-archive.mjs", [
          aabPath,
          "--baseline",
          apkPath,
          "--json",
        ]);
        assert.equal(cliDiff.status, 0, cliDiff.stderr);
        const cliJson = JSON.parse(cliDiff.stdout);
        assert.equal(cliJson.archiveType, "aab");
        assert.ok(cliJson.comparison.metrics.fileSizeBytes.deltaBytes < 0);
      } finally {
        fs.rmSync(tmpBase, { recursive: true, force: true });
      }
    });

    it("fails cleanly on missing, empty, or corrupt archives with zero fake sizes", () => {
      const tmpBase = makeTempDir("bl-archive-invalid-");
      try {
        const missingPath = path.join(tmpBase, "missing.apk");
        assert.throws(
          () => analyzeAndroidArchive(missingPath),
          (err: unknown) =>
            err instanceof ArchiveError && err.code === "FILE_NOT_FOUND"
        );

        const emptyPath = path.join(tmpBase, "empty.apk");
        fs.writeFileSync(emptyPath, Buffer.alloc(0));
        assert.throws(
          () => analyzeAndroidArchive(emptyPath),
          (err: unknown) =>
            err instanceof ArchiveError && err.code === "EMPTY_FILE"
        );

        const corruptPath = path.join(tmpBase, "corrupt.aab");
        fs.writeFileSync(corruptPath, Buffer.from("NOT_A_VALID_ZIP_ARCHIVE_DATA_12345"));
        const cliCorrupt = runNodeScript("analyze-android-archive.mjs", [
          corruptPath,
          "--json",
        ]);
        assert.notEqual(cliCorrupt.status, 0);
        const payload = JSON.parse(cliCorrupt.stderr);
        assert.equal(payload.ok, false);
        assert.equal(payload.error.code, "INVALID_ZIP");
      } finally {
        fs.rmSync(tmpBase, { recursive: true, force: true });
      }
    });
  });

  describe("adb-profile.mjs", () => {
    it("fails cleanly without fabricated metrics when adb or device is unavailable", () => {
      const missingLookup = resolveAdbBinary({
        env: { PATH: "" },
        existsSync: () => false,
        isWindows: true,
      });
      assert.equal(missingLookup.found, false);
      assert.equal(missingLookup.path, null);

      const tmpEmptyPath = makeTempDir("bl-no-adb-");
      try {
        const res = runNodeScript(
          "adb-profile.mjs",
          ["--json"],
          {
            PATH: tmpEmptyPath,
            Path: tmpEmptyPath,
            LOCALAPPDATA: tmpEmptyPath,
            ANDROID_HOME: undefined,
            ANDROID_SDK_ROOT: undefined,
            HOME: tmpEmptyPath,
            USERPROFILE: tmpEmptyPath,
          }
        );
        assert.notEqual(res.status, 0);
        const parsed = JSON.parse(res.stderr);
        assert.equal(parsed.ok, false);
        assert.equal(parsed.status, "unavailable");
        assert.equal(parsed.isLiveDevice, false);
        assert.equal(parsed.errorCode, "ADB_NOT_FOUND");
        assert.equal(parsed.metrics, null);
      } finally {
        fs.rmSync(tmpEmptyPath, { recursive: true, force: true });
      }

      assert.throws(
        () => selectTargetDevice([], null),
        (err: { code?: string }) => err.code === "NO_DEVICE_CONNECTED"
      );
      assert.throws(
        () =>
          selectTargetDevice(
            [{ serial: "ABC123", state: "unauthorized" }],
            null
          ),
        (err: { code?: string }) => err.code === "DEVICE_NOT_READY"
      );
      assert.throws(
        () =>
          selectTargetDevice(
            [
              { serial: "DEV1", state: "device" },
              { serial: "DEV2", state: "device" },
            ],
            null
          ),
        (err: { code?: string }) => err.code === "MULTIPLE_DEVICES"
      );
    });

    it("parses adb devices, /proc/meminfo, low-end 3-4 GB RAM, am start -W, meminfo, cpuinfo/top, and gfxinfo fixtures", () => {
      const devicesOutput = [
        "List of devices attached",
        "* daemon started successfully",
        "R58N12345AB            device product:a14nsxx model:SM_A145F device:a14 transport_id:2",
        "emulator-5554          unauthorized transport_id:3",
      ].join("\n");
      const parsedDevices = parseAdbDevices(devicesOutput);
      assert.equal(parsedDevices.length, 2);
      assert.equal(parsedDevices[0].serial, "R58N12345AB");
      assert.equal(parsedDevices[0].state, "device");
      assert.equal(parsedDevices[0].model, "SM_A145F");
      assert.equal(parsedDevices[1].state, "unauthorized");

      const selected = selectTargetDevice(parsedDevices, null);
      assert.equal(selected.serial, "R58N12345AB");

      const procMem4Gb = parseProcMeminfo(
        [
          "MemTotal:        3814216 kB",
          "MemFree:          184320 kB",
          "MemAvailable:    1420544 kB",
          "Buffers:           42100 kB",
          "Cached:          1104200 kB",
          "SwapTotal:       2097148 kB",
          "SwapFree:        1542100 kB",
        ].join("\n")
      );
      const cls4Gb = classifyDeviceRam(procMem4Gb);
      assert.equal(cls4Gb.isLowRamTarget, true);
      assert.equal(cls4Gb.ramTier, "low-ram-4gb");
      assert.ok(cls4Gb.totalRamMb !== null);
      assert.ok(cls4Gb.totalRamMb > 3600 && cls4Gb.totalRamMb < 4000);

      const cls3Gb = classifyDeviceRam(
        parseProcMeminfo("MemTotal: 2918400 kB\nMemAvailable: 950272 kB\n")
      );
      assert.equal(cls3Gb.isLowRamTarget, true);
      assert.equal(cls3Gb.ramTier, "low-ram-3gb");

      const cls8Gb = classifyDeviceRam(
        parseProcMeminfo("MemTotal: 7854080 kB\nMemAvailable: 4200000 kB\n")
      );
      assert.equal(cls8Gb.isLowRamTarget, false);
      assert.equal(cls8Gb.ramTier, "high-ram-8gb+");

      const coldStart = parseAmStartOutput(
        [
          "Stopping: com.daff77.betterlife",
          "Starting: Intent { cmp=com.daff77.betterlife/.MainActivity }",
          "Status: ok",
          "LaunchState: COLD",
          "Activity: com.daff77.betterlife/.MainActivity",
          "ThisTime: 1840",
          "TotalTime: 1840",
          "WaitTime: 1862",
          "Complete",
          "Displayed com.daff77.betterlife/.MainActivity: +1s840ms",
        ].join("\n")
      );
      assert.equal(coldStart.launchState, "COLD");
      assert.equal(coldStart.thisTimeMs, 1840);
      assert.equal(coldStart.totalTimeMs, 1840);
      assert.equal(coldStart.waitTimeMs, 1862);
      assert.equal(coldStart.displayedMs, 1840);

      const warmStart = parseAmStartOutput(
        [
          "Status: ok",
          "LaunchState: WARM",
          "Activity: com.daff77.betterlife/.MainActivity",
          "ThisTime: 620",
          "TotalTime: 620",
          "WaitTime: 635",
          "Displayed com.daff77.betterlife/.MainActivity: +620ms",
        ].join("\n")
      );
      assert.equal(warmStart.launchState, "WARM");
      assert.equal(warmStart.totalTimeMs, 620);
      assert.equal(warmStart.displayedMs, 620);

      const hotStart = parseAmStartOutput(
        [
          "Status: ok",
          "LaunchState: HOT",
          "Activity: com.daff77.betterlife/.MainActivity",
          "ThisTime: 215",
          "TotalTime: 215",
          "WaitTime: 229",
        ].join("\n")
      );
      assert.equal(hotStart.launchState, "HOT");
      assert.equal(hotStart.totalTimeMs, 215);
      assert.equal(hotStart.displayedMs, null);

      const stats = computeStats([1840, 1790, 1920, 1810, 2100]);
      assert.ok(stats);
      assert.deepEqual(
        { min: stats.min, median: stats.median, p95: stats.p95, max: stats.max },
        { min: 1790, median: 1840, p95: 2100, max: 2100 }
      );

      const dumpsysMemText = [
        "** MEMINFO in pid 12345 [com.daff77.betterlife] **",
        "                   Pss  Private  Private  SwapPss     Heap     Heap     Heap",
        "                 Total    Dirty    Clean    Dirty     Size    Alloc     Free",
        "                ------   ------   ------   ------   ------   ------   ------",
        "  Native Heap    42150    41980       12     1200    65536    48210    17326",
        "  Dalvik Heap    18420    18100       40      320    32768    21400    11368",
        "      Gfx dev    12800    12800        0        0",
        "   EGL mtrack    14200    14200        0        0",
        "    GL mtrack     6400     6400        0        0",
        "        TOTAL   153610   118594    27918     1520    98304    69610    28694",
        "",
        " App Summary",
        "                       Pss(KB)                        Rss(KB)",
        "                        ------                         ------",
        "           Java Heap:    22310                          48120",
        "         Native Heap:    41980                          45200",
        "                Code:    27930                          94100",
        "               Stack:     1420                           1420",
        "            Graphics:    33400                          33400",
        "       Private Other:    20500",
        "              System:     6070",
        "",
        "           TOTAL PSS:   153610            TOTAL RSS:   234820       TOTAL SWAP PSS:     1520",
      ].join("\n");
      const parsedMem = parseDumpsysMeminfo(dumpsysMemText);
      assert.equal(parsedMem.pid, 12345);
      assert.equal(parsedMem.processName, DEFAULT_PACKAGE_NAME);
      assert.equal(parsedMem.totalPssKb, 153610);
      assert.equal(parsedMem.totalRssKb, 234820);
      assert.equal(parsedMem.totalSwapPssKb, 1520);
      assert.equal(parsedMem.nativeHeap.pssKb, 42150);
      assert.equal(parsedMem.nativeHeap.heapAllocKb, 48210);
      assert.equal(parsedMem.dalvikHeap.pssKb, 18420);
      assert.equal(parsedMem.graphics.totalKb, 33400);
      assert.equal(parsedMem.graphics.eglMtrackKb, 14200);
      assert.equal(parsedMem.graphics.glMtrackKb, 6400);
      assert.equal(parsedMem.graphics.gfxDevKb, 12800);

      const cpuText = [
        "Load: 4.12 / 3.89 / 3.45",
        "CPU usage from 12456ms to 2345ms ago:",
        "  18.5% 12345/com.daff77.betterlife: 12.2% user + 6.3% kernel / faults: 420 minor",
        "  6.5% 892/surfaceflinger: 4.1% user + 2.4% kernel",
        "34.2% TOTAL: 21.1% user + 12.0% kernel + 0.4% iowait",
      ].join("\n");
      const parsedCpu = parseDumpsysCpuinfo(cpuText, DEFAULT_PACKAGE_NAME);
      assert.deepEqual(parsedCpu.loadAverage, [4.12, 3.89, 3.45]);
      assert.equal(parsedCpu.appCpuPercent, 18.5);
      assert.equal(parsedCpu.totalCpuPercent, 34.2);

      const topText = [
        "400%cpu  42%user   0%nice  18%sys 335%idle   2%iow   0%irq   3%sirq   0%host",
        "  PID USER         PR  NI VIRT  RES  SHR S[%CPU] %MEM     TIME+ ARGS",
        "12345 u0_a214      10 -10 1.8G 165M 110M S 24.4   4.4   0:12.45 com.daff77.betterlife",
      ].join("\n");
      const parsedTop = parseTopOutput(topText, DEFAULT_PACKAGE_NAME);
      assert.equal(parsedTop.cpuCapacityPercent, 400);
      assert.equal(parsedTop.totalLoadNormalizedPercent, 16.25);
      assert.equal(parsedTop.appCpuPercentRaw, 24.4);
      assert.equal(parsedTop.appCpuPercentNormalized, 6.1);

      const topGluedText = [
        "400%cpu  90%user   0%nice  15%sys 295%idle   0%iow   0%irq   0%sirq   0%host",
        "  PID USER         PR  NI VIRT  RES  SHR S[%CPU] %MEM     TIME+ ARGS",
        "12345 u0_a214      10 -10 1.8G 165M 110M R104.2  4.4   0:12.45 com.daff77.betterlife",
      ].join("\n");
      const parsedGluedTop = parseTopOutput(topGluedText, DEFAULT_PACKAGE_NAME);
      assert.equal(parsedGluedTop.appCpuPercentRaw, 104.2);
      assert.equal(parsedGluedTop.appCpuPercentNormalized, 26.05);

      const gfxText = [
        "** Graphics info for pid 12345 [com.daff77.betterlife] **",
        "Total frames rendered: 420",
        "Janky frames: 18 (4.29%)",
        "50th percentile: 7ms",
        "90th percentile: 13ms",
        "95th percentile: 16ms",
        "99th percentile: 24ms",
        "Number Missed Vsync: 4",
        "Number High input latency: 1",
        "Number Slow UI thread: 9",
        "Number Slow bitmap uploads: 2",
        "Number Slow issue draw commands: 5",
        "Number Frame deadline missed: 3",
      ].join("\n");
      const parsedGfx = parseDumpsysGfxinfo(gfxText);
      assert.equal(parsedGfx.totalFramesRendered, 420);
      assert.equal(parsedGfx.jankyFrames, 18);
      assert.equal(parsedGfx.jankPercent, 4.29);
      assert.deepEqual(parsedGfx.percentilesMs, {
        p50: 7,
        p90: 13,
        p95: 16,
        p99: 24,
      });
      assert.equal(parsedGfx.within60FpsP95Budget, true);
      assert.deepEqual(parsedGfx.jankBreakdown, {
        missedVsync: 4,
        highInputLatency: 1,
        slowUiThread: 9,
        slowBitmapUploads: 2,
        slowIssueDrawCommands: 5,
        frameDeadlineMissed: 3,
      });

      // Validate --parse-fixtures CLI mode explicitly marks isLiveDevice: false
      const fixDir = makeTempDir("bl-adb-fixtures-");
      try {
        fs.writeFileSync(
          path.join(fixDir, "proc-meminfo.txt"),
          "MemTotal: 3814216 kB\nMemAvailable: 1420544 kB\n"
        );
        fs.writeFileSync(
          path.join(fixDir, "am-start-cold.txt"),
          "Status: ok\nLaunchState: COLD\nThisTime: 1840\nTotalTime: 1840\nWaitTime: 1862\n"
        );
        fs.writeFileSync(path.join(fixDir, "dumpsys-meminfo.txt"), dumpsysMemText);
        fs.writeFileSync(path.join(fixDir, "dumpsys-cpuinfo.txt"), cpuText);
        fs.writeFileSync(path.join(fixDir, "top.txt"), topText);
        fs.writeFileSync(path.join(fixDir, "dumpsys-gfxinfo.txt"), gfxText);

        const fixCli = runNodeScript("adb-profile.mjs", [
          "--parse-fixtures",
          fixDir,
          "--json",
        ]);
        assert.equal(fixCli.status, 0, fixCli.stderr);
        const fixJson = JSON.parse(fixCli.stdout);
        assert.equal(fixJson.ok, true);
        assert.equal(fixJson.isLiveDevice, false);
        assert.equal(fixJson.source, "fixtures");
        assert.equal(fixJson.device.systemMemory.classification.isLowRamTarget, true);
        assert.equal(fixJson.metrics.startup.cold.totalTimeMs.median, 1840);
        assert.equal(fixJson.metrics.ram.totalPssKb, 153610);
        assert.equal(fixJson.metrics.gfx.jankyFrames, 18);
      } finally {
        fs.rmSync(fixDir, { recursive: true, force: true });
      }
    });
  });
});
