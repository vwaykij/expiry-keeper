// 유통기한 지킴이 - 웹(PWA) + 안드로이드 앱(Capacitor) 공용 코드
(() => {
  'use strict';
  const CFG = self.APP_CONFIG || {};
  const ALERT_DAYS = CFG.ALERT_DAYS ?? 5;
  const ALERT_HOUR = CFG.ALERT_HOUR ?? 9;
  const { store, fmt, todayStart, daysLeft, dLabel, parseDate, checkAndNotify } = self.ExpiryCore;

  // Capacitor(안드로이드 앱)로 실행 중인지
  const Cap = window.Capacitor;
  const isNative = !!(Cap && Cap.isNativePlatform && Cap.isNativePlatform());
  const Plug = (Cap && Cap.Plugins) || {};
  const LocalNoti = isNative ? Plug.LocalNotifications : null;
  const AdMob = isNative ? Plug.AdMob : null;
  const AppPlug = isNative ? Plug.App : null;

  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const NONAME = '이름 없는 재료';

  let items = [];
  let urls = [];
  let swReg = null;

  // ---------------- 공통 UI ----------------
  function toast(msg, ms = 2200, action) {
    const t = $('#toast');
    t.textContent = msg;
    if (action) {
      const b = document.createElement('button');
      b.className = 'toast-btn';
      b.textContent = action.label;
      b.addEventListener('click', () => { t.classList.add('hidden'); action.fn(); });
      t.appendChild(b);
    }
    t.classList.remove('hidden');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => t.classList.add('hidden'), ms);
  }

  // 레이어(카메라/시트)는 history에 쌓아서 안드로이드 뒤로가기로 닫히게
  let layer = null;
  let closing = null; // 닫히는 중인 화면 (빠르게 누를 때 꼬이지 않게)
  async function openLayer(id) {
    if (closing) await closing;
    $(id).classList.remove('hidden');
    layer = id;
    history.pushState({ layer: id }, '');
    if (id === '#camera') hideNativeBanner();
  }
  // 닫힌 뒤(popstate 처리까지) 이어서 다음 화면을 열 수 있도록 Promise 반환
  function closeLayer() {
    if (closing) return closing;
    if (!layer) return Promise.resolve();
    closing = new Promise((r) => {
      window.addEventListener('popstate', () => setTimeout(() => { closing = null; r(); }, 0), { once: true });
      history.back();
    });
    return closing;
  }
  window.addEventListener('popstate', () => {
    ['#camera', '#sheet', '#settings', '#voice'].forEach((s) => $(s).classList.add('hidden'));
    if (layer === '#camera') { stopStream(); stopListening(); showNativeBanner(); }
    if (layer === '#voice') stopListening();
    layer = null;
  });
  document.querySelectorAll('.sheet-wrap').forEach((w) =>
    w.addEventListener('click', (e) => { if (e.target === w) closeLayer(); }));

  function switchView(id) {
    document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.id === id));
    document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.view === id));
    window.scrollTo(0, 0);
    if (id === 'viewRecipe') renderRecipes();
  }
  document.querySelectorAll('.tab[data-view]').forEach((t) => t.addEventListener('click', () => switchView(t.dataset.view)));

  // ---------------- 목록 ----------------
  async function load() {
    items = (await store.all()).sort((a, b) => a.expiry.localeCompare(b.expiry));
    renderList();
  }

  function soonItems() {
    return items.filter((i) => { const d = daysLeft(i.expiry); return d >= 0 && d <= ALERT_DAYS; });
  }

  function renderList() {
    urls.forEach(URL.revokeObjectURL);
    urls = [];
    const ul = $('#itemList');
    ul.innerHTML = '';
    $('#emptyList').classList.toggle('hidden', items.length > 0);
    for (const it of items) {
      const d = daysLeft(it.expiry);
      const cls = d < 0 ? 'over' : d <= ALERT_DAYS ? 'warn' : 'ok';
      const src = it.photo ? URL.createObjectURL(it.photo) : '';
      if (src) urls.push(src);
      const li = document.createElement('li');
      li.innerHTML = `<button class="item">
          ${src ? `<img src="${src}" alt="" />` : `<div class="no-photo">${esc(it.name.slice(0, 2))}</div>`}
          <div class="info"><div class="name">${esc(it.name)}</div><div class="date">${it.expiry.replace(/-/g, '.')} 까지</div></div>
          <span class="badge ${cls}">${dLabel(d)}</span>
        </button>`;
      li.firstElementChild.addEventListener('click', () => openSheet(it, src));
      ul.appendChild(li);
    }
    const soon = soonItems();
    const bar = $('#urgentBar');
    bar.classList.toggle('hidden', soon.length === 0);
    bar.textContent = `${ALERT_DAYS}일 안에 써야 할 재료 ${soon.length}개`;
  }
  $('#urgentBar').addEventListener('click', () => switchView('viewRecipe'));

  // ---------------- 상세 시트 (2번 터치로 삭제) ----------------
  let sheetItem = null;
  function openSheet(it, src) {
    sheetItem = it;
    $('#sheetPhoto').src = src;
    $('#sheetPhoto').classList.toggle('hidden', !src);
    $('#sheetName').textContent = it.name;
    const d = daysLeft(it.expiry);
    $('#sheetDate').textContent = `유통기한 ${it.expiry.replace(/-/g, '.')} (${dLabel(d)})`;
    openLayer('#sheet');
  }
  $('#sheetDone').addEventListener('click', async () => {
    if (!sheetItem) return;
    await store.del(sheetItem.id);
    cancelNative(sheetItem);
    toast(`${sheetItem.name} 삭제했어요`);
    closeLayer();
    load();
  });
  $('#sheetRecipe').addEventListener('click', () => {
    const name = sheetItem && sheetItem.name;
    closeLayer();
    switchView('viewRecipe');
    if (name && name !== NONAME) renderRecipes([name]);
  });

  // ---------------- 카메라 등록 (카메라 -> 촬영 -> 기간 버튼 = 3번) ----------------
  const video = $('#camVideo');
  const camPhoto = $('#camPhoto');
  let stream = null;
  let photoBlob = null;

  function stopStream() {
    if (stream) stream.getTracks().forEach((t) => t.stop());
    stream = null;
    video.srcObject = null;
  }

  function resetCamera() {
    saving = false;
    photoBlob = null;
    camPhoto.classList.add('hidden');
    camPhoto.removeAttribute('src');
    $('#camNoPhoto').classList.add('hidden');
    video.classList.remove('hidden');
    $('#camShootBar').classList.remove('hidden');
    $('#camForm').classList.add('hidden');
    $('#inName').value = '';
    $('#inDate').value = '';
  }

  async function startStream() {
    stopStream();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return false;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false,
      });
      video.srcObject = stream;
      return true;
    } catch (e) {
      toast('카메라를 쓸 수 없어요. 셔터를 누르면 사진을 고를 수 있어요');
      return false;
    }
  }

  $('#btnCamera').addEventListener('click', () => {
    resetCamera();
    openLayer('#camera');
    startStream();
  });
  $('#camClose').addEventListener('click', closeLayer);
  $('#camRetake').addEventListener('click', () => { resetCamera(); startStream(); });

  function showForm() {
    $('#camShootBar').classList.add('hidden');
    $('#camForm').classList.remove('hidden');
    $('#inName').focus(); // 키보드 자동으로 올려서 추가 터치 없음
  }

  $('#camShutter').addEventListener('click', () => {
    if (!stream || !video.videoWidth) { $('#fileFallback').click(); return; }
    const max = 1024;
    const sc = Math.min(1, max / Math.max(video.videoWidth, video.videoHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(video.videoWidth * sc);
    c.height = Math.round(video.videoHeight * sc);
    c.getContext('2d').drawImage(video, 0, 0, c.width, c.height);
    camPhoto.src = c.toDataURL('image/jpeg', 0.8);
    camPhoto.classList.remove('hidden');
    video.classList.add('hidden');
    stopStream();
    c.toBlob((b) => { photoBlob = b; }, 'image/jpeg', 0.8);
    showForm();
  });

  $('#fileFallback').addEventListener('change', async (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    photoBlob = await shrink(f);
    camPhoto.src = URL.createObjectURL(photoBlob);
    camPhoto.classList.remove('hidden');
    video.classList.add('hidden');
    showForm();
  });

  // ---------------- 사진 올리기 (사진 → 사진 선택 → 기간 버튼 = 3번) ----------------
  $('#btnGallery').addEventListener('click', () => $('#galleryInput').click());
  $('#galleryInput').addEventListener('change', async (e) => {
    const f = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!f) return;
    if (!/^image\//.test(f.type || 'image/')) { toast('사진 파일만 올릴 수 있어요'); return; }
    resetCamera();
    photoBlob = await shrink(f);
    camPhoto.src = URL.createObjectURL(photoBlob);
    camPhoto.classList.remove('hidden');
    video.classList.add('hidden');
    if (layer !== '#camera') openLayer('#camera');
    showForm();
  });

  // ---------------- 음성 등록 (음성 → 말하기 = 1번, 기간을 안 말하면 +1번) ----------------
  const SpeechNative = isNative ? Plug.SpeechRecognition : null;
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let recog = null;
  let listening = false;

  function stopListening() {
    listening = false;
    if (recog) { try { recog.abort(); } catch (e) { /* */ } recog = null; }
    if (SpeechNative) SpeechNative.stop().catch(() => {});
  }

  // 음성을 듣고 인식 후보 문장들을 돌려줌
  async function listen() {
    if (SpeechNative) {
      const av = await SpeechNative.available().catch(() => ({ available: false }));
      if (!av.available) throw new Error('unsupported');
      let p = await SpeechNative.checkPermissions().catch(() => ({}));
      if (p.speechRecognition !== 'granted') p = await SpeechNative.requestPermissions().catch(() => ({}));
      if (p.speechRecognition !== 'granted') throw new Error('denied');
      const r = await SpeechNative.start({ language: 'ko-KR', maxResults: 3, prompt: '예) 우유 3일, 두부 다음 주', partialResults: false, popup: true });
      return (r && r.matches) || [];
    }
    if (!SR) throw new Error('unsupported');
    return new Promise((resolve, reject) => {
      const r = new SR();
      recog = r;
      r.lang = 'ko-KR';
      r.interimResults = true;
      r.maxAlternatives = 3;
      r.continuous = false;
      let finals = [];
      r.onresult = (e) => {
        const res = e.results[e.results.length - 1];
        $('#voiceLive').textContent = `"${res[0].transcript}"`;
        if (res.isFinal) finals = Array.from(res).map((a) => a.transcript);
      };
      r.onerror = (e) => reject(new Error(e.error === 'not-allowed' || e.error === 'service-not-allowed' ? 'denied' : e.error || 'error'));
      r.onend = () => { recog = null; resolve(finals); };
      try { r.start(); } catch (e) { reject(e); }
    });
  }

  function voiceError(e) {
    const m = e && e.message;
    if (m === 'aborted') return;
    if (m === 'unsupported') toast('이 기기는 음성 인식을 지원하지 않아요. 키보드의 마이크 버튼을 이용해 주세요', 3500);
    else if (m === 'denied') toast('마이크 권한을 허용해 주세요', 3000);
    else if (m === 'no-speech') toast('말씀이 들리지 않았어요. 다시 눌러주세요');
    else toast('음성 인식에 실패했어요. 다시 눌러주세요');
  }

  // 하단 "음성" 버튼: 말한 재료를 바로 저장 (여러 개 가능)
  $('#btnVoice').addEventListener('click', async () => {
    if (listening) return;
    listening = true;
    if (!SpeechNative) {
      $('#voiceLive').textContent = '예) "우유 3일", "두부 다음 주", "계란 1월 10일까지"';
      await openLayer('#voice');
    } else if (closing) await closing;
    let cands;
    try { cands = await listen(); } catch (e) {
      listening = false;
      if (layer === '#voice') await closeLayer();
      voiceError(e);
      if (e.message === 'unsupported') openManual('');
      return;
    }
    const cancelled = !listening; // 듣는 중에 바깥/뒤로가기로 취소
    listening = false;
    if (layer === '#voice') await closeLayer();
    if (cancelled) return;
    const { text, items: parsed } = self.VoiceParse.best(cands);
    if (!parsed.length) { toast(text ? `"${text}" 재료를 못 찾았어요. 다시 말씀해 주세요` : '말씀이 들리지 않았어요. 다시 눌러주세요', 3000); return; }
    const ready = parsed.filter((x) => x.expiry);
    const pending = parsed.filter((x) => !x.expiry);
    const saved = [];
    for (const x of ready) saved.push(await createItem(x.name || NONAME, x.expiry, null));
    if (saved.length) {
      switchView('viewList');
      await load();
      const label = saved.map((it) => `${it.name}(${dLabel(daysLeft(it.expiry))})`).join(', ');
      toast(`${label} 저장!`, 4500, { label: '되돌리기', fn: () => undoItems(saved) });
    }
    // 기간을 말하지 않은 재료는 기간 버튼 화면으로 (1번 더 누르면 저장)
    if (pending.length) openManual(pending[0].name || '');
  });

  async function undoItems(list) {
    for (const it of list) { await store.del(it.id); cancelNative(it); }
    await load();
    toast('되돌렸어요');
  }

  // 사진 없이 이름+기간만 고르는 화면
  function openManual(name) {
    resetCamera();
    video.classList.add('hidden');
    $('#camNoPhoto').classList.remove('hidden');
    $('#inName').value = name;
    openLayer('#camera');
    $('#camShootBar').classList.add('hidden');
    $('#camForm').classList.remove('hidden');
    if (!name) $('#inName').focus();
  }

  // 등록 화면의 마이크: 이름(+기간)을 말로 입력, 기간까지 말하면 바로 저장
  $('#btnNameMic').addEventListener('click', async () => {
    if (listening) return;
    listening = true;
    const btn = $('#btnNameMic');
    btn.classList.add('on');
    $('#inName').placeholder = '듣고 있어요... 예) 우유 3일';
    let cands;
    try { cands = await listen(); } catch (e) { voiceError(e); cands = null; }
    btn.classList.remove('on');
    $('#inName').placeholder = '재료 이름 (예: 우유, 계란)';
    const wasListening = listening;
    listening = false;
    if (!cands || !wasListening || layer !== '#camera') return;
    const { text, items: parsed } = self.VoiceParse.best(cands);
    const first = parsed[0];
    if (!first) { if (text) $('#inName').value = text.trim(); return; }
    if (first.name) $('#inName').value = first.name;
    if (first.expiry) saveItem(first.expiry);
  });

  function shrink(file) {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const max = 1024;
        const sc = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * sc);
        c.height = Math.round(img.height * sc);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(img.src);
        c.toBlob((b) => resolve(b || file), 'image/jpeg', 0.8);
      };
      img.onerror = () => resolve(file);
      img.src = URL.createObjectURL(file);
    });
  }

  document.querySelectorAll('.date-chip[data-days]').forEach((b) =>
    b.addEventListener('click', () => {
      const d = todayStart();
      d.setDate(d.getDate() + Number(b.dataset.days));
      saveItem(fmt(d));
    }));
  $('#inDate').addEventListener('change', (e) => { if (e.target.value) saveItem(e.target.value); });

  let saving = false; // 기간 버튼 연타 시 중복 저장 방지
  async function saveItem(expiry) {
    if (saving) return;
    saving = true;
    askPermission(); // 첫 저장 때 알림 권한 요청 (별도 설정 없이)
    // 촬영 직후 toBlob이 아직 안 끝났으면 잠깐 대기
    for (let i = 0; i < 20 && !photoBlob && camPhoto.src; i++) await new Promise((r) => setTimeout(r, 50));
    const name = $('#inName').value.trim() || NONAME;
    try { await createItem(name, expiry, photoBlob); } catch (e) { saving = false; toast('저장에 실패했어요. 다시 눌러주세요'); return; }
    closeLayer();
    switchView('viewList');
    await load();
    toast(`${name} 저장! (${dLabel(daysLeft(expiry))})`);
  }

  async function createItem(name, expiry, photo) {
    const item = {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
      nid: Math.floor(Math.random() * 2000000000) + 1,
      name,
      expiry,
      photo: photo || null,
      createdAt: Date.now(),
      notified: false,
    };
    await store.put(item);
    askPermission();
    rememberName(name);
    scheduleNative(item);
    return item;
  }

  // 재료 이름 자동완성
  const BASE_NAMES = ['우유', '계란', '두부', '대파', '양파', '감자', '당근', '애호박', '버섯', '양배추', '배추', '김치', '돼지고기', '소고기', '닭고기', '햄', '소시지', '어묵', '베이컨', '치즈', '요거트', '식빵', '콩나물', '시금치', '오이', '토마토', '파프리카', '브로콜리', '고등어', '오징어', '새우', '연어', '참치캔', '떡', '만두', '사과', '바나나'];
  function rememberName(n) {
    if (n === NONAME) return;
    const r = JSON.parse(localStorage.getItem('recentNames') || '[]').filter((x) => x !== n);
    r.unshift(n);
    localStorage.setItem('recentNames', JSON.stringify(r.slice(0, 30)));
    fillNames();
  }
  function fillNames() {
    const r = JSON.parse(localStorage.getItem('recentNames') || '[]');
    const all = [...new Set([...r, ...BASE_NAMES])];
    $('#ingredientList').innerHTML = all.map((n) => `<option value="${esc(n)}">`).join('');
  }

  // ---------------- 알림 ----------------
  async function askPermission() {
    try {
      if (isNative && LocalNoti) {
        const p = await LocalNoti.checkPermissions();
        if (p.display !== 'granted') await LocalNoti.requestPermissions();
      } else if ('Notification' in window && Notification.permission === 'default') {
        await Notification.requestPermission();
        registerPeriodic();
      }
    } catch (e) { /* 무시 */ }
    updateNotifyState();
  }

  // 앱: 유통기한 5일 전 오전 9시에 기기에서 직접 알림 예약 (앱이 꺼져 있어도 울림)
  async function scheduleNative(item) {
    if (!LocalNoti) return;
    const exp = parseDate(item.expiry);
    let at = new Date(exp);
    at.setDate(at.getDate() - ALERT_DAYS);
    at.setHours(ALERT_HOUR, 0, 0, 0);
    const now = new Date();
    if (at <= now) { // 이미 5일 이내면 다음 오전 9시
      at = new Date(now);
      at.setHours(ALERT_HOUR, 0, 0, 0);
      if (at <= now) at.setDate(at.getDate() + 1);
    }
    const end = new Date(exp); end.setHours(23, 59, 0, 0);
    if (at > end) return;
    const left = Math.round((exp - new Date(at.getFullYear(), at.getMonth(), at.getDate())) / 86400000);
    try {
      await LocalNoti.schedule({
        notifications: [{
          id: item.nid,
          title: `${item.name} 유통기한 ${dLabel(left)}`,
          body: '남은 재료로 만들 수 있는 인기 레시피를 확인해 보세요!',
          schedule: { at, allowWhileIdle: true },
          extra: { view: 'recipe' },
        }],
      });
    } catch (e) { console.warn('알림 예약 실패', e); }
  }
  function cancelNative(item) {
    if (LocalNoti && item.nid) LocalNoti.cancel({ notifications: [{ id: item.nid }] }).catch(() => {});
  }

  // 웹: 앱을 열 때 + (설치된 PWA면) 백그라운드 주기 동기화로 확인
  async function registerPeriodic() {
    try {
      if (!swReg || !('periodicSync' in swReg)) return;
      const st = await navigator.permissions.query({ name: 'periodic-background-sync' });
      if (st.state === 'granted') await swReg.periodicSync.register('expiry-check', { minInterval: 6 * 3600 * 1000 });
    } catch (e) { /* 미지원 브라우저 */ }
  }
  async function webCheck() {
    if (isNative || !swReg) return;
    try { if (await checkAndNotify(swReg)) load(); } catch (e) { /* 무시 */ }
  }

  async function updateNotifyState() {
    let on = false;
    if (isNative && LocalNoti) {
      try { on = (await LocalNoti.checkPermissions()).display === 'granted'; } catch (e) { /* */ }
    } else if ('Notification' in window) {
      on = Notification.permission === 'granted';
    }
    $('#notifyState').textContent = on ? '알림이 켜져 있어요' : '알림이 꺼져 있어요. 위 버튼을 눌러 켜주세요';
    $('#btnNotify').textContent = on ? '테스트 알림 보내기' : '알림 켜기';
  }

  $('#btnSettings').addEventListener('click', () => {
    $('#inApiKey').value = localStorage.getItem('ytKey') || '';
    updateNotifyState();
    openLayer('#settings');
  });
  $('#btnNotify').addEventListener('click', async () => {
    await askPermission();
    const title = '유통기한 지킴이';
    const body = `알림이 켜졌어요. 유통기한 ${ALERT_DAYS}일 전에 알려드릴게요.`;
    if (isNative && LocalNoti) {
      LocalNoti.schedule({ notifications: [{ id: 1, title, body, schedule: { at: new Date(Date.now() + 1500) } }] }).catch(() => {});
    } else if (swReg && Notification.permission === 'granted') {
      swReg.showNotification(title, { body, icon: 'icons/icon-192.png' });
    } else {
      toast('브라우저 설정에서 알림을 허용해 주세요');
    }
  });
  $('#btnSaveKey').addEventListener('click', () => {
    localStorage.setItem('ytKey', $('#inApiKey').value.trim());
    toast('저장했어요');
    closeLayer();
  });

  // ---------------- 레시피 추천 (유튜브 조회수순) ----------------
  const ytKey = () => localStorage.getItem('ytKey') || CFG.YOUTUBE_API_KEY || '';
  const ytSearchUrl = (q) => `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}&sp=CAM%253D`; // 조회수순 정렬
  const views = (n) => {
    const t = (x) => String(Number(x.toFixed(1)));
    if (n >= 99995000) return `${t(n / 1e8)}억회`;
    if (n >= 1e5) return `${Math.round(n / 1e4)}만회`;
    if (n >= 1e4) return `${t(n / 1e4)}만회`;
    return `${n.toLocaleString('ko-KR')}회`;
  };
  let recipeToken = 0;

  async function renderRecipes(forceNames) {
    const token = ++recipeToken;
    const head = $('#recipeHead');
    const body = $('#recipeBody');
    const named = (list) => [...new Set(list.filter((i) => i.name !== NONAME).map((i) => i.name))];

    let names = forceNames || named(soonItems());
    let note = `${ALERT_DAYS}일 안에 써야 할 재료`;
    if (!forceNames && !names.length) {
      names = named(items.filter((i) => daysLeft(i.expiry) >= 0)).slice(0, 3);
      note = `${ALERT_DAYS}일 안에 끝나는 재료가 없어서, 가장 먼저 끝나는 재료로 추천해요`;
    }
    if (!names.length) {
      head.innerHTML = '';
      body.innerHTML = `<div class="empty"><p class="big">추천할 재료가 없어요</p><p>재료를 등록할 때 <b>이름</b>을 적으면<br/>유튜브 인기 레시피를 찾아드려요</p></div>`;
      return;
    }
    head.innerHTML = `<p>${esc(note)}</p><div class="chips">${names.map((n) => `<span class="chip">${esc(n)}</span>`).join('')}</div>`;

    const queries = [];
    if (names.length >= 2) queries.push({ label: `${names.slice(0, 3).join(' + ')} 한번에`, q: `${names.slice(0, 3).join(' ')} 요리 레시피` });
    names.slice(0, 4).forEach((n) => queries.push({ label: `${n} 요리`, q: `${n} 요리 레시피` }));

    const key = ytKey();
    if (!key) { body.innerHTML = linkCards(queries); return; }

    body.innerHTML = '<div class="loading">유튜브 인기 레시피를 찾는 중...</div>';
    try {
      const results = await Promise.all(queries.map((x) => ytSearch(x.q, key)));
      if (token !== recipeToken) return;
      const seen = new Set();
      body.innerHTML = queries.map((x, i) => {
        const vids = results[i].filter((v) => !seen.has(v.id) && seen.add(v.id)).slice(0, 3);
        if (!vids.length) return '';
        return `<div class="recipe-group"><h3>${esc(x.label)}</h3>${vids.map((v) => `
          <a class="video" href="https://www.youtube.com/watch?v=${v.id}" target="_blank" rel="noopener">
            <img src="${v.thumb}" alt="" loading="lazy" />
            <div><div class="t">${esc(v.title)}</div><div class="m">${esc(v.ch)} · 조회수 ${views(v.views)}</div></div>
          </a>`).join('')}</div>`;
      }).join('') + `<div class="recipe-group"><h3>더 보기</h3>${linkCards(queries.slice(0, 1))}</div>`;
    } catch (e) {
      if (token !== recipeToken) return;
      body.innerHTML = linkCards(queries);
    }
  }

  function linkCards(queries) {
    return queries.map((x) => `
      <a class="yt-link" href="${ytSearchUrl(x.q)}" target="_blank" rel="noopener">
        <div>${esc(x.label)} 레시피<small>유튜브 조회수 높은 순으로 보기</small></div>
        <span class="go">보기</span>
      </a>`).join('');
  }

  const decode = (s) => { const t = document.createElement('textarea'); t.innerHTML = s; return t.value; };

  async function ytSearch(q, key) {
    const ck = 'yt:' + q;
    const cached = JSON.parse(localStorage.getItem(ck) || 'null');
    if (cached && Date.now() - cached.t < 24 * 3600 * 1000) return cached.v; // 하루 캐시로 API 할당량 절약
    const p = new URLSearchParams({ part: 'snippet', type: 'video', order: 'viewCount', maxResults: '6', q, regionCode: 'KR', relevanceLanguage: 'ko', safeSearch: 'moderate', key });
    const r = await fetch('https://www.googleapis.com/youtube/v3/search?' + p);
    if (!r.ok) throw new Error('youtube ' + r.status);
    const j = await r.json();
    const ids = (j.items || []).map((x) => x.id.videoId).filter(Boolean);
    let stats = {};
    if (ids.length) {
      const r2 = await fetch(`https://www.googleapis.com/youtube/v3/videos?part=statistics&id=${ids.join(',')}&key=${key}`);
      if (r2.ok) ((await r2.json()).items || []).forEach((v) => { stats[v.id] = Number(v.statistics.viewCount || 0); });
    }
    const v = (j.items || []).filter((x) => x.id.videoId).map((x) => ({
      id: x.id.videoId,
      title: decode(x.snippet.title),
      ch: decode(x.snippet.channelTitle),
      thumb: (x.snippet.thumbnails.medium || x.snippet.thumbnails.default).url,
      views: stats[x.id.videoId] || 0,
    })).sort((a, b) => b.views - a.views);
    // 하루 지난 검색 캐시는 정리해서 저장공간이 계속 늘지 않게
    Object.keys(localStorage).filter((k) => k.startsWith('yt:')).forEach((k) => {
      try { if (Date.now() - JSON.parse(localStorage.getItem(k)).t > 24 * 3600 * 1000) localStorage.removeItem(k); } catch (e) { localStorage.removeItem(k); }
    });
    try { localStorage.setItem(ck, JSON.stringify({ t: Date.now(), v })); } catch (e) { /* 저장공간 부족 시 캐시 생략 */ }
    return v;
  }

  // ---------------- 배너 광고 ----------------
  function initAds() {
    const slot = $('#bottomStrip');
    if (isNative && AdMob) {
      slot.innerHTML = ''; // 네이티브 배너가 이 자리 위에 표시됨
      AdMob.initialize({ initializeForTesting: !!CFG.ADMOB_TESTING })
        .then(showNativeBanner)
        .catch((e) => console.warn('AdMob', e));
      return;
    }
    if (CFG.ADSENSE_CLIENT) {
      slot.innerHTML = `<ins class="adsbygoogle" style="display:inline-block;width:320px;height:50px" data-ad-client="${CFG.ADSENSE_CLIENT}" data-ad-slot="${CFG.ADSENSE_SLOT}"></ins>`;
      const s = document.createElement('script');
      s.async = true;
      s.crossOrigin = 'anonymous';
      s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${CFG.ADSENSE_CLIENT}`;
      s.onload = () => { (window.adsbygoogle = window.adsbygoogle || []).push({}); };
      document.head.appendChild(s);
    }
  }
  let bannerShown = false;
  function showNativeBanner() {
    if (!AdMob) return;
    const navH = parseInt(getComputedStyle(document.documentElement).getPropertyValue('--nav-h'), 10) || 72;
    const p = bannerShown
      ? AdMob.resumeBanner()
      : AdMob.showBanner({ adId: CFG.ADMOB_BANNER_ID, adSize: 'BANNER', position: 'BOTTOM_CENTER', margin: navH, isTesting: !!CFG.ADMOB_TESTING });
    p.then(() => { bannerShown = true; }).catch(() => {});
  }
  function hideNativeBanner() { if (AdMob && bannerShown) AdMob.hideBanner().catch(() => {}); }

  // ---------------- 시작 ----------------
  async function init() {
    fillNames();
    await load();
    initAds();
    if (!isNative && 'serviceWorker' in navigator) {
      try {
        swReg = await navigator.serviceWorker.register('sw.js');
        await navigator.serviceWorker.ready;
        registerPeriodic();
        webCheck();
      } catch (e) { console.warn('SW', e); }
    }
    if (LocalNoti) {
      LocalNoti.addListener('localNotificationActionPerformed', () => switchView('viewRecipe'));
    }
    // 안드로이드 뒤로가기: 창 닫기 → 목록으로 → 앱 내리기 (바로 종료되지 않게)
    if (AppPlug) {
      AppPlug.addListener('backButton', () => {
        if (layer) closeLayer();
        else if (!$('#viewList').classList.contains('active')) switchView('viewList');
        else AppPlug.minimizeApp().catch(() => AppPlug.exitApp());
      });
    }
    if (history.state && history.state.layer) history.replaceState(null, ''); // 새로고침 전 열려 있던 화면 기록 정리
    if (location.hash === '#recipe') { history.replaceState(null, '', location.pathname); switchView('viewRecipe'); }
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') { load(); webCheck(); }
    });
    // 자정이 지나면 D-day 갱신
    setInterval(() => { renderList(); webCheck(); }, 30 * 60 * 1000);
  }
  init();
})();
