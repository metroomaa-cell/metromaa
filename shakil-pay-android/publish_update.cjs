const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const project = __dirname;
const repo = path.resolve(project, '..');
const apkSource = path.join(project, 'app/build/outputs/apk/debug/app-debug.apk');
const gradleText = fs.readFileSync(path.join(project, 'app/build.gradle'), 'utf8');
const versionCode = Number((gradleText.match(/versionCode\s+(\d+)/) || [])[1]);
const versionName = (gradleText.match(/versionName\s+'([^']+)'/) || [])[1];
if (!fs.existsSync(apkSource)) throw new Error('Build the Shakil Pay APK before publishing.');
if (!versionCode || !versionName) throw new Error('Could not read the APK version from app/build.gradle.');

const apkName = 'ShakilPayConnect.apk';
const manifestName = 'ShakilPay-update.json';
const digest = crypto.createHash('sha256').update(fs.readFileSync(apkSource)).digest('hex');
const manifest = {
  versionCode,
  versionName,
  apkUrl: `https://raw.githubusercontent.com/metroomaa-cell/metromaa/main/web/dist/${apkName}`,
  sha256: digest,
  releaseNotes: `v${versionName}: Shakil Pay Android app update.`
};
const manifestText = JSON.stringify(manifest, null, 2) + '\n';

for (const folder of ['web/public', 'web/dist']) {
  fs.copyFileSync(apkSource, path.join(repo, folder, apkName));
  fs.writeFileSync(path.join(repo, folder, manifestName), manifestText);
}
console.log(`Published ${apkName} v${versionName} (${versionCode}) to web/public and web/dist.`);
console.log(`SHA-256 ${digest}`);
