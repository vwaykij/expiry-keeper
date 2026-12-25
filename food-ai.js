// 사진 자동 분석: (1) 사물 인식(MobileNet, 기기 안에서 실행)  (2) 글자 인식(Tesseract, 한국어+영어)
// → 재료 이름 / 분류 / 유통기한(포장지 날짜 또는 보통 보관 기간)을 추정
// 사진은 서버로 보내지 않고 폰(브라우저) 안에서만 분석합니다.
(function (g) {
  const TESSERACT_URL = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
  let visionP = null, ocrP = null;

  function loadScript(src) {
    return new Promise((res, rej) => {
      if ([...document.scripts].some((s) => s.src.endsWith(src))) return res();
      const s = document.createElement('script');
      s.src = src; s.async = true;
      s.onload = () => res(); s.onerror = () => rej(new Error('load ' + src));
      document.head.appendChild(s);
    });
  }

  function loadVision() {
    if (!visionP) {
      visionP = (async () => {
        await loadScript('lib/tf.min.js');
        await loadScript('lib/mobilenet.min.js');
        return g.mobilenet.load({ version: 2, alpha: 1.0, modelUrl: 'models/mobilenet/model.json' });
      })().catch((e) => { visionP = null; throw e; });
    }
    return visionP;
  }

  function loadOCR() {
    if (!ocrP) {
      ocrP = (async () => {
        await loadScript(TESSERACT_URL);
        return g.Tesseract.createWorker(['kor', 'eng']);
      })().catch((e) => { ocrP = null; throw e; });
    }
    return ocrP;
  }

  // 미리 받아두기 (사진 고르는 동안 다운로드)
  function warmup() { loadVision().catch(() => {}); loadOCR().catch(() => {}); }

  async function toCanvas(blob, max, gray) {
    const bm = await createImageBitmap(blob);
    const sc = Math.min(1, max / Math.max(bm.width, bm.height));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(bm.width * sc));
    c.height = Math.max(1, Math.round(bm.height * sc));
    const x = c.getContext('2d', { willReadFrequently: !!gray });
    x.drawImage(bm, 0, 0, c.width, c.height);
    if (bm.close) bm.close();
    if (gray) {
      // 흑백 + 대비 올리기 (포장지 글자 인식률 향상)
      const d = x.getImageData(0, 0, c.width, c.height), p = d.data;
      for (let i = 0; i < p.length; i += 4) {
        let v = 0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2];
        v = Math.max(0, Math.min(255, (v - 128) * 1.4 + 128));
        p[i] = p[i + 1] = p[i + 2] = v;
      }
      x.putImageData(d, 0, 0);
    }
    return c;
  }

  // ---------- 포장지 글자에서 유통기한 날짜 찾기 ----------
  const KEY_EXP = /(유통\s*기한|소비\s*기한|유효\s*기간|품질\s*유지|까지|exp|best\s*before|use\s*by|bb\b)/i;
  const KEY_MFG = /(제조|생산|포장일|가공일|mfg|prod)/i;

  function iso(y, m, d) {
    const dt = new Date(y, m - 1, d);
    if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
    const p = (n) => String(n).padStart(2, '0');
    return `${y}-${p(m)}-${p(d)}`;
  }

  function findDate(text, now = new Date()) {
    if (!text) return null;
    // 숫자 사이의 O/o/l/I 같은 오인식 바로잡기
    let t = String(text);
    for (let k = 0; k < 2; k++) t = t.replace(/(?<=[\d.\-\/])[Oo](?=[\d.\-\/])/g, '0').replace(/(?<=[\d.\-\/])[lI|](?=[\d.\-\/])/g, '1');
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const res = [];
    const push = (y, m, d, idx, len) => {
      if (y < 100) y += 2000;
      if (y < 2020 || y > 2045) return;
      const v = iso(y, m, d);
      if (!v) return;
      const diff = (new Date(y, m - 1, d) - today) / 86400000;
      if (diff < -60 || diff > 1500) return;
      const before = t.slice(Math.max(0, idx - 18), idx);
      const after = t.slice(idx + len, idx + len + 6);
      let score = 0;
      if (KEY_EXP.test(before) || /까지/.test(after)) score += 5;
      if (KEY_MFG.test(before)) score -= 6;
      score += diff >= 0 ? 1 : 0;
      res.push({ v, score, diff });
    };
    let m;
    const reYMD = /(20\d{2}|\d{2})\s*[.\-/년]\s*(\d{1,2})\s*[.\-/월]\s*(\d{1,2})\s*일?/g;
    while ((m = reYMD.exec(t))) push(Number(m[1]), Number(m[2]), Number(m[3]), m.index, m[0].length);
    const re8 = /(?<!\d)(20\d{2})(\d{2})(\d{2})(?!\d)/g;
    while ((m = re8.exec(t))) push(Number(m[1]), Number(m[2]), Number(m[3]), m.index, m[0].length);
    // "01.10까지" 처럼 연도 없는 날짜 (키워드가 있을 때만)
    const reMD = /(?<![\d.])(\d{1,2})\s*[.\/월]\s*(\d{1,2})\s*일?\s*(?=까지)/g;
    while ((m = reMD.exec(t))) {
      let y = today.getFullYear();
      if (new Date(y, Number(m[1]) - 1, Number(m[2])) < today - 30 * 86400000) y += 1;
      push(y, Number(m[1]), Number(m[2]), m.index, m[0].length);
    }
    if (!res.length) return null;
    res.sort((a, b) => b.score - a.score || b.diff - a.diff);
    return res[0].score < -2 ? null : res[0].v;
  }

  function addDays(n, now = new Date()) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + n);
    const p = (x) => String(x).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }

  async function ocrText(worker, blob, max) {
    const c = await toCanvas(blob, max, true);
    const { data } = await worker.recognize(c);
    return data.text || '';
  }

  // 사진 한 장 분석. onUpdate(결과)로 중간 결과(사물 인식)를 먼저 알려주고, 글자 인식 후 최종 결과 반환
  async function analyze(blob, onUpdate) {
    const D = g.FoodDict;
    const out = { name: '', cat: '', expiry: null, dateFrom: '', nameFrom: '', conf: 0, labels: [], text: '' };
    const finish = () => {
      const it = out.name ? D.find(out.name) : null;
      out.cat = it ? it.cat : out.cat || '';
      if (!out.expiry) { out.expiry = addDays(it ? it.days : 7); out.dateFrom = 'guess'; }
      return out;
    };
    // 1) 사물 인식 (빠름)
    try {
      const model = await loadVision();
      const c = await toCanvas(blob, 320, false);
      const preds = await model.classify(c, 5);
      out.labels = preds.map((p) => `${p.className.split(',')[0]} ${p.probability.toFixed(2)}`);
      for (const p of preds) {
        const it = D.fromImageNet(p.className);
        if (it && p.probability >= 0.2) { out.name = it.name; out.nameFrom = 'photo'; out.conf = p.probability; break; }
      }
    } catch (e) { out.visionError = String(e.message || e); }
    if (onUpdate) onUpdate(finish(), false);
    if (out.dateFrom === 'guess') { out.expiry = null; out.dateFrom = ''; }

    // 2) 글자 인식: 상품명 + 유통기한 날짜
    try {
      const worker = await loadOCR();
      let text = await ocrText(worker, blob, 1280);
      let hit = D.fromText(text);
      let date = findDate(text);
      // 큰 글씨(상품명)는 작게 줄였을 때 더 잘 읽힘 → 못 찾으면 크기를 바꿔 다시
      for (const max of [640, 320]) {
        if (hit && date) break;
        const t2 = await ocrText(worker, blob, max);
        text += '\n' + t2;
        if (!hit) hit = D.fromText(t2);
        if (!date) date = findDate(t2);
      }
      out.text = text.replace(/\s+/g, ' ').trim().slice(0, 300);
      if (hit && (out.nameFrom !== 'photo' || out.conf < 0.6 || hit.score >= 3)) {
        out.name = hit.item.name; out.nameFrom = 'text'; out.conf = Math.max(out.conf, 0.8);
      }
      if (date) { out.expiry = date; out.dateFrom = 'label'; }
    } catch (e) { out.ocrError = String(e.message || e); }
    return finish();
  }

  g.FoodAI = { analyze, warmup, findDate, loadVision, loadOCR };
})(self);
