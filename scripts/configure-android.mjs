import { readFile, writeFile } from 'node:fs/promises';

const packagePath = new URL('../package.json', import.meta.url);
const { version } = JSON.parse(await readFile(packagePath, 'utf8'));
const versionParts = version.split('.').map(Number);
if (versionParts.length !== 3 || versionParts.some((part) => !Number.isInteger(part) || part < 0)) {
  throw new Error(`Expected a stable numeric package version, got ${version}`);
}
const versionCode = versionParts[0] * 1_000_000 + versionParts[1] * 1_000 + versionParts[2];
const gradlePath = new URL('../android/app/build.gradle', import.meta.url);
let gradle = await readFile(gradlePath, 'utf8');
if (!/\bversionCode\s+\d+/.test(gradle) || !/\bversionName\s+["'][^"']+["']/.test(gradle)) {
  throw new Error(`Could not find generated Android versionCode/versionName in ${gradlePath.pathname}`);
}
gradle = gradle.replace(/\bversionCode\s+\d+/, `versionCode ${versionCode}`)
  .replace(/\bversionName\s+["'][^"']+["']/, `versionName "${version}"`);
await writeFile(gradlePath, gradle);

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
console.log(`Configured Android version ${version} (${versionCode}) and landscape orientation.`);
