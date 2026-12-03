module.exports = function (api) {
  api.cache(true);
  return {
    presets: ['babel-preset-expo'],
    overrides: [
      {
        // NativeWind (className) is for CareVault only. Applied app-wide it
        // swaps every View/Text/Pressable in PERAI for its own wrapper, which
        // changes how PERAI's screens lay out.
        test: (file) => !!file && file.includes('carevault'),
        presets: [['babel-preset-expo', { jsxImportSource: 'nativewind' }], 'nativewind/babel'],
      },
    ],
    // CareVault's Drizzle migrations are .sql files imported as strings.
    plugins: [['inline-import', { extensions: ['.sql'] }]],
  };
};
