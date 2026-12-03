// Learn more https://docs.expo.io/guides/customizing-metro
const { getDefaultConfig } = require('expo/metro-config');
const { withNativeWind } = require('nativewind/metro');

/** @type {import('expo/metro-config').MetroConfig} */
const config = getDefaultConfig(__dirname);

// expo-sqlite ships its web build as a WebAssembly module. Metro treats .wasm
// as source unless it is registered as an asset, so bundling for web fails
// without this. Append rather than assign -- replacing assetExts would drop
// image and font handling.
config.resolver.assetExts.push('wasm');

// CareVault's Drizzle migrations are plain .sql files.
config.resolver.sourceExts.push('sql');

module.exports = withNativeWind(config, { input: './src/carevault/global.css' });
