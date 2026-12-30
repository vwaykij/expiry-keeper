# 유통기한 지킴이

사진 한 장으로 식재료를 등록하고, **유통기한 5일 전에 알림**을 받고,
5일 안에 써야 할 재료로 만들 수 있는 **유튜브 조회수 높은 레시피**를 추천받는 앱입니다.
수익 모델은 **광고**입니다. 앱: AdMob 하단 배너 + 사진 여러 장 등록을 마쳤을 때 하루 최대 1번 전면 광고 (웹: AdSense 자리만 있음).

하나의 코드(`www/` 폴더)로 **웹(PWA)** 과 **안드로이드 앱(삼성 갤럭시 스토어 / 구글 플레이)** 을 모두 만듭니다.

---

## 1. 화면과 터치 횟수 (모든 기능 3번 이내)

| 하고 싶은 일 | 누르는 순서 | 횟수 |
|---|---|---|
| 식재료 등록 | ① 카메라 버튼 → ② 셔터 → (이름 입력) → ③ 기간 버튼(1일/3일/5일/1주/2주/1달/3달) 누르면 바로 저장 | 3번 |
| 추천 레시피 보기 | ① 추천 레시피 탭(또는 주황색 "레시피 보기" 띠) → ② 영상 선택 | 2번 |
| 다 먹은 재료 삭제 | ① 재료 누르기 → ② 다 먹었어요 | 2번 |
| 특정 재료 레시피 | ① 재료 누르기 → ② 이 재료로 레시피 보기 | 2번 |
| 알림 켜기 | 처음 등록할 때 자동으로 물어봄 | 0번 |

- 목록은 유통기한이 빠른 순으로 정렬되고, 남은 날짜 배지 색으로 상태를 보여줍니다.
  초록(여유), 주황(5일 이내), 빨강(지남)
- 사진은 기기 안(IndexedDB)에만 저장됩니다. 서버나 회원가입이 필요 없습니다.

## 2. 폴더 구성

```
유통기한/
├─ www/                  ← 웹앱 본체 (이 폴더만 올리면 웹사이트가 됨)
│  ├─ index.html         화면
│  ├─ styles.css         디자인
│  ├─ app.js             기능 (촬영, 저장, 알림, 레시피, 광고)
│  ├─ notify-core.js     저장소 + 알림 판단 (앱/서비스워커 공용)
│  ├─ sw.js              서비스워커 (오프라인, 백그라운드 알림)
│  ├─ config.js          ★ 설정 (알림 일수, 유튜브 키, 광고 ID)
│  ├─ manifest.webmanifest
│  └─ icons/
├─ assets/               안드로이드 앱 아이콘 원본 (1024px)
├─ scripts/patch-android.mjs   안드로이드 권한/AdMob 자동 설정
├─ capacitor.config.json 안드로이드 앱 설정 (패키지명 com.vway.expirykeeper)
└─ package.json
```

## 3. 설정 (`www/config.js`)

| 항목 | 설명 |
|---|---|
| `ALERT_DAYS` / `ALERT_HOUR` | 며칠 전, 몇 시에 알릴지 (기본 5일 전 오전 9시) |
| `YOUTUBE_API_KEY` | 비워두면 "유튜브 조회수순 검색 결과"로 바로 연결. 넣으면 조회수 높은 영상 목록이 앱 안에 썸네일+조회수로 표시 |
| `ADSENSE_CLIENT` / `ADSENSE_SLOT` | 웹 배너 광고 (AdSense 승인 후 입력) |
| `ADMOB_BANNER_ID` / `ADMOB_INTERSTITIAL_ID` / `INTERSTITIAL_PER_DAY` / `ADMOB_TESTING` | 실제 AdMob 광고 ID 적용됨 (iljoong99@gmail.com 계정). 전면 광고는 하루 1번, 첫 등록 때는 안 나옴. 실기 테스트 워크플로는 자동으로 구글 테스트 광고로 바꿔서 돌림 |

### 유튜브 API 키 발급 (선택)
1. https://console.cloud.google.com 에서 프로젝트 생성
2. "YouTube Data API v3" 사용 설정 → 사용자 인증 정보 → API 키 만들기
3. 키 제한: 웹은 "HTTP 리퍼러(내 도메인)", 앱은 "Android 앱(패키지명 com.vway.expirykeeper)"으로 제한
4. 무료 할당량은 하루 10,000 단위(검색 1회 = 100 단위). 앱이 같은 검색을 하루 동안 기기에 캐시해서 할당량을 아낍니다.
   사용자가 많아지면 할당량 증설 신청 또는 서버 캐시를 붙이세요.

## 4. 웹으로 배포 (가장 빠른 방법, 5분)

`www/` 폴더를 HTTPS 정적 호스팅에 올리면 끝입니다.
- **Netlify**: https://app.netlify.com/drop 에 `www` 폴더를 끌어다 놓기
- **GitHub Pages / Cloudflare Pages / Firebase Hosting** 도 가능

