# Better Life Mobile — Release Profiling & Size Measurement Runbook

Reproducible release measurement tools live under `mobile/scripts/` with zero external npm dependencies (shortcut scripts: `npm run measure:export`, `npm run analyze:android`, `npm run profile:adb` in `mobile/`). All temporary exports and saved JSON/text reports must stay outside the repository (e.g. in OS temp); the scripts refuse `--out` paths inside the repository tree.

---

## 1. Exported Bundle Measurement (`measure-export.mjs`)

Measures Android Hermes (`.hbc`/`.js`), iOS (`.hbc`/`.js`), Web JS/CSS/HTML chunks, assets, and totals, and computes byte and percentage deltas against a baseline.

**Phase 2 Reference Baseline (`--phase2-baseline`, enabled by default):**
- Android Hermes bytecode (`_expo/static/js/android/entry-*.hbc`): **`6,436,377` B** (`6.14 MiB`)
- iOS Hermes bytecode (`_expo/static/js/ios/entry-*.hbc`): **`6,437,300` B** (`6.14 MiB`)

### Commands (run from `mobile/`)

```powershell
# Measure an existing Expo export directory against the Phase 2 baseline
node scripts/measure-export.mjs --dir "$env:TEMP\better-life-phase2-export" --phase2-baseline

# Run a fresh `npx expo export` into OS temp, measure, and auto-delete the temp export
node scripts/measure-export.mjs --export --phase2-baseline

# Compare a new export directory against an earlier export directory or JSON snapshot
node scripts/measure-export.mjs --dir "$env:TEMP\phase3-export" --baseline-dir "$env:TEMP\phase2-export"
node scripts/measure-export.mjs --export --baseline-json "$env:TEMP\phase2-report.json" --json --out "$env:TEMP\phase3-report.json"
```

### What to inspect
- **Android / iOS `.hbc` delta:** verify reductions from code cleanup, tree-shaking, lazy loading, or asset trimming.
- **Web initial JS vs route chunks:** inspect `__common-*.js` and `entry-*.js` against route-level lazy chunks (`asyncRoutes.web: true` in `app.json`).
- **Disk assets vs platform-referenced assets:** `expo export` writes flat hashed files under `assets/<hash>` for native (`metadata.json` tracks per-platform referenced bytes) and named files under `assets/assets/...` for web.

---

## 2. APK & AAB Size Analysis (`analyze-android-archive.mjs`)

Pure Node.js ZIP Central Directory reader (supports Store method 0, Deflate method 8, and ZIP64) — works without external `unzip` or `bundletool`.

### Commands (run from `mobile/`)

```powershell
# Analyze a release APK or AAB
node scripts/analyze-android-archive.mjs "$env:TEMP\better-life-release.apk"
node scripts/analyze-android-archive.mjs "$env:TEMP\better-life-release.aab" --json --out "$env:TEMP\aab-size.json"

# Compare universal APK vs AAB (or current release vs baseline JSON/archive)
node scripts/analyze-android-archive.mjs "$env:TEMP\better-life-release.aab" --baseline "$env:TEMP\better-life-release.apk"

# Inflate and CRC-32 verify every Store/Deflate entry
node scripts/analyze-android-archive.mjs "$env:TEMP\better-life-release.apk" --verify-entries
```

### What to inspect (APK vs AAB)
- **Native libraries (`lib/<abi>/*.so` / `base/lib/<abi>/*.so`):**
  - **SQLCipher (`libsqlcipher.so` / `libexpo-sqlite.so`):** enabled via `expo-sqlite` `useSQLCipher: true` in `app.json`. Expect noticeable per-ABI native `.so` weight; confirm unused ABIs are not shipped unnecessarily in direct APKs.
  - **Hermes (`libhermes.so`, `libhermesvm.so`):** VM runtime shared library alongside `assets/index.android.bundle`.
  - **Reanimated (`libreanimated.so`, `libworklets.so`):** C++ animation/worklet runtime.
  - **ABI overhead:** universal APKs bundle `arm64-v8a`, `armeabi-v7a`, `x86_64`, and `x86`. Play Store AAB delivery strips non-matching ABIs per device, typically cutting native `.so` download size by 50–75% compared to a multi-ABI APK.
- **DEX (`classes*.dex` / `base/dex/classes*.dex`):** verify R8/ProGuard shrinking and avoid unintended multi-DEX bloat.
- **Hermes JS bundle (`assets/index.android.bundle`):** check compressed vs uncompressed size (uncompressed/Store bundles in APK can load faster via `mmap` at the cost of APK download size; Deflate shrinks download size).
- **`res/` and `resources.arsc` / `resources.pb`:** confirm resource shrinking (`enableShrinkResourcesInReleaseBuilds`) and WebP/compressed drawables (`meal` images, splash/icons, `Urbanist-*.ttf` fonts).
- **Failure path:** missing, empty (`0 B`), or truncated/corrupt ZIP files exit non-zero (`1`) with an `ArchiveError` code (`FILE_NOT_FOUND`, `EMPTY_FILE`, `INVALID_ZIP`, `CORRUPT_ZIP`) and never emit placeholder sizes.

---

