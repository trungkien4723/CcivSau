import { readFile, writeFile } from 'node:fs/promises';

const manifestPath = new URL('../android/app/src/main/AndroidManifest.xml', import.meta.url);
let manifest = await readFile(manifestPath, 'utf8');
const activityTag = /<activity\b(?=[^>]*android:name="[^"]*MainActivity")[^>]*>/s;
const match = manifest.match(activityTag);

if (!match) throw new Error(`Could not find Capacitor MainActivity in ${manifestPath.pathname}`);

const currentTag = match[0];
const landscapeTag = /android:screenOrientation="[^"]*"/.test(currentTag)
  ? currentTag.replace(/android:screenOrientation="[^"]*"/, 'android:screenOrientation="landscape"')
  : currentTag.replace(/\s*\/?>$/, (ending) => ` android:screenOrientation="landscape"${ending}`);

manifest = manifest.replace(currentTag, landscapeTag);
await writeFile(manifestPath, manifest);
console.log('Configured Android MainActivity for landscape orientation.');
