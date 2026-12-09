import { readFile, writeFile } from 'node:fs/promises';

const scheme = 'com.tart';
const androidManifestPath = 'android/app/src/main/AndroidManifest.xml';
const iosInfoPlistPath = 'ios/App/App/Info.plist';

async function readRequired(path) {
  try {
    return await readFile(path, 'utf8');
  } catch {
    throw new Error(`Expected generated native file was not found: ${path}. Run Capacitor platform generation first.`);
  }
}

async function configureAndroid() {
  let xml = await readRequired(androidManifestPath);
  const callbackData = 'android:scheme="com.tart" android:host="auth" android:path="/callback"';
  if (!xml.includes(callbackData)) {
    const activityClose = xml.indexOf('</activity>');
    if (activityClose === -1) throw new Error('Could not find MainActivity closing activity tag in AndroidManifest.xml.');

    const intentFilter = `
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data ${callbackData} />
            </intent-filter>
`;
    xml = xml.slice(0, activityClose) + intentFilter + xml.slice(activityClose);
    await writeFile(androidManifestPath, xml);
  }
}

async function configureIos() {
  let plist = await readRequired(iosInfoPlistPath);
  if (!plist.includes(`<string>${scheme}</string>`)) {
    const urlEntry = `\\t\\t<dict>
\\t\\t\\t<key>CFBundleURLName</key>
\\t\\t\\t<string>${scheme}</string>
\\t\\t\\t<key>CFBundleURLSchemes</key>
\\t\\t\\t<array>
\\t\\t\\t\\t<string>${scheme}</string>
\\t\\t\\t</array>
\\t\\t</dict>
`;
    const match = plist.match(/(<key>CFBundleURLTypes<\\/key>\\s*<array>)([\\s\\S]*?)(<\\/array>)/);
    if (match) {
      const insertAt = match.index + match[1].length + match[2].length;
      plist = plist.slice(0, insertAt) + urlEntry + plist.slice(insertAt);
    } else {
      const rootDictClose = plist.lastIndexOf('</dict>');
      if (rootDictClose === -1) throw new Error('Could not find root dict in iOS Info.plist.');
      const urlTypes = `\\t<key>CFBundleURLTypes</key>
\\t<array>
${urlEntry}\\t</array>
`;
      plist = plist.slice(0, rootDictClose) + urlTypes + plist.slice(rootDictClose);
    }
    await writeFile(iosInfoPlistPath, plist);
  }
}

await configureAndroid();
await configureIos();
console.log('Registered com.tart://auth/callback for Android and iOS.');
