// Sistema il progetto Android generato da Capacitor prima della compilazione.
const fs = require('fs');

const gradle = 'android/app/build.gradle';
const manifest = 'android/app/src/main/AndroidManifest.xml';
let g = fs.readFileSync(gradle, 'utf8');

// 1) Libreria nativa del Background Runner (richiesto dalla documentazione)
const runnerLibs = "dirs '../../node_modules/@capacitor/background-runner/android/src/main/libs', 'libs'";
if (!g.includes('background-runner/android/src/main/libs')) {
  const re = /(dirs\s+'\.\.\/capacitor-cordova-android-plugins\/src\/main\/libs',\s*'libs')/;
  if (re.test(g)) g = g.replace(re, `$1\n        ${runnerLibs}`);
  else g += `\nrepositories {\n    flatDir {\n        ${runnerLibs}\n    }\n}\n`;
}

// 2) Firma sempre con la stessa chiave, così ogni nuova versione si installa sopra la vecchia
if (!g.includes('keystore/debug.keystore')) {
  g = g.replace(/android\s*\{/, `android {
    signingConfigs {
        debug {
            storeFile file("../../keystore/debug.keystore")
            storePassword "android"
            keyAlias "androiddebugkey"
            keyPassword "android"
        }
    }`);
}

// 3) Numero di versione = numero della build su GitHub
const run = process.env.GITHUB_RUN_NUMBER;
if (run) {
  g = g.replace(/versionCode\s+\d+/, `versionCode ${run}`)
       .replace(/versionName\s+"[^"]*"/, `versionName "1.0.${run}"`);
}
fs.writeFileSync(gradle, g);

// 4) Permessi
let m = fs.readFileSync(manifest, 'utf8');
for (const p of ['android.permission.INTERNET', 'android.permission.POST_NOTIFICATIONS']) {
  if (!m.includes(p)) m = m.replace('</manifest>', `    <uses-permission android:name="${p}" />\n</manifest>`);
}
fs.writeFileSync(manifest, m);

// 5) Numero di build leggibile dall'app (per il controllo aggiornamenti)
fs.writeFileSync('android/app/src/main/assets/public/version.js', `window.ZAINO_BUILD = ${Number(run) || 0};\n`);

console.log('Progetto Android pronto.');
