// 음성으로 말한 문장에서 "재료 이름 + 유통기한"을 뽑아내는 파서
// 예) "우유 3일" / "두부 다음 주" / "계란 1월 10일까지" / "3일 남은 우유" / "우유 3일, 두부 5일"
(function (g) {
  const NATIVE = { 한: 1, 하나: 1, 두: 2, 둘: 2, 세: 3, 셋: 3, 석: 3, 네: 4, 넷: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9, 열: 10, 열한: 11, 열두: 12 };
  const SINO = { 일: 1, 이: 2, 삼: 3, 사: 4, 오: 5, 육: 6, 륙: 6, 칠: 7, 팔: 8, 구: 9 };
  const DAY_WORDS = { 하루: 1, 이틀: 2, 사흘: 3, 나흘: 4, 닷새: 5, 엿새: 6, 이레: 7, 열흘: 10, 보름: 15 };
  const REL = { 오늘: 0, 금일: 0, 당일: 0, 내일: 1, 낼: 1, 모레: 2, 내일모레: 2, 글피: 3 };

  // "삼십", "십오", "12" 같은 숫자 읽기
  function num(s) {
    if (!s) return NaN;
    if (/^\d+$/.test(s)) return Number(s);
    if (NATIVE[s] != null) return NATIVE[s];
    let total = 0, cur = 0;
    for (const ch of s) {
      if (ch === '십') { total += (cur || 1) * 10; cur = 0; }
      else if (SINO[ch] != null) cur = SINO[ch];
      else return NaN;
    }
    return total + cur;
  }

  const N = '(\\d{1,3}|[일이삼사오육칠팔구십]{1,3})';
  const NN = '(\\d{1,2}|한|하나|두|둘|세|셋|석|네|넷|다섯|여섯|일곱|여덟|아홉|열한|열두|열|[일이삼사육칠팔구십]{1,2})';
  const SUFFIX = '(?:\\s*(?:까지|이내|안에|후|뒤|남았어요|남았어|남았다|남음|남은|짜리|정도|쯤|만에))*';
  const PATTERNS = [
    // 2027년 1월 10일 / 1월 10일
    { re: new RegExp(`(?:(\\d{4})\\s*년\\s*)?${N}\\s*월\\s*${N}\\s*일` + SUFFIX, 'g'), fn: (m) => ({ abs: [m[1] ? Number(m[1]) : null, num(m[2]), num(m[3])] }) },
    // 2027.1.10 / 1/10 / 1.10
    { re: new RegExp('(?:(\\d{4})[./-])?(\\d{1,2})[./](\\d{1,2})' + SUFFIX, 'g'), fn: (m) => ({ abs: [m[1] ? Number(m[1]) : null, Number(m[2]), Number(m[3])] }) },
    { re: new RegExp('(내일\\s*모레|오늘|금일|당일|내일|낼|모레|글피)' + SUFFIX, 'g'), fn: (m) => ({ days: REL[m[1].replace(/\s/g, '')] }) },
    { re: new RegExp('다음\\s*(주|달)' + SUFFIX, 'g'), fn: (m) => ({ days: m[1] === '주' ? 7 : 30 }) },
    { re: new RegExp('(하루|이틀|사흘|나흘|닷새|엿새|이레|열흘|보름)' + SUFFIX, 'g'), fn: (m) => ({ days: DAY_WORDS[m[1]] }) },
    { re: new RegExp(`${NN}\\s*(?:개월|달)\\s*(반)?` + SUFFIX, 'g'), fn: (m) => ({ days: num(m[1]) * 30 + (m[2] ? 15 : 0) }) },
    { re: new RegExp(`${NN}\\s*(?:주일|주)` + SUFFIX, 'g'), fn: (m) => ({ days: num(m[1]) * 7 }) },
    { re: new RegExp('(\\d{1,3})\\s*일' + SUFFIX, 'g'), fn: (m) => ({ days: Number(m[1]) }) },
  ];

  const FILLER = /^(?:음+|어+|아+|그+|저+|저기|저기요|그러니까|그니까|그러면|그럼|이거|이것|그거|저거|말이야|있잖아|뭐지|그리고|너무|되게|좀|유통\s*기한(?:은|이)?|유효\s*기간(?:은|이)?|소비\s*기한(?:은|이)?|기한(?:은|이)?|등록(?:해\s*줘|해\s*주세요|해)?|추가(?:해\s*줘|해\s*주세요|해)?|저장(?:해\s*줘|해\s*주세요|해)?|해\s*줘|이에요|예요|입니다|이야|요|있어|있어요|샀어|사\s*왔어|남은|남았어|약|대략)$/;

  function cleanName(s) {
    let t = s.replace(/[.,!?~·"'“”‘’()]/g, ' ').replace(/\s+/g, ' ').trim();
    const words = t.split(' ').filter((w) => w && !FILLER.test(w));
    t = words.join(' ').replace(/(?:는|은|를|을)$/, (p, off, str) => (str.length - p.length >= 2 ? '' : p)).trim();
    t = t.replace(/(?:이랑|랑|하고|과|와)$/, '').trim();
    return t || null;
  }

  function toISO(d) {
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }

  function resolve(spec, now) {
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if (spec.abs) {
      const [y, mo, d] = spec.abs;
      if (!(mo >= 1 && mo <= 12 && d >= 1 && d <= 31)) return null;
      let dt = new Date(y || today.getFullYear(), mo - 1, d);
      if (dt.getMonth() !== mo - 1) return null; // 2월 30일 같은 날짜
      // 올해 날짜가 이미 지났으면 내년으로 (단, 최근 7일 이내는 이미 지난 재료로 봄)
      if (!y && (today - dt) / 86400000 > 7) dt = new Date(today.getFullYear() + 1, mo - 1, d);
      return toISO(dt);
    }
    if (spec.days != null && spec.days >= 0 && spec.days <= 3650) {
      const dt = new Date(today);
      dt.setDate(dt.getDate() + spec.days);
      return toISO(dt);
    }
    return null;
  }

  // 한 덩어리에서 날짜 표현을 모두 찾아 앞/뒤 글자와 짝지음
  function parseSegment(seg, now) {
    const hits = [];
    for (const p of PATTERNS) {
      p.re.lastIndex = 0;
      let m;
      while ((m = p.re.exec(seg))) {
        const s = m.index, e = s + m[0].length;
        if (hits.some((h) => s < h.e && e > h.s)) continue; // 앞 패턴과 겹치면 무시
        const before = seg[s - 1];
        if (before && /[가-힣]/.test(before) && !/\s/.test(before) && !/^\d/.test(m[0])) {
          // "오일", "열무" 같은 단어 중간은 날짜로 보지 않음 (숫자로 시작하면 허용: "우유3일")
          continue;
        }
        const expiry = resolve(p.fn(m), now);
        if (expiry) hits.push({ s, e, expiry });
      }
    }
    hits.sort((a, b) => a.s - b.s);
    const gaps = [];
    let pos = 0;
    for (const h of hits) { gaps.push(seg.slice(pos, h.s)); pos = h.e; }
    gaps.push(seg.slice(pos));
    const names = gaps.map(cleanName);
    const out = [];
    if (!hits.length) { if (names[0]) out.push({ name: names[0], expiry: null }); return out; }
    if (names[0]) {
      // 이름 먼저: "우유 3일 두부 5일"
      hits.forEach((h, i) => out.push({ name: names[i], expiry: h.expiry }));
      if (names[hits.length]) out.push({ name: names[hits.length], expiry: null });
    } else {
      // 날짜 먼저: "3일 남은 우유"
      hits.forEach((h, i) => out.push({ name: names[i + 1], expiry: h.expiry }));
    }
    return out.filter((x) => x.name || x.expiry);
  }

  function parse(text, now = new Date()) {
    if (!text) return [];
    const t = String(text).replace(/\s+/g, ' ').trim();
    const segs = t.split(/\s*(?:,|，|그리고|그 다음에|다음에|및)\s*|(?<=[가-힣\d])(?:이랑|랑|하고)\s+/);
    return segs.flatMap((s) => (s && s.trim() ? parseSegment(s.trim(), now) : []));
  }

  // 여러 인식 후보 중 가장 쓸만한 것 고르기 (이름+날짜가 다 있는 것 우선)
  function best(candidates, now = new Date()) {
    let pick = null, score = -1;
    for (const c of candidates || []) {
      const r = parse(c, now);
      const sc = r.filter((x) => x.name && x.expiry).length * 10 + r.filter((x) => x.name || x.expiry).length;
      if (sc > score) { score = sc; pick = { text: c, items: r }; }
    }
    return pick || { text: '', items: [] };
  }

  // ---------- 수정 명령 ----------
  // 예) "2번은 두부", "두 번째 3일", "세 번째 삭제", "우유를 요거트로 바꿔", "우유는 5일", "전부 1주", "마지막 거 빼"
  // list: [{ name }]  →  { ops: [{ idx, op: 'rename'|'date'|'delete', name?, expiry? }], miss: [못 알아들은 부분] }
  const ORD = { 첫: 1, 처음: 1, 한: 1, 두: 2, 둘: 2, 세: 3, 셋: 3, 네: 4, 넷: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9, 열: 10 };
  const RE_ORD = /^(?:(\d{1,2})\s*(?:번째|번|째)|(첫|한|두|둘|세|셋|네|넷|다섯|여섯|일곱|여덟|아홉|열)\s*(?:번째|번\s*째|째)|(첫|둘|셋|넷|다섯|여섯|일곱|여덟|아홉|열)째|(처음|맨\s*앞|마지막|맨\s*끝|끝))\s*(?:에\s*있는\s*)?(?:거|것|꺼|사진|재료|칸)?\s*(?:은|는|이|가|을|를|도|의)?\s*/;
  const RE_ALL = /^(?:전부|모두|다(?=\s|$)|전체|몽땅|싹\s*다)\s*(?:다(?=\s|$))?\s*(?:은|는|를|을)?\s*/;
  const RE_DEL = /(삭제|빼\s*(?:줘|주세요|라)?$|빼$|지워|없애|제외|필요\s*없|취소)/;
  const VERB = /\s*(?:으로|로)?\s*(?:바꿔\s*(?:줘|주세요)?|바꾸기|바꿔라|변경(?:해\s*(?:줘|주세요)?)?|수정(?:해\s*(?:줘|주세요)?)?|고쳐\s*(?:줘|주세요)?|해\s*(?:줘|주세요)?|할래|이야|야|이에요|예요|입니다|이다|맞아)\s*$/;
  const squash = (s) => String(s || '').replace(/\s+/g, '');

  function findByName(list, nm) {
    const t = squash(nm);
    if (!t) return -1;
    let i = list.findIndex((x) => squash(x.name) === t);
    if (i < 0) i = list.findIndex((x) => x.name && (squash(x.name).includes(t) || t.includes(squash(x.name))));
    return i;
  }

  function command(text, list, now = new Date()) {
    const ops = [], miss = [];
    if (!text || !list || !list.length) return { ops, miss: text ? [text] : [] };
    const clauses = String(text).replace(/\s+/g, ' ').trim().split(/\s*(?:,|，|그리고|그 다음|다음은)\s*/).filter(Boolean);
    let lastIdx = null;
    for (let c of clauses) {
      c = c.replace(/^(?:(?:음+|어+|아+|그+|저+|저기|그러니까|그니까|그럼|아니|아니야)\s+)+/, '').trim();
      let idxs = null;
      let m = c.match(RE_ORD);
      if (m) {
        let n = m[1] ? Number(m[1]) : m[2] ? ORD[m[2]] : m[3] ? ORD[m[3]] : /마지막|끝/.test(m[4]) ? list.length : 1;
        if (n >= 1 && n <= list.length) idxs = [n - 1];
        c = c.slice(m[0].length).trim();
      } else if ((m = c.match(RE_ALL)) && m[0].trim()) {
        idxs = list.map((_, i) => i);
        c = c.slice(m[0].length).trim();
      }
      // "우유를 요거트로 바꿔" / "우유 말고 요거트"
      let rn = !idxs && (c.match(/^(.+?)\s*(?:을|를)\s+(.+?)\s*(?:으로|로)(?:\s+.*)?$/) || c.match(/^(.+?)\s+(?:말고|아니고|아니라|대신)\s+(.+)$/));
      if (rn) {
        const i = findByName(list, rn[1]);
        if (i >= 0) {
          const pr = parse(rn[2].replace(VERB, ''), now)[0];
          if (pr && pr.expiry) { if (pr.name) ops.push({ idx: i, op: 'rename', name: pr.name }); ops.push({ idx: i, op: 'date', expiry: pr.expiry }); lastIdx = i; continue; }
          const to = cleanName(rn[2].replace(VERB, ''));
          if (to) { ops.push({ idx: i, op: 'rename', name: to }); lastIdx = i; continue; }
        }
      }
      if (!idxs) {
        // 문장 앞이 목록에 있는 이름이면 그 재료: "우유는 5일", "두부 삭제"
        const head = c.match(/^(\S+?)(?:은|는|이|가|을|를|도)?(?:\s+|$)/);
        const i = head ? findByName(list, head[1].replace(/(?:은|는|을|를)$/, '')) : -1;
        if (i >= 0 && head && (RE_DEL.test(c) || parse(c.slice(head[0].length), now).some((x) => x.expiry))) {
          idxs = [i];
          c = c.slice(head[0].length).trim();
        }
      }
      if (RE_DEL.test(c) && c.replace(RE_DEL, '').replace(/[줘요라\s]/g, '').length <= 4) {
        const tgt = idxs || (lastIdx != null ? [lastIdx] : list.length === 1 ? [0] : null);
        if (tgt) { tgt.forEach((i) => ops.push({ idx: i, op: 'delete' })); continue; }
        miss.push(c); continue;
      }
      const body = c.replace(VERB, '').trim();
      const r = parse(body, now);
      const name = r.length ? r[0].name : null;
      const expiry = (r.find((x) => x.expiry) || {}).expiry || null;
      if (!name && !expiry) { if (c) miss.push(c); else if (idxs) miss.push(text); continue; }
      let tgt = idxs;
      if (!tgt && lastIdx != null && !name) tgt = [lastIdx];
      if (!tgt && list.length === 1) tgt = [0];
      if (!tgt) {
        // 이름 없는(확인 필요) 재료부터 채움
        const blank = list.findIndex((x, i) => !x.name && !ops.some((o) => o.idx === i && o.op === 'rename'));
        if (blank >= 0 && name) tgt = [blank];
      }
      if (!tgt) { miss.push(c); continue; }
      for (const i of tgt) {
        if (name && tgt.length === 1) ops.push({ idx: i, op: 'rename', name: name.replace(/(?:으로|로)$/, (p, o, s) => (s.length - p.length >= 2 ? '' : p)) });
        if (expiry) ops.push({ idx: i, op: 'date', expiry });
      }
      lastIdx = tgt.length === 1 ? tgt[0] : lastIdx;
    }
    return { ops, miss };
  }

  g.VoiceParse = { parse, best, command };
})(self);
