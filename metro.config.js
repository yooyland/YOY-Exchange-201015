// Metro configuration for Expo/React Native Web
// Prefer CommonJS builds and react-native condition to avoid ESM import.meta usage
const { getDefaultConfig } = require('@expo/metro-config');

/** @type {import('metro-config').ConfigT} */
module.exports = (async () => {
  const config = await getDefaultConfig(__dirname);

  // Prefer CJS over ESM when both are present; avoid picking "browser" ESM entries
  config.resolver.resolverMainFields = ['react-native', 'main'];

  // Ensure package.exports selects react-native/default rather than import/module ESM
  // This helps libraries like zustand pick CJS on web via RN condition
  config.resolver.unstable_conditionNames = ['react-native', 'development', 'default'];

  // Ensure node_modules can be transformed when necessary
  config.transformer.unstable_allowRequireContext = true;

  return config;
})();