## 3. Live Device Profiling via ADB (`adb-profile.mjs`)

Profiles real Android release builds (`com.daff77.betterlife` by default) for cold/warm/hot startup, RAM (`dumpsys meminfo` + `/proc/meminfo`), CPU (`dumpsys cpuinfo` + `top -b -n 1`), and frame rendering (`dumpsys gfxinfo`).

### Commands (run from `mobile/`)

```powershell
# Full profiling suite (5 startup iterations + RAM + CPU + gfxinfo)
node scripts/adb-profile.mjs --package com.daff77.betterlife --iterations 5

# Startup only on a specific attached device serial, resetting gfxinfo after 4s scroll
node scripts/adb-profile.mjs --serial R58N12345AB --mode startup --iterations 7
node scripts/adb-profile.mjs --serial R58N12345AB --mode gfx --gfx-reset --window-ms 4000

# Offline parser validation against local fixture text files (explicitly non-live)
node scripts/adb-profile.mjs --parse-fixtures "$env:TEMP\adb-fixtures" --json
```

### Low-End 3–4 GB Android Device Methodology & Targets

`adb-profile.mjs` reads `/proc/meminfo` and flags devices with **`MemTotal <= 4,200 MiB`** (`isLowRamTarget: true`, tier `low-ram-3gb` or `low-ram-4gb`, since kernel/GPU carveouts leave ~2.7–3.9 GiB visible on 3–4 GB phones).

**Methodology rules for repeatable measurements:**
1. **Profile a release APK/AAB build only** (`eas build` preview/production or local Gradle `assembleRelease`), never Expo Go or `expo-dev-client` debug builds (debug Metro JS + dev menus distort startup, RAM, and frame times).
2. **Wait for thermal and background settle** (script defaults to `--settle-ms 800` between launches; allow 30–60s after install/DEX compilation, or run `cmd package compile -m speed-profile -f com.daff77.betterlife` after install when testing post-install steady state).
3. **Run `>= 5` iterations** per startup phase and track **median** and **p95** (`TotalTime` / `ThisTime` / `WaitTime`), not a single best run.
4. **Interactive `gfxinfo` window:** run `--mode gfx --gfx-reset --window-ms 5000` while actively scrolling high-density lists (Meals, Journal, Analytics) and switching tabs so frame percentiles reflect real work rather than an idle screen.

**Target thresholds for 3–4 GB Android (`totalRamMb <= 4200`) release builds:**

| Metric | Target (3–4 GB Low-End) | Stretch / Healthy | Red Flag (Investigate) |
| --- | --- | --- | --- |
| **Cold startup** (`TotalTime` median) | `<= 2,200 ms` | `<= 1,600 ms` | `> 2,800 ms` |
| **Cold startup** (`TotalTime` p95) | `<= 2,800 ms` | `<= 2,100 ms` | `> 3,500 ms` |
| **Warm startup** (`TotalTime` median) | `<= 900 ms` | `<= 650 ms` | `> 1,300 ms` |
| **Hot startup** (`TotalTime` median) | `<= 450 ms` | `<= 300 ms` | `> 700 ms` |
| **App RAM** (`TOTAL PSS` at rest / active) | `<= 220 MiB` | `<= 170 MiB` | `> 280 MiB` (LMKD kill risk) |
| **Graphics memory** (`EGL` + `GL` + `Gfx dev`) | `<= 60 MiB` | `<= 40 MiB` | `> 85 MiB` |
| **Frame time (60 fps)** (`p95` frame duration) | `<= 16.67 ms` | `<= 14.0 ms` | `> 20.0 ms` |
| **Janky frames %** (`dumpsys gfxinfo`) | `< 5.0%` | `< 2.5%` | `> 8.0%` |

---

## 4. Expected Failure Modes (`adb` or Hardware Absent)

`adb-profile.mjs` enforces a strict **no-false-measurements** policy: if live Android tooling or hardware is unavailable, it exits with code **`1`**, emits a structured error payload (`ok: false`, `status: "unavailable"`, `isLiveDevice: false`, `metrics: null`), and **never synthesizes device metrics**.

| Error Code | Condition | Resolution |
| --- | --- | --- |
| `ADB_NOT_FOUND` | `adb` not in `PATH`, `%LOCALAPPDATA%\Android\Sdk\platform-tools`, `ANDROID_HOME`, or `ANDROID_SDK_ROOT` | Install Android SDK Platform-Tools or pass `--adb <path>` |
| `NO_DEVICE_CONNECTED` | `adb devices -l` lists 0 attached devices/emulators | Connect USB/Wi-Fi device with USB debugging enabled |
| `DEVICE_NOT_READY` | Device is `unauthorized` or `offline` | Accept RSA debugging prompt on phone or reconnect ADB |
| `MULTIPLE_DEVICES` | >1 authorized device attached without `--serial` | Re-run with `--serial <device-id>` |
| `PACKAGE_NOT_INSTALLED` | Target package (`com.daff77.betterlife`) not found via `pm path` | Install release APK/AAB or pass `--package <id>` |

Offline parser regression checks must explicitly use `--parse-fixtures <dir>`, which stamps every output with `isLiveDevice: false` and a fixture-validation disclaimer.
