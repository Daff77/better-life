import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const MOBILE_ROOT = path.resolve(__dirname, "../..");
const REPO_ROOT = path.resolve(MOBILE_ROOT, "..");
const SHARED_DIR = path.resolve(REPO_ROOT, "shared");

function findPluginTuple(
  plugins: unknown[],
  pluginName: string
): [string, Record<string, any>] | undefined {
  for (const entry of plugins) {
    if (Array.isArray(entry) && entry[0] === pluginName && entry[1] && typeof entry[1] === "object") {
      return entry as [string, Record<string, any>];
    }
  }
  return undefined;
}

describe("Phase 3 Track 2 Production Build & Metro Configuration", () => {
  it("1. Configures mobile/eas.json with valid production AAB, production-apk, preview, and development profiles", () => {
    const easJson = JSON.parse(
      fs.readFileSync(path.join(MOBILE_ROOT, "eas.json"), "utf8")
    );

    assert.equal(easJson.cli?.appVersionSource, "local");
    assert.ok(typeof easJson.cli?.version === "string" && easJson.cli.version.length > 0);

    const build = easJson.build;
    assert.ok(build && typeof build === "object");

    assert.equal(build.development?.developmentClient, true);
    assert.equal(build.development?.distribution, "internal");
    assert.equal(build.development?.android?.buildType, "apk");

    assert.equal(build.preview?.distribution, "internal");
    assert.equal(build.preview?.android?.buildType, "apk");

    assert.equal(build.production?.distribution, "store");
    assert.equal(build.production?.android?.buildType, "app-bundle");

    assert.equal(build["production-apk"]?.distribution, "internal");
    assert.equal(build["production-apk"]?.android?.buildType, "apk");
    // Setting NODE_ENV before npm ci omits build tools such as Tailwind.
    for (const profile of [build.preview, build.production, build["production-apk"]]) {
      assert.notEqual(profile.env?.NODE_ENV, "production");
    }
  });

  it("2. Configures mobile/app.json with SDK 58 Android R8/shrinking/ProGuard rules while preserving all capabilities and deep links", async () => {
    const appJson = JSON.parse(
      fs.readFileSync(path.join(MOBILE_ROOT, "app.json"), "utf8")
    );
    const expo = appJson.expo;
    assert.ok(expo);

    assert.equal(expo.scheme, "betterlife");
    assert.equal(expo.android?.package, "com.daff77.betterlife");
    assert.equal(expo.android?.versionCode, 1);
    assert.equal(expo.android?.allowBackup, false);

    const permissions: string[] = expo.android?.permissions ?? [];
    assert.ok(permissions.includes("android.permission.ACTIVITY_RECOGNITION"));
    assert.ok(permissions.includes("android.permission.health.READ_STEPS"));
    assert.equal(JSON.stringify(appJson).includes("RECORD_AUDIO"), false);

    assert.equal(expo.extra?.router?.asyncRoutes?.web, true);
    assert.ok(fs.existsSync(path.join(MOBILE_ROOT, "app/checkout-return.tsx")));
    assert.ok(fs.existsSync(path.join(MOBILE_ROOT, "app/google-auth-callback.tsx")));

    const plugins: unknown[] = expo.plugins ?? [];
    const expectedSimpleOrTuplePlugins = [
      "expo-build-properties",
      "expo-router",
      "expo-font",
      "expo-secure-store",
      "expo-web-browser",
      "@react-native-google-signin/google-signin",
      "expo-notifications",
      "expo-sensors",
      "expo-image-picker",
      "expo-splash-screen",
      "react-native-health-connect",
      "expo-sqlite",
    ];
    for (const pluginName of expectedSimpleOrTuplePlugins) {
      const present = plugins.some(
        (entry) => entry === pluginName || (Array.isArray(entry) && entry[0] === pluginName)
      );
      assert.ok(present, `Expected plugin ${pluginName} in mobile/app.json`);
    }

    const sqliteTuple = findPluginTuple(plugins, "expo-sqlite");
    assert.ok(sqliteTuple);
    assert.equal(sqliteTuple[1].useSQLCipher, true);

    const imagePickerTuple = findPluginTuple(plugins, "expo-image-picker");
    assert.ok(imagePickerTuple);
    assert.equal(imagePickerTuple[1].microphonePermission, false);

    const { withAndroidImagePickerPermissions } = require("expo-image-picker/plugin/build/withImagePicker") as {
      withAndroidImagePickerPermissions: (
        config: Record<string, any>,
        props: Record<string, any>
      ) => Record<string, any>;
    };
    const pickerConfig = withAndroidImagePickerPermissions(
      {
        name: expo.name,
        slug: expo.slug,
        android: {
          permissions: [
            "android.permission.ACTIVITY_RECOGNITION",
            "android.permission.RECORD_AUDIO",
          ],
        },
      },
      imagePickerTuple[1]
    );
    assert.equal(
      (pickerConfig.android?.permissions ?? []).includes("android.permission.RECORD_AUDIO"),
      false,
      "expo-image-picker must strip RECORD_AUDIO from android.permissions when microphonePermission is false"
    );
    assert.ok(
      typeof pickerConfig.mods?.android?.manifest === "function",
      "expo-image-picker must register AndroidManifest mod to block RECORD_AUDIO"
    );
    const manifestModResult = await pickerConfig.mods.android.manifest({
      ...pickerConfig,
      modResults: { manifest: { $: {}, "uses-permission": [] } },
      modRequest: { projectRoot: MOBILE_ROOT },
    });
    const blockedEntry = (manifestModResult.modResults.manifest["uses-permission"] ?? []).find(
      (entry: any) => entry?.$?.["android:name"] === "android.permission.RECORD_AUDIO"
    );
    assert.equal(blockedEntry?.$?.["tools:node"], "remove");

    const buildPropsTuple = findPluginTuple(plugins, "expo-build-properties");
    assert.ok(buildPropsTuple);

    const { withBuildProperties } = require("expo-build-properties") as {
      withBuildProperties: (
        config: Record<string, any>,
        props: Record<string, any>
      ) => Record<string, any>;
    };
    const appliedConfig = withBuildProperties(
      {
        name: expo.name,
        slug: expo.slug,
        _internal: { projectRoot: MOBILE_ROOT },
      },
      structuredClone(buildPropsTuple[1])
    );
    assert.ok(appliedConfig.mods?.android?.gradleProperties);
    assert.ok(appliedConfig.mods?.android?.dangerous);

    assert.throws(
      () =>
        withBuildProperties(
          {
            name: expo.name,
            slug: expo.slug,
            _internal: { projectRoot: MOBILE_ROOT },
          },
          {
            android: {
              enableMinifyInReleaseBuilds: false,
              enableShrinkResourcesInReleaseBuilds: true,
            },
          }
        ),
      /enableMinifyInReleaseBuilds/
    );

    const androidProps = buildPropsTuple[1].android;
    assert.equal(androidProps.minSdkVersion, 26);
    assert.equal(androidProps.enableMinifyInReleaseBuilds, true);
    assert.equal(androidProps.enableShrinkResourcesInReleaseBuilds, true);
    assert.equal(androidProps.enablePngCrunchInReleaseBuilds, true);
    assert.equal(androidProps.useLegacyPackaging, false);
    assert.equal(androidProps.enableBundleCompression, false);
    assert.equal(androidProps.gifEnabled, false);
    assert.equal(androidProps.webpEnabled, true);
    assert.equal(androidProps.webpAnimated, false);

    const extraRules = String(androidProps.extraProguardRules ?? "");
    for (const keepRule of [
      "-keep class expo.modules.sqlite.** { *; }",
      "-keep class com.reactnativegooglesignin.** { *; }",
      "-keep class dev.matinzd.healthconnect.** { *; }",
      "-keep class com.swmansion.worklets.** { *; }",
      "-keep class expo.modules.notifications.** { *; }",
    ]) {
      assert.ok(
        extraRules.includes(keepRule),
        `extraProguardRules missing required keep rule: ${keepRule}`
      );
    }
  });

  it("3. Configures mobile/metro.config.js with production minifier optimizations while preserving shared resolution, SVG, NativeWind, and dev middleware", async () => {
    const prevCwd = process.cwd();
    let config: any;
    try {
      process.chdir(MOBILE_ROOT);
      const metroPath = path.join(MOBILE_ROOT, "metro.config.js");
      delete require.cache[require.resolve(metroPath)];
      config = require(metroPath);
    } finally {
      process.chdir(prevCwd);
    }

    assert.ok(Array.isArray(config.watchFolders));
    assert.ok(
      config.watchFolders.some(
        (folder: string) => path.resolve(folder) === SHARED_DIR
      ),
      "metro.config.js must watch ../shared"
    );

    assert.equal(
      path.resolve(config.resolver?.extraNodeModules?.["@better-life/shared"]),
      SHARED_DIR
    );
    const resolvedShared = config.resolver.resolveRequest(
      { resolveRequest: () => ({ type: "empty" }) },
      "@better-life/shared",
      "android"
    );
    assert.deepEqual(resolvedShared, {
      filePath: path.join(SHARED_DIR, "index.js"),
      type: "sourceFile",
    });

    assert.equal(config.resolver.assetExts.includes("svg"), false);
    assert.equal(config.resolver.sourceExts.includes("svg"), true);
    assert.equal(
      config.transformer.babelTransformerPath,
      require.resolve("react-native-svg-transformer", { paths: [MOBILE_ROOT] })
    );

    assert.equal(config.transformer.minifierConfig?.toplevel, false);
    assert.equal(config.transformer.minifierConfig?.output?.comments, false);
    assert.equal(config.transformer.minifierConfig?.compress?.reduce_funcs, false);
    assert.equal(config.transformer.minifierConfig?.compress?.passes, 2);
    assert.deepEqual(config.transformer.minifierConfig?.compress?.pure_funcs, [
      "console.log",
      "console.debug",
      "console.info",
    ]);

    assert.equal(typeof config.server?.enhanceMiddleware, "function");

    const prevCwd2 = process.cwd();
    try {
      process.chdir(MOBILE_ROOT);
      const transformOpts = await config.transformer.getTransformOptions(
        [],
        { dev: false, platform: "android" },
        async () => []
      );
      assert.equal(transformOpts?.transform?.experimentalImportSupport, true);
      assert.equal(transformOpts?.transform?.inlineRequires, false);
    } finally {
      process.chdir(prevCwd2);
    }
  });

  it("4. Configures root .easignore to include shared/ and mobile/ sources while excluding backend, docs, secrets, nested git, and build artifacts", () => {
    const easIgnore = fs.readFileSync(path.join(REPO_ROOT, ".easignore"), "utf8");
    const lines = easIgnore
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0 && !line.startsWith("#"));

    const lineSet = new Set(lines);
    for (const requiredPattern of [
      "/backend/",
      "/docs/",
      "/prototypes/",
      "/.git/",
      "/.github/",
      "/.agents/",
      "/.agent/",
      "/.vscode/",
      "/node_modules/",
      "/package.json",
      "/package-lock.json",
      "/mobile/.git/",
      "/mobile/.expo/",
      "/mobile/android/",
      "/mobile/ios/",
      "/mobile/dist/",
      "/mobile/web-build/",
      "**/node_modules/",
      "**/.env",
      "**/.env.*",
      "**/*.jks",
      "**/*.keystore",
      "**/*.pem",
      "**/*.key",
      "**/credentials.json",
      "**/*.apk",
      "**/*.aab",
      "**/*.ipa",
    ]) {
      assert.ok(
        lineSet.has(requiredPattern),
        `Root .easignore missing required pattern: ${requiredPattern}`
      );
    }

    assert.equal(lineSet.has("/shared/"), false);
    assert.equal(lineSet.has("shared/"), false);
    assert.equal(lineSet.has("/mobile/"), false);
    assert.equal(lineSet.has("mobile/"), false);
  });
});
