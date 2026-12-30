// features/factory-id-fix.js  [2026-12-30]
// 슈퍼어드민이 '공장 바로가기'로 다른 공장에 들어가도 매출비교·배송 그룹에 쎄고 데이터가 보이던 문제.
// 원인: analysis/analysis.js 의 _getFactoryId() 가 localStorage('currentFactoryId')만 읽는데,
//       바로가기(initApp)는 메모리의 currentFactoryId 만 바꾸고 localStorage 는 그대로 둔다
//       → 예전에 같은 브라우저로 로그인한 공장 ID(쎄고)가 남아 그 값을 읽음.
// 수정 1: _getFactoryId 를 '화면의 currentFactoryId 먼저, 없으면 기존대로 localStorage'로 교체.
//         analysis.js 는 이 함수를 이름으로 부르므로(전역 함수) 여기서 바꾸면 전부 반영된다.
// 수정 2: 슈퍼어드민 화면이 열릴 때 localStorage 에 남은 currentFactoryId 를 지운다(재발 방지).
//         열려 있는 공장 탭은 메모리의 currentFactoryId 를 먼저 쓰므로 영향 없음.
// 위험 코드(이번엔 그대로): features/staff-dispatch.js:6, :42 도 localStorage 만 읽음(현장직원 화면 전용).
// 롤백: index.html 의 factory-id-fix.js <script> 줄 주석 처리.
(function () {
  function memFactoryId() {
    // app_v38.js 의 currentFactoryId 는 최상위 let → window 속성이 아니라 맨이름으로 읽는다
    try { if (typeof currentFactoryId !== 'undefined' && currentFactoryId) return currentFactoryId; }
    catch (e) { /* TDZ 방어 */ }
    return null;
  }

  // ── 수정 1 ──
  window._getFactoryId = function () {
    var fid = memFactoryId();
    if (fid) return fid;
    try {
      return localStorage.getItem('currentFactoryId') || localStorage.getItem('adminAccessFactoryId');
    } catch (e) { return null; }
  };

  // ── 수정 2 ──
  if (typeof window.showView === 'function' && !window._fidShowViewWrapped) {
    var _origShowView = window.showView;
    window.showView = function (id) {
      if (id === 'superAdminView') {
        try { localStorage.removeItem('currentFactoryId'); } catch (e) {}
      }
      return _origShowView.apply(this, arguments);
    };
    window._fidShowViewWrapped = true;
  }
})();
