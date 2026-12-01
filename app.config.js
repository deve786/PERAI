/**
 * app.json stays the main config. This only adds the Firebase file that push
 * notifications need, when the build has it (an EAS file variable named
 * GOOGLE_SERVICES_JSON). Without it the app builds exactly as before.
 */
module.exports = ({ config }) => ({
  ...config,
  android: {
    ...config.android,
    ...(process.env.GOOGLE_SERVICES_JSON ? { googleServicesFile: process.env.GOOGLE_SERVICES_JSON } : {}),
  },
});
