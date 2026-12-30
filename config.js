// 서버 주소만 둡니다. 열쇠나 비밀은 여기에 적지 않습니다.
// 시험할 때: http://localhost:4331/?mock 으로 열면 tools/mock.mjs 의 가짜 서버를 씁니다.
// 다른 서버로 바꾸려면 이 파일보다 먼저 window.API 를 정해 두면 됩니다.
(() => {
  const REAL = "https://kpxgsmtifxvogljhlxbh.supabase.co/functions/v1/undokai-paper";
  const local = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) && location.port === "4331";
  const mock = local && new URLSearchParams(location.search).has("mock");
  window.API = window.API || (mock ? location.origin + "/api" : REAL);
  window.API_IS_MOCK = window.API === location.origin + "/api";
})();
