module.exports = function (api) {
  api.cache(true);
  return {
    // babel-preset-expo (SDK 58) automatically injects react-native-worklets/plugin
    // (which react-native-reanimated/plugin re-exports); omit duplicate plugin entry.
    presets: [["babel-preset-expo", { jsxImportSource: "nativewind" }]],
    compact: true,
  };
};

