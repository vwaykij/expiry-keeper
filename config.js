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

  // 앱 배너 광고 (Google AdMob) - 아래는 구글 공식 테스트 ID
  // 출시 전 AdMob 콘솔에서 발급받은 실제 배너 ID로 교체하고 ADMOB_TESTING을 false로
  ADMOB_BANNER_ID: 'ca-app-pub-3940256099942544/6300978111',
  ADMOB_TESTING: true,
};
