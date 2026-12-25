// `npx cap add android` 이후 한 번 실행: 카메라/알림 권한 + AdMob 앱 ID를 자동으로 넣어줌
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';

// AdMob 콘솔에서 발급받은 "앱 ID"(ca-app-pub-xxx~yyy)로 교체하세요. 아래는 구글 공식 테스트 앱 ID
const ADMOB_APP_ID = process.env.ADMOB_APP_ID || 'ca-app-pub-3940256099942544~3347511713';

const manifestPath = 'android/app/src/main/AndroidManifest.xml';
const stringsPath = 'android/app/src/main/res/values/strings.xml';
if (!existsSync(manifestPath)) {
  console.error('android 폴더가 없습니다. 먼저 `npx cap add android`를 실행하세요.');
  process.exit(1);
}

let m = readFileSync(manifestPath, 'utf8');
const perms = [
  '<uses-permission android:name="android.permission.CAMERA" />',
  '<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />',
  '<uses-permission android:name="android.permission.RECORD_AUDIO" />',
  '<uses-feature android:name="android.hardware.camera" android:required="false" />',
];
for (const p of perms) {
  const key = p.match(/name="([^"]+)"/)[1];
  if (!m.includes(key)) m = m.replace('</manifest>', `    ${p}\n</manifest>`);
}
// Android 11+ 음성인식 서비스/팝업 찾기 허용
if (!m.includes('android.speech.RecognitionService')) {
  m = m.replace('</manifest>', `    <queries>\n        <intent><action android:name="android.speech.RecognitionService" /></intent>\n        <intent><action android:name="android.speech.action.RECOGNIZE_SPEECH" /></intent>\n    </queries>\n</manifest>`);
}
if (!m.includes('com.google.android.gms.ads.APPLICATION_ID')) {
  m = m.replace(/<application([^>]*)>/, (all) => `${all}\n        <meta-data\n            android:name="com.google.android.gms.ads.APPLICATION_ID"\n            android:value="@string/admob_app_id" />`);
}
writeFileSync(manifestPath, m);

let s = readFileSync(stringsPath, 'utf8');
if (!s.includes('admob_app_id')) {
  s = s.replace('</resources>', `    <string name="admob_app_id">${ADMOB_APP_ID}</string>\n</resources>`);
  writeFileSync(stringsPath, s);
}
// 알림 아이콘 (상태바용 흰색 달력 모양)
const drawDir = 'android/app/src/main/res/drawable';
mkdirSync(drawDir, { recursive: true });
writeFileSync(`${drawDir}/ic_stat_icon.xml`, `<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="24dp" android:height="24dp" android:viewportWidth="24" android:viewportHeight="24">
    <path android:fillColor="#FFFFFFFF"
        android:pathData="M7,2h2v2h6V2h2v2h2a2,2 0,0 1,2 2v14a2,2 0,0 1,-2 2H5a2,2 0,0 1,-2 -2V6a2,2 0,0 1,2 -2h2V2zM5,9v11h14V9H5zM11,11h2v5h-2v-5zM11,17h2v2h-2v-2z"/>
</vector>
`);
console.log('AndroidManifest.xml / strings.xml / 알림 아이콘 설정 완료');
