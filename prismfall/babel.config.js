module.exports = function babelConfig(api) {
  api.cache(true);
  return {
    presets: ['babel-preset-expo'],
    // react-native-worklets/plugin must be listed last (Reanimated v4 requirement).
    plugins: ['react-native-worklets/plugin'],
  };
};
