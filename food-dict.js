// 식재료 사전: 이름 / 분류 / 냉장 기준 보통 보관 기간(일) / 글자 인식용 키워드 / 사진 인식(ImageNet) 이름
// 사진에서 날짜를 못 찾으면 여기 "보관 기간"으로 유통기한을 예상합니다.
(function (g) {
  const C = { V: '채소', F: '과일', M: '육류', S: '수산물', D: '유제품', E: '달걀·두부', P: '가공식품', B: '음료·술', R: '빵·떡·면', J: '양념·소스', K: '반찬·김치', Z: '냉동식품', X: '기타' };
  // [이름, 분류, 기간, 키워드(| 구분), ImageNet 이름(| 구분)]
  const RAW = [
    ['우유', 'D', 7, '우유|milk|흰우유|저지방우유|멸균우유', 'carton|eggnog|milk can'],
    ['요거트', 'D', 10, '요거트|요구르트|요플레|yogurt|yoghurt|그릭', ''],
    ['치즈', 'D', 30, '치즈|cheese|모짜렐라|체다', ''],
    ['버터', 'D', 60, '버터|butter', ''],
    ['생크림', 'D', 5, '생크림|휘핑크림|cream', ''],
    ['두유', 'B', 14, '두유|soymilk|베지밀', ''],
    ['계란', 'E', 21, '계란|달걀|egg|eggs|특란|대란|왕란|구운란', ''],
    ['메추리알', 'E', 7, '메추리알', ''],
    ['두부', 'E', 5, '두부|tofu|부침두부|찌개두부', ''],
    ['순두부', 'E', 5, '순두부', ''],
    ['콩나물', 'V', 3, '콩나물', ''],
    ['숙주', 'V', 2, '숙주', ''],
    ['시금치', 'V', 3, '시금치|spinach', ''],
    ['상추', 'V', 4, '상추|lettuce|양상추', ''],
    ['깻잎', 'V', 5, '깻잎', ''],
    ['대파', 'V', 10, '대파|파|green onion', ''],
    ['쪽파', 'V', 5, '쪽파', ''],
    ['양파', 'V', 30, '양파|onion', ''],
    ['감자', 'V', 30, '감자|potato', 'mashed potato'],
    ['고구마', 'V', 21, '고구마|sweet potato', ''],
    ['당근', 'V', 14, '당근|carrot', ''],
    ['무', 'V', 14, '무우|radish', ''],
    ['배추', 'V', 14, '배추|알배기', ''],
    ['양배추', 'V', 14, '양배추|cabbage', 'head cabbage'],
    ['애호박', 'V', 7, '애호박|호박|zucchini', 'zucchini'],
    ['단호박', 'V', 30, '단호박|squash|pumpkin', 'acorn squash|butternut squash|spaghetti squash'],
    ['오이', 'V', 7, '오이|cucumber', 'cucumber'],
    ['가지', 'V', 5, '가지|eggplant', ''],
    ['토마토', 'V', 7, '토마토|tomato', ''],
    ['방울토마토', 'V', 7, '방울토마토|cherry tomato', ''],
    ['파프리카', 'V', 10, '파프리카|피망|paprika|pepper', 'bell pepper'],
    ['고추', 'V', 10, '고추|청양고추|풋고추', ''],
    ['마늘', 'V', 30, '마늘|다진마늘|garlic', ''],
    ['생강', 'V', 21, '생강|ginger', ''],
    ['버섯', 'V', 5, '버섯|느타리|새송이|표고|양송이|mushroom', 'mushroom|agaric|bolete|hen-of-the-woods'],
    ['팽이버섯', 'V', 5, '팽이', ''],
    ['브로콜리', 'V', 5, '브로콜리|broccoli', 'broccoli'],
    ['콜리플라워', 'V', 7, '콜리플라워|cauliflower', 'cauliflower'],
    ['아티초크', 'V', 7, '아티초크', 'artichoke|cardoon'],
    ['옥수수', 'V', 3, '옥수수|corn', 'corn|ear'],
    ['샐러드', 'V', 3, '샐러드|salad|샐러드채소', ''],
    ['사과', 'F', 30, '사과|apple|부사|홍로', 'granny smith'],
    ['배', 'F', 21, '신고배', ''],
    ['바나나', 'F', 5, '바나나|banana', 'banana'],
    ['귤', 'F', 14, '귤|감귤|만다린|한라봉|천혜향', ''],
    ['오렌지', 'F', 14, '오렌지|orange', 'orange'],
    ['레몬', 'F', 21, '레몬|lemon', 'lemon'],
    ['딸기', 'F', 3, '딸기|strawberry|설향', 'strawberry'],
    ['포도', 'F', 5, '포도|샤인머스캣|grape', ''],
    ['수박', 'F', 5, '수박|watermelon', ''],
    ['참외', 'F', 7, '참외', ''],
    ['키위', 'F', 10, '키위|kiwi|참다래', ''],
    ['파인애플', 'F', 5, '파인애플|pineapple', 'pineapple'],
    ['블루베리', 'F', 7, '블루베리|blueberry', ''],
    ['복숭아', 'F', 4, '복숭아|peach', ''],
    ['아보카도', 'F', 4, '아보카도|avocado', 'guacamole'],
    ['망고', 'F', 5, '망고|mango', ''],
    ['감', 'F', 10, '단감|홍시|곶감', ''],
    ['석류', 'F', 30, '석류|pomegranate', 'pomegranate'],
    ['무화과', 'F', 3, '무화과|fig', 'fig'],
    ['체리', 'F', 5, '체리|cherry', ''],
    ['돼지고기', 'M', 3, '돼지고기|돈육|삼겹살|목살|앞다리|뒷다리|항정살|pork|한돈', ''],
    ['소고기', 'M', 3, '소고기|쇠고기|한우|우육|등심|안심|불고기|국거리|beef', ''],
    ['닭고기', 'M', 2, '닭고기|생닭|닭다리|닭날개|닭봉|닭가슴살|계육|chicken', ''],
    ['다진고기', 'M', 2, '다짐육|다진고기|다진돼지|다진소', 'meat loaf'],
    ['오리고기', 'M', 3, '오리|훈제오리', ''],
    ['햄', 'P', 14, '햄|ham|로스팜|리챔', ''],
    ['소시지', 'P', 14, '소시지|소세지|비엔나|프랑크|sausage', 'hotdog'],
    ['베이컨', 'P', 7, '베이컨|bacon', ''],
    ['스팸', 'P', 365, '스팸|spam|런천미트', ''],
    ['참치캔', 'P', 365, '참치|tuna|동원참치', ''],
    ['어묵', 'P', 7, '어묵|오뎅|fish cake', ''],
    ['맛살', 'P', 14, '맛살|크래미|게맛살', ''],
    ['고등어', 'S', 2, '고등어|mackerel', ''],
    ['연어', 'S', 2, '연어|salmon', ''],
    ['오징어', 'S', 2, '오징어|squid', ''],
    ['새우', 'S', 2, '새우|shrimp|칵테일새우', ''],
    ['조개', 'S', 1, '조개|바지락|홍합|clam', ''],
    ['굴', 'S', 2, '생굴|굴|oyster', ''],
    ['생선', 'S', 2, '생선|갈치|삼치|가자미|동태|명태|조기|fish', ''],
    ['김치', 'K', 30, '김치|kimchi|깍두기|총각김치|열무김치|포기김치', ''],
    ['단무지', 'K', 30, '단무지', ''],
    ['반찬', 'K', 4, '반찬|장아찌|나물|무침|볶음', ''],
    ['떡', 'R', 3, '떡|가래떡|떡국떡|떡볶이떡|rice cake', ''],
    ['식빵', 'R', 4, '식빵', ''],
    ['빵', 'R', 3, '빵|bread|bakery|모닝빵|바게트|크루아상', 'french loaf|bagel|pretzel'],
    ['케이크', 'R', 3, '케이크|cake', 'trifle'],
    ['생면', 'R', 7, '생면|칼국수|우동|생라면|파스타|spaghetti|pasta', 'carbonara'],
    ['만두', 'Z', 180, '만두|교자|dumpling', ''],
    ['아이스크림', 'Z', 180, '아이스크림|ice cream|빙과', 'ice cream|ice lolly'],
    ['냉동식품', 'Z', 180, '냉동|frozen', ''],
    ['피자', 'P', 3, '피자|pizza', 'pizza'],
    ['햄버거', 'P', 1, '햄버거|버거|burger', 'cheeseburger'],
    ['주스', 'B', 7, '주스|쥬스|juice|착즙', 'pop bottle'],
    ['막걸리', 'B', 10, '막걸리|탁주', ''],
    ['맥주', 'B', 180, '맥주|beer|라거', 'beer bottle|beer glass'],
    ['와인', 'B', 7, '와인|wine', 'red wine|wine bottle'],
    ['커피', 'B', 7, '커피|coffee|라떼|아메리카노', 'espresso'],
    ['된장', 'J', 180, '된장|쌈장', ''],
    ['고추장', 'J', 180, '고추장', ''],
    ['케첩', 'J', 60, '케첩|케찹|ketchup', ''],
    ['마요네즈', 'J', 60, '마요네즈|마요|mayonnaise', ''],
    ['잼', 'J', 60, '잼|jam', ''],
    ['소스', 'J', 30, '소스|sauce|드레싱', 'chocolate sauce'],
    ['밥', 'X', 2, '즉석밥|햇반', ''],
    ['국', 'X', 3, '국|찌개|탕', 'consomme|hot pot'],
  ];

  const ITEMS = RAW.map(([n, c, d, k, im]) => ({
    name: n, cat: C[c], days: d,
    keys: [n, ...k.split('|')].filter(Boolean).map((s) => s.toLowerCase().replace(/\s+/g, '')),
    im: im ? im.split('|') : [],
  }));
  const BY_NAME = new Map(ITEMS.map((x) => [x.name, x]));

  // 1~2글자 키워드는 오인식이 많아서 글자 인식에서는 단독 단어일 때만 인정
  const SHORT_OK = new Set(['우유', '두부', '계란', '달걀', '치즈', '버터', '양파', '감자', '당근', '오이', '사과', '딸기', '포도', '수박', '참외', '키위', '레몬', '귤', '김치', '어묵', '맛살', '두유', '연어', '새우', '조개', '버섯', '햄', '떡', '빵', '잼', '피자', '주스', '맥주', '와인', '커피', '만두', '된장', '마늘', '생강', '상추', '깻잎', '대파', '쪽파', '가지', '고추', '배추', '단무지', '소스', '요거트', '스팸', '참치', '베이컨', '소시지']);

  // 이름으로 사전 찾기 ("서울우유" → 우유, "순두부찌개용 두부" → 순두부)
  function find(name) {
    if (!name) return null;
    const t = String(name).toLowerCase().replace(/\s+/g, '');
    if (BY_NAME.has(name)) return BY_NAME.get(name);
    let best = null, len = 0;
    for (const it of ITEMS) for (const k of it.keys) {
      if (k.length >= 1 && t.includes(k) && k.length > len && (k.length >= 2 || t === k)) { best = it; len = k.length; }
    }
    return best;
  }

  // 사진 속 글자(OCR)에서 식재료 찾기: 가장 길게 일치하는 키워드 우선
  function fromText(text) {
    if (!text) return null;
    const raw = String(text).toLowerCase();
    const joined = raw.replace(/\s+/g, '');
    const words = new Set(raw.split(/[^0-9a-z가-힣]+/).filter(Boolean));
    let best = null, score = 0;
    for (const it of ITEMS) for (const k of it.keys) {
      // 한 글자 키워드(국, 무, 배, 감 등)는 글자 인식이 "국 산 콩"처럼 띄어 읽을 때 오인식되므로 제외
      if (k.length < 2) continue;
      if (!joined.includes(k)) continue;
      // 2글자 이하 한글 키워드는 단독 단어거나 자주 쓰는 이름일 때만 (예: "파" 오인식 방지)
      if (k.length <= 2 && !words.has(k) && !SHORT_OK.has(k)) continue;
      const sc = k.length + (words.has(k) ? 1 : 0);
      if (sc > score) { best = it; score = sc; }
    }
    return best ? { item: best, score } : null;
  }

  // ImageNet 분류 결과 → 식재료
  function fromImageNet(className) {
    const c = String(className).toLowerCase();
    for (const it of ITEMS) for (const im of it.im) if (c.split(',').some((p) => p.trim() === im)) return it;
    return null;
  }

  g.FoodDict = { ITEMS, CATS: Object.values(C), find, fromText, fromImageNet };
})(self);
