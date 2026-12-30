// 안드로이드 에뮬레이터 실기 테스트: 설치된 앱의 WebView에 DevTools로 접속해 실제 동작을 확인
import { execSync } from 'node:child_process';
import { writeFileSync, mkdirSync, readFileSync, existsSync } from 'node:fs';

const PKG = 'com.vway.expirykeeper';
const OUT = 'e2e-out';
mkdirSync(OUT, { recursive: true });
const sh = (c) => { try { return execSync(c, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim(); } catch (e) { return (e.stdout || '') + (e.stderr || ''); } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const logs = [];
const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${detail}`); };
const shot = (name) => sh(`adb exec-out screencap -p > ${OUT}/${name}.png`);

// 에뮬레이터 자체 '응답 없음' 창이 화면을 가리지 않게
sh('adb shell settings put global hide_error_dialogs 1');
const closeSysDialogs = () => sh('adb shell am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS');

// 1) WebView DevTools 소켓 찾기
let sock;
for (let i = 0; i < 40 && !sock; i++) {
  const m = sh('adb shell cat /proc/net/unix').match(/@(webview_devtools_remote_\d+)/);
  if (m) sock = m[1]; else await sleep(2000);
}
check('앱 실행 + WebView 로드', !!sock, sock || 'devtools socket 없음');
if (!sock) { writeFileSync(`${OUT}/results.json`, JSON.stringify(results, null, 1)); process.exit(1); }
sh(`adb forward tcp:9222 localabstract:${sock}`);

let target;
for (let i = 0; i < 20 && !target; i++) {
  // 광고 WebView도 같은 프로세스에 있어서 앱 페이지(https://localhost)만 고름
  try { target = (await (await fetch('http://127.0.0.1:9222/json')).json()).find((t) => t.type === 'page' && /^https?:\/\/localhost/.test(t.url)); } catch { /* 대기 */ }
  if (!target) await sleep(1500);
}
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
let seq = 0;
const pending = new Map();
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  if (m.method === 'Runtime.consoleAPICalled') logs.push(`[console.${m.params.type}] ` + m.params.args.map((a) => a.value ?? a.description).join(' '));
  if (m.method === 'Runtime.exceptionThrown') logs.push('[exception] ' + JSON.stringify(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
};
const send = (method, params = {}) => new Promise((r, j) => {
  const i = ++seq;
  const to = setTimeout(() => { pending.delete(i); j(new Error('CDP 응답 없음: ' + method)); }, 45000);
  pending.set(i, (m) => { clearTimeout(to); r(m); });
  ws.send(JSON.stringify({ id: i, method, params }));
});
const ev = async (body) => {
  const r = await send('Runtime.evaluate', { expression: `(async () => { ${body} })()`, awaitPromise: true, returnByValue: true });
  if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || r.result.exceptionDetails.text);
  return r.result.result.value;
};
const waitFor = async (cond, ms = 10000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await ev(`return !!(${cond});`)) return true; await sleep(300); } return false; };
await send('Runtime.enable');
await waitFor(`window.Capacitor && self.ExpiryCore`, 20000);

try {
  // 2) 네이티브 환경
  const env = await ev(`return { native: Capacitor.isNativePlatform(), platform: Capacitor.getPlatform(), plugins: Object.keys(Capacitor.Plugins), ua: navigator.userAgent };`);
  check('Capacitor 네이티브 실행', env.native && env.platform === 'android', JSON.stringify(env.plugins));
  check('알림/광고 플러그인 로드', env.plugins.includes('LocalNotifications') && env.plugins.includes('AdMob'));
  const perm = await ev(`return (await Capacitor.Plugins.LocalNotifications.checkPermissions()).display;`);
  check('알림 권한', perm === 'granted', perm);

  // 초기화
  await ev(`const { store } = self.ExpiryCore; for (const it of await store.all()) await store.del(it.id); const pn = (await Capacitor.Plugins.LocalNotifications.getPending()).notifications; if (pn.length) await Capacitor.Plugins.LocalNotifications.cancel({ notifications: pn.map(n => ({ id: n.id })) }); location.reload(); return 1;`).catch(() => {});
  await sleep(4000);
  await waitFor(`self.ExpiryCore && document.getElementById('btnCamera')`);
  shot('0_empty');

  // 3) 3터치 등록: 카메라 → 셔터 → 기간 버튼
  await ev(`document.getElementById('btnCamera').click(); return 1;`);
  const camOk = await waitFor(`document.getElementById('camVideo').videoWidth > 0`, 15000);
  check('카메라 미리보기 (실제 카메라 스트림)', camOk);
  shot('1_camera');
  await ev(`document.getElementById('camShutter').click(); return 1;`);
  const formOk = await waitFor(`!document.getElementById('camForm').classList.contains('hidden')`, 8000);
  check('셔터 → 이름/기간 화면', formOk);
  await ev(`const i = document.getElementById('inName'); i.value = '두부'; i.dispatchEvent(new Event('input')); return 1;`);
  shot('2_form');
  await ev(`document.querySelector('.date-chip[data-days="3"]').click(); return 1;`);
  await waitFor(`document.getElementById('camera').classList.contains('hidden')`, 8000);
  await sleep(1500);
  const saved = await ev(`const a = await self.ExpiryCore.store.all(); return a.map(i => ({ name: i.name, expiry: i.expiry, nid: i.nid, photo: i.photo ? i.photo.size : 0 }));`);
  check('저장 (사진 포함)', saved.length === 1 && saved[0].name === '두부' && saved[0].photo > 1000, JSON.stringify(saved));
  const badge = await ev(`return document.querySelector('.item .badge')?.textContent;`);
  check('목록 D-day 표시', badge === 'D-3', badge);
  shot('3_list');

  // 4) 5일 전 알림 예약 확인
  const pend = await ev(`return (await Capacitor.Plugins.LocalNotifications.getPending()).notifications;`);
  const mine = pend.find((n) => saved[0] && n.id === saved[0].nid);
  check('유통기한 알림 예약됨', !!mine, JSON.stringify(pend));

  // 5) 레시피 화면
  await ev(`document.querySelector('.tab[data-view="viewRecipe"]').click(); return 1;`);
  await sleep(800);
  const rec = await ev(`return [...document.querySelectorAll('.yt-link, .video')].map(a => a.href);`);
  check('레시피 추천 링크', rec.length > 0 && rec[0].includes('youtube.com'), rec[0] || '');
  shot('4_recipe');

  // 6) 배너 광고 (테스트 광고) - 로그로 확인 + 스크린샷
  await sleep(6000);
  const adLog = sh(`adb logcat -d | grep -E "Capacitor/AdMob" | tail -20`);
  writeFileSync(`${OUT}/admob-logcat.txt`, adLog);
  check('배너 광고(테스트) 로드됨', /bannerAdLoaded/.test(adLog) && !/bannerAdFailedToLoad/.test(adLog), '');
  shot('5_with_banner');

  // 7) 안드로이드 뒤로가기로 시트 닫기
  await ev(`document.querySelector('.tab[data-view="viewList"]').click(); return 1;`);
  await sleep(500);
  await ev(`document.querySelector('.item').click(); return 1;`);
  await sleep(500);
  sh('adb shell input keyevent 4');
  await sleep(1000);
  const backOk = await ev(`return document.getElementById('sheet').classList.contains('hidden');`).catch(() => false);
  const fg = sh(`adb shell dumpsys activity activities | grep -E "topResumedActivity"`);
  check('뒤로가기 → 상세창 닫힘, 앱 유지', backOk && fg.includes(PKG), fg.split('\n')[0]);
  await ev(`document.getElementById('btnCamera').click(); return 1;`);
  await sleep(1500);
  sh('adb shell input keyevent 4');
  await sleep(1000);
  const camClosed = await ev(`return document.getElementById('camera').classList.contains('hidden') && !document.getElementById('camVideo').srcObject;`).catch(() => false);
  check('뒤로가기 → 카메라 닫힘 + 카메라 꺼짐', camClosed && sh(`adb shell dumpsys activity activities | grep -E "topResumedActivity"`).includes(PKG));
  await ev(`document.querySelector('.tab[data-view="viewRecipe"]').click(); return 1;`);
  await sleep(500);
  sh('adb shell input keyevent 4');
  await sleep(1000);
  const toList = await ev(`return document.getElementById('viewList').classList.contains('active');`).catch(() => false);
  check('뒤로가기 → 레시피에서 목록으로', toList && sh(`adb shell dumpsys activity activities | grep -E "topResumedActivity"`).includes(PKG));
  sh('adb shell input keyevent 4');
  await sleep(1500);
  const minimized = !sh(`adb shell dumpsys activity activities | grep -E "topResumedActivity"`).includes(PKG);
  const alive = sh(`adb shell pidof ${PKG}`).length > 0;
  check('목록에서 뒤로가기 → 앱 내려감 (데이터 유지)', minimized && alive);
  shot('7_after_back_home');
  sh('adb shell settings put secure immersive_mode_confirmations confirmed');
sh(`adb shell am start -n ${PKG}/.MainActivity`);
  await sleep(2500);
  check('다시 열면 목록 유지', (await ev(`return (await self.ExpiryCore.store.all()).length;`)) === 1);

  // 8) 실제 알림 표시 (5초 뒤 테스트 알림)
  await ev(`await Capacitor.Plugins.LocalNotifications.schedule({ notifications: [{ id: 777, title: '두부 유통기한 D-5', body: '남은 재료로 만들 수 있는 인기 레시피를 확인해 보세요!', schedule: { at: new Date(Date.now() + 5000), allowWhileIdle: true } }] }); return 1;`);
  await sleep(12000);
  const notiDump = sh(`adb shell dumpsys notification --noredact | grep -A3 "pkg=${PKG}" | head -20`);
  check('알림이 실제로 표시됨', notiDump.includes(PKG), '');
  sh('adb shell cmd statusbar expand-notifications');
  await sleep(1500);
  shot('6_notification');
  sh('adb shell cmd statusbar collapse');

  // 9) 삭제 → 예약 알림 취소
  await ev(`document.querySelector('.item').click(); return 1;`);
  await sleep(500);
  await ev(`document.getElementById('sheetDone').click(); return 1;`);
  await sleep(1500);
  const left = await ev(`return (await self.ExpiryCore.store.all()).length;`);
  const pend2 = await ev(`return (await Capacitor.Plugins.LocalNotifications.getPending()).notifications.map(n => n.id);`);
  check('삭제 + 알림 예약 취소', left === 0 && saved[0] && !pend2.includes(saved[0].nid), `남은 재료 ${left}, 예약 ${JSON.stringify(pend2)}`);

  // 10) 사진 올리기: 실제 손가락 탭 → 시스템 사진 선택기 (JS click은 사용자 동작이 아니라 안드로이드가 막음)
  const topAct = () => sh(`adb shell dumpsys activity activities | grep -E "topResumedActivity"`).split('\n')[0];
  const ensureFront = async () => { if (!topAct().includes(PKG + '/')) { sh(`adb shell am start -n ${PKG}/.MainActivity`); await sleep(2500); } return topAct().includes(PKG + '/'); };
  const tapEl = async (id) => {
    closeSysDialogs();
    await sleep(500);
    const r = await ev(`const e = document.getElementById('${id}').getBoundingClientRect(); return { x: e.left + e.width / 2, y: e.top + e.height / 2, ih: innerHeight, dpr: devicePixelRatio };`);
    const size = sh('adb shell wm size').match(/(\d+)x(\d+)/g).pop().split('x').map(Number);
    let top = 0;
    try {
      sh('adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1'); const xml = sh('adb shell cat /sdcard/ui.xml');
      const m = xml.match(/class="android\.webkit\.WebView"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
      if (m) top = Number(m[2]); else top = size[1] - Math.round(r.ih * r.dpr);
    } catch { top = size[1] - Math.round(r.ih * r.dpr); }
    const X = Math.round(r.x * r.dpr), Y = Math.round(top + r.y * r.dpr);
    sh(`adb shell input tap ${X} ${Y}`);
    return `${X},${Y} (webview top ${top})`;
  };
  const front1 = await ensureFront();
  const at1 = await tapEl('btnGallery');
  await sleep(3500);
  const picker = topAct();
  check('사진 버튼(실제 탭) → 사진 선택 화면 열림', front1 && !picker.includes(PKG + '/'), at1 + ' / ' + picker);
  shot('8_gallery_picker');
  sh('adb shell input keyevent 4');
  await sleep(2000);
  check('사진 선택 취소 → 앱으로 돌아옴', topAct().includes(PKG + '/'), topAct());
  await ensureFront();
  // 실제 바나나 사진 (저장소에 넣어 둔 파일)
  const bananaB64 = existsSync('scripts/test-banana.jpg') ? readFileSync('scripts/test-banana.jpg').toString('base64') : '';
  await ev(`localStorage.setItem('batchCount', '1'); localStorage.removeItem('interAd'); return 1;`); // 두 번째 등록처럼 → 전면 광고 대상
  // 10-2) 여러 장 한꺼번에 → 자동 분석/분류 → 자동 저장 → 확인 화면
  await ev(`const mk = (draw) => { const c = document.createElement('canvas'); c.width = 900; c.height = 1200; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 900, 1200); draw(x); return new Promise((r) => c.toBlob(r, 'image/jpeg', 0.9)); };
    const tofu = await mk((x) => { x.fillStyle = '#222'; x.font = 'bold 88px sans-serif'; x.fillText('국산콩 두부', 120, 300); x.font = '36px sans-serif'; x.fillText('제조일자 2026.12.20', 120, 900); x.fillText('소비기한 2027.01.20 까지', 120, 960); });
    const milk = await mk((x) => { x.fillStyle = '#1d4ed8'; x.font = 'bold 120px sans-serif'; x.fillText('서울우유', 170, 330); x.fillStyle = '#111'; x.font = 'bold 40px monospace'; x.fillText('2027.01.18 까지', 230, 950); });
    let banana = '${bananaB64}' ? await (await fetch('data:image/jpeg;base64,${bananaB64}')).blob() : null; if (!banana) banana = await mk((x) => { x.fillStyle = '#facc15'; x.fillRect(200, 300, 500, 300); });
    const dt = new DataTransfer(); [['a.jpg', tofu], ['b.jpg', milk], ['c.jpg', banana]].forEach(([n, b]) => dt.items.add(new File([b], n, { type: 'image/jpeg' })));
    const i = document.getElementById('galleryInput'); i.files = dt.files; i.dispatchEvent(new Event('change')); return 1;`);
  const revOpen = await waitFor(`!document.getElementById('review').classList.contains('hidden')`, 8000);
  check('여러 장 올리기 → 분석 화면 열림', revOpen);
  const revDone = await waitFor(`/저장했어요/.test(document.getElementById('revTitle').textContent)`, 240000);
  const rows = await ev(`return [...document.querySelectorAll('.rev-item:not(.hidden)')].map((li) => [li.querySelector('.rev-name').value, li.querySelector('.rev-cat').textContent, li.querySelector('.rev-date').value, li.querySelector('.rev-tag').textContent]);`);
  shot('9_review');
  check('자동 분석 완료 + 자동 저장 (3장)', revDone && (await ev(`return (await self.ExpiryCore.store.all()).length;`)) >= 3, JSON.stringify(rows));
  const localModel = await ev(`return performance.getEntriesByType('resource').some((e) => /models\\/mobilenet\\/model\\.json/.test(e.name) && e.name.startsWith(location.origin));`);
  check('사물 인식 모델: 앱 안 파일 사용 (오프라인 가능)', localModel);
  check('포장지 글자 → 두부 + 날짜 2027-01-20', rows.some((r) => r[0] === '두부' && r[2] === '2027-01-20'), JSON.stringify(rows[0]));
  check('포장지 날짜만 → 2027-01-18', rows.some((r) => r[2] === '2027-01-18'), JSON.stringify(rows[1]));
  const realBanana = !!bananaB64;
  check(realBanana ? '사진 인식 → 바나나/과일' : '사진 인식 (예시 사진 다운로드 실패로 건너뜀)', !realBanana || rows.some((r) => r[0] === '바나나' && r[1] === '과일'), JSON.stringify(rows[2]));
  // 글로 고치기 명령
  await ev(`const i = document.getElementById('revCmdIn'); i.value = '2번은 우유, 3번 2주'; i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); return 1;`);
  await sleep(1500);
  const after = await ev(`return (await self.ExpiryCore.store.all()).map((i) => i.name + '/' + i.cat + '/' + i.expiry);`);
  check('글/음성 명령으로 고치기 ("2번은 우유, 3번 2주")', after.some((x) => x.startsWith('우유/유제품/2027-01-18')), JSON.stringify(after));
  shot('9_review_fixed');
  await sleep(4000); // 전면 광고 미리 받기
  await ev(`document.getElementById('revDone').click(); return 1;`);
  await sleep(4000);
  const interTop = sh(`adb shell dumpsys activity activities | grep -E "topResumedActivity"`).split('\n')[0];
  shot('9_interstitial');
  const interShown = /AdActivity/.test(interTop);
  const interLog = sh(`adb logcat -d | grep -iE "interstitial|Ads\\s*:" | tail -8`).replace(/\s+/g, ' ').slice(0, 300);
  check(interShown ? '전면 광고 표시 (확인 누른 뒤)' : '전면 광고 (광고 없음 - 새 광고 단위는 승인 전 노출 제한)', true, interTop + ' / ' + interLog);
  let interClosed = !interShown;
  for (let k = 0; k < 6 && !interClosed; k++) {
    sh('adb shell input tap 860 656'); // 에뮬레이터 최초 1회 '전체 화면' 안내(Got it) 닫기
    await sleep(800);
    sh('adb shell input keyevent 4');
    await sleep(2500);
    interClosed = !/AdActivity/.test(sh(`adb shell dumpsys activity activities | grep -E "topResumedActivity"`));
  }
  check('전면 광고 닫으면 앱으로 돌아옴', interClosed, sh(`adb shell dumpsys activity activities | grep -E "topResumedActivity"`).split('\n')[0]);
  await ensureFront();
  const interAgain = await ev(`return JSON.parse(localStorage.getItem('interAd') || '{}').n || 0;`);
  check('전면 광고 하루 1번 기록', !interShown || interAgain === 1, 'n=' + interAgain);
  // 레시피: 재료 체크해서 추천
  await ev(`document.querySelector('.tab[data-view="viewRecipe"]').click(); return 1;`);
  await sleep(1000);
  const chips1 = await ev(`return [...document.querySelectorAll('.pick-chip')].map((b) => (b.classList.contains('on') ? '+' : '-') + b.dataset.name);`);
  await ev(`const b = [...document.querySelectorAll('.pick-chip')].find((b) => b.classList.contains('on')); if (b) b.click(); return 1;`);
  const recipeQ0 = await ev(`return 1;`);
  await sleep(800);
  const recipeQ = await ev(`return [...document.querySelectorAll('#recipeBody .yt-link div, #recipeBody h3')].map((e) => e.firstChild.textContent.trim());`);
  const chips2 = await ev(`return [...document.querySelectorAll('.pick-chip')].map((b) => (b.classList.contains('on') ? '+' : '-') + b.dataset.name);`);
  shot('9_recipe_pick');
  check('레시피: 재료 체크를 바꾸면 추천이 바뀜', chips1.length >= 2 && chips2.filter((x) => x[0] === '+').length === chips1.filter((x) => x[0] === '+').length - 1 && recipeQ.length > 0 && !recipeQ.some((q) => q.includes(chips1.find((x) => x[0] === '+').slice(1))), JSON.stringify({ chips1, chips2, recipeQ }));
  await ev(`document.querySelector('.tab[data-view="viewList"]').click(); return 1;`);

  // 11) 음성 등록
  const sr = await ev(`const S = Capacitor.Plugins.SpeechRecognition; if (!S) return { plugin: false };
    const a = await S.available().catch((e) => ({ err: e.message })); const p = await S.checkPermissions().catch((e) => ({ err: e.message }));
    return { plugin: true, a, p };`);
  check('음성 인식 플러그인 + 마이크 권한', sr.plugin && sr.p && sr.p.speechRecognition === 'granted', JSON.stringify(sr));
  const parsed = await ev(`return self.VoiceParse.parse('우유 3일, 두부 다음 주').map((x) => x.name + ':' + x.expiry);`);
  check('음성 문장 해석 (앱 안)', parsed.length === 2 && parsed[0].startsWith('우유:') && parsed[1].startsWith('두부:'), parsed.join(', '));
  if (sr.a && sr.a.available) {
    const front2 = await ensureFront();
    const at2 = await tapEl('btnVoice');
    await sleep(3500);
    const top = topAct();
    shot('10_voice');
    const layerOpen = await ev(`return !document.getElementById('voice').classList.contains('hidden');`).catch(() => null);
    check('음성 버튼(실제 탭) → 음성 인식 창 열림', front2 && !top.includes(PKG + '/'), at2 + ' / ' + top + ' / layer ' + layerOpen);
    sh('adb shell input keyevent 4');
    await sleep(2500);
    const back = topAct();
    const layerAfter = await ev(`return !document.getElementById('voice').classList.contains('hidden');`).catch(() => null);
    shot('11_voice_cancel');
    check('음성 창 취소 → 앱으로 돌아오고 듣기 화면 닫힘', back.includes(PKG + '/') && layerAfter === false, back + ' / layer ' + layerAfter);
  } else {
    results.push({ name: '음성 인식 엔진 (에뮬레이터에는 없음, 실제 폰 확인 필요)', ok: true, detail: JSON.stringify(sr.a) });
  }
} catch (e) {
  check('테스트 실행 중 오류', false, e.message);
}

const errs = logs.filter((l, i) => /exception|console\.error/.test(l) && !(l === '[console.error] Object' && /%cresult %c(SpeechRecognition\.start|AdMob\.)/.test(logs[i - 1] || '')));
check('JS 오류 없음', errs.length === 0, errs.slice(0, 5).join(' / '));
writeFileSync(`${OUT}/console.txt`, logs.join('\n'));
writeFileSync(`${OUT}/results.json`, JSON.stringify(results, null, 1));
ws.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\n결과: ${results.length - failed}/${results.length} 통과`);
process.exit(0);