삼성 폰에서 설치: **삼성 인터넷** 또는 **크롬**으로 주소 접속 → 메뉴 → "홈 화면에 추가 / 앱 설치".
홈 화면 아이콘으로 앱처럼 전체화면 실행됩니다.

> 웹 알림 한계: 웹은 앱을 열 때 + (크롬에 설치된 경우) 백그라운드 주기 확인으로 알림을 보냅니다.
> 앱을 오래 안 열면 알림이 늦을 수 있어서, **확실한 5일 전 알림은 아래 안드로이드 앱 버전**을 권장합니다.

## 5. 안드로이드 앱 만들기 (갤럭시 스토어 / 플레이 스토어 등록용)

### 현재 운영 방식 (설치 없이 GitHub에서 자동 빌드) ★
- 웹 주소: https://vwaykij.github.io/expiry-keeper/
- 저장소: https://github.com/vwaykij/expiry-keeper (웹 파일이 저장소 루트에 있음)
- 빌드: 저장소 Actions 탭 > "Android APK 빌드" > Run workflow → 약 5분 후 Artifacts에서 서명된 APK/AAB 다운로드
- 서명키는 GitHub 시크릿(KEYSTORE_B64, KEYSTORE_PASSWORD)에 저장되어 매번 같은 키로 서명됨
  원본 키: `release/release-keystore.p12`, 비밀번호: Aside Vault
- 코드 수정 시: 수정한 파일을 저장소에 다시 올리고 빌드 실행 (versionCode는 빌드 번호로 자동 증가)
- 실제 AdMob 앱 ID: 저장소 Settings > Secrets and variables > Actions > Variables 에 `ADMOB_APP_ID` 추가

아래는 PC에서 직접 빌드하고 싶을 때의 방법입니다 (Node.js 24 이상 필요).

앱 버전은 기기에서 직접 알림을 예약하므로 **앱을 꺼둬도 5일 전 오전 9시 무렵 알림**이 옵니다.
(Android 14 이상은 '정확한 알람' 권한이 기본 꺼져 있어 절전 상태에 따라 몇 분 늦게 올 수 있습니다.)

### 준비물 (PC에 1회 설치)
- Node.js 24 이상: https://nodejs.org
- Android Studio (최신): https://developer.android.com/studio (JDK 포함)

### 빌드
이 폴더에서 PowerShell(또는 터미널)을 열고:

```bash
npm install
npm run android:init      # android 프로젝트 생성 + 권한/AdMob 설정 + 아이콘 생성
npm run android:open      # Android Studio 열기
```

- Android Studio에서 폰을 USB로 연결하고 ▶ Run → 바로 설치/테스트
- 테스트용 APK: `npm run android:apk` → `android/app/build/outputs/apk/debug/app-debug.apk`
- 코드(`www/`)를 수정한 뒤에는 `npm run android:sync`

AdMob 실제 앱 ID를 쓸 때(최초 1회, android:init 전에):
```powershell
$env:ADMOB_APP_ID="ca-app-pub-xxxxxxxx~yyyyyyyy"; npm run android:init
```

### 스토어 출시용 파일 (서명된 AAB/APK)
Android Studio → **Build > Generate Signed App Bundle / APK**
- 키스토어(.jks)를 새로 만들고 **안전하게 보관** (분실하면 업데이트 불가)
- 구글 플레이: **AAB** 업로드
- 갤럭시 스토어: **APK** 또는 AAB 업로드

### 삼성 갤럭시 스토어 등록
1. https://seller.samsungapps.com 에서 판매자(개인/사업자) 가입
2. 새 앱 등록 → 앱 정보(이름: 유통기한 지킴이, 카테고리: 생활/음식) 입력
3. 바이너리(APK/AAB) 업로드, 스크린샷 4장 이상, 아이콘(512px: `www/icons/icon-512.png`)
4. 개인정보처리방침 URL 입력 (광고 SDK 사용 시 필수. 사진은 기기에만 저장된다는 내용 포함)
5. 심사 제출 (보통 수일 소요)

### 광고(AdMob) 연결
1. https://admob.google.com 가입 → 앱 추가(Android) → **앱 ID** 와 **배너 광고 단위 ID** 발급
2. 앱 ID → 위 `ADMOB_APP_ID`, 배너 ID → `www/config.js`의 `ADMOB_BANNER_ID`
3. `ADMOB_TESTING: false` 로 바꾸고 `npm run android:sync` 후 다시 빌드
4. 스토어 등록 정보에 "광고 포함" 체크, 웹사이트에 `app-ads.txt` 게시 권장

## 6. 로컬에서 바로 보기

```bash
npm run web     # http://localhost:8080
```
카메라/알림은 HTTPS 또는 localhost에서만 동작합니다.

## 7. 다음 단계 아이디어
- 사진에서 유통기한 날짜 자동 인식(OCR)
- 가족 공유(서버 + 로그인), 서버 웹푸시로 웹 알림 강화
- 레시피 결과 서버 캐시로 유튜브 API 할당량 절감
