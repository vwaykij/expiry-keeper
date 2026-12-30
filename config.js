// =====================================================
//  유통기한 지킴이 설정 파일 (여기만 바꾸면 됩니다)
// =====================================================
self.APP_CONFIG = {
  // 알림: 유통기한 며칠 전, 몇 시에 알릴지
  ALERT_DAYS: 5,
  ALERT_HOUR: 9,

  // 유튜브 Data API v3 키 (선택)
  // 비워두면 "유튜브 조회수순 검색 결과"로 바로 연결되고,
  // 넣으면 조회수 높은 영상 목록이 앱 안에 바로 표시됩니다.
  // 발급: https://console.cloud.google.com > YouTube Data API v3 > 사용자 인증 정보
  YOUTUBE_API_KEY: '',

  // 웹 배너 광고 (Google AdSense) - 승인 후 입력
  ADSENSE_CLIENT: '', // 예: 'ca-pub-1234567890123456'
  ADSENSE_SLOT: '',   // 예: '1234567890'

  // 앱 광고 (Google AdMob, iljoong99@gmail.com 계정) - 실제 광고 단위 ID
  // 앱 ID(ca-app-pub-8434320859565507~2007307387)는 scripts/patch-android.mjs에 있음
  // 테스트 광고로 되돌리려면 ADMOB_TESTING: true
  ADMOB_BANNER_ID: 'ca-app-pub-8434320859565507/3982111915',      // 하단 배너
  ADMOB_INTERSTITIAL_ID: 'ca-app-pub-8434320859565507/3790540229', // 전면 광고 (사진 여러 장 등록 완료 때)
  INTERSTITIAL_PER_DAY: 1, // 하루 최대 횟수 (0이면 전면 광고 안 띄움)
  ADMOB_TESTING: false,
};
