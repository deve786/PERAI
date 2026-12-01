/**
 * Runs on EAS before the build (package.json "eas-build-pre-install").
 *
 * Push notifications need Firebase's google-services.json inside the app. It is
 * kept out of the repository as an EAS file variable named GOOGLE_SERVICES_JSON,
 * which EAS exposes as the path of a file. This copies it to the place app.json
 * points at (./google-services.json). With no such variable (a local run or an
 * update), it does nothing.
 */
import { copyFileSync, existsSync } from 'node:fs';

const source = process.env.GOOGLE_SERVICES_JSON;
if (source && existsSync(source)) {
  copyFileSync(source, 'google-services.json');
  console.log('google-services.json copied from GOOGLE_SERVICES_JSON');
} else {
  console.log('No GOOGLE_SERVICES_JSON file variable: building without push notifications');
}
