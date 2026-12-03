module.exports = function (api) {
  api.cache(true);
  return {
    // NativeWind powers className in src/carevault and app/carevault only;
    // PERAI's own screens use StyleSheet and are unaffected.
    presets: [['babel-preset-expo', { jsxImportSource: 'nativewind' }], 'nativewind/babel'],
    // CareVault's Drizzle migrations are .sql files imported as strings.
    plugins: [['inline-import', { extensions: ['.sql'] }]],
  };
};
