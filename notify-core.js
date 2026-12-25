// 앱(window)과 서비스워커(self) 양쪽에서 함께 쓰는 저장소 + 알림 로직
(function (g) {
  const DB_NAME = 'expiry-db';
  const STORE = 'items';

  function openDB() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function run(mode, fn) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const t = db.transaction(STORE, mode);
      const req = fn(t.objectStore(STORE));
      t.oncomplete = () => { db.close(); resolve(req ? req.result : undefined); };
      t.onerror = () => { db.close(); reject(t.error); };
    });
  }

  const store = {
    all: () => run('readonly', (s) => s.getAll()),
    put: (item) => run('readwrite', (s) => s.put(item)),
    del: (id) => run('readwrite', (s) => s.delete(id)),
  };

  const pad = (n) => String(n).padStart(2, '0');
  const fmt = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseDate = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const todayStart = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
  const daysLeft = (exp) => Math.round((parseDate(exp) - todayStart()) / 86400000);
  const dLabel = (n) => (n > 0 ? `D-${n}` : n === 0 ? 'D-DAY' : `${-n}일 지남`);

  // 웹 알림: 유통기한 ALERT_DAYS일 이내 + 아직 안 알린 재료를 모아서 1개 알림으로 보냄
  async function checkAndNotify(reg) {
    const cfg = g.APP_CONFIG || {};
    const days = cfg.ALERT_DAYS ?? 5;
    const hour = cfg.ALERT_HOUR ?? 9;
    if (!reg || typeof Notification === 'undefined' || Notification.permission !== 'granted') return 0;
    const now = new Date();
    if (now.getHours() < hour) return 0;
    const today = fmt(now);
    const items = await store.all();
    const due = items.filter((it) => {
      const d = daysLeft(it.expiry);
      return d >= 0 && d <= days && !it.notified && fmt(new Date(it.createdAt)) !== today;
    }).sort((a, b) => a.expiry.localeCompare(b.expiry));
    if (!due.length) return 0;
    const first = due[0];
    const title = due.length === 1
      ? `${first.name} 유통기한 ${dLabel(daysLeft(first.expiry))}`
      : `${first.name} 외 ${due.length - 1}개 유통기한 임박`;
    await reg.showNotification(title, {
      body: '남은 재료로 만들 수 있는 인기 레시피를 확인해 보세요!',
      icon: 'icons/icon-192.png',
      badge: 'icons/icon-192.png',
      tag: 'expiry-alert',
      data: { url: './#recipe' },
    });
    for (const it of due) { it.notified = true; await store.put(it); }
    return due.length;
  }

  g.ExpiryCore = { store, fmt, parseDate, todayStart, daysLeft, dLabel, checkAndNotify };
})(self);
