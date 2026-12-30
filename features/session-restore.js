// [2026-12-05] 새로고침 시 로그인 상태 + 보던 탭 유지 (+ 로그인 화면 깜빡임 제거)
// Supabase auth 세션(localStorage)이 살아 있으면 app_metadata(JWT, 클라이언트가 못 고침)의
// role·id 로 원래 역할 화면을 복원하고, 마지막으로 보던 탭을 다시 연다.
// 깜빡임: index.html <head> 의 'sr-hide-login' 스타일이 로그인 화면을 미리 숨기고, 복원이 끝나면 여기서 해제.
// 롤백: index.html 의 session-restore.js <script> 줄과 head 의 sr-hide-login 스크립트를 제거.
(function () {
  function removeHideStyle() {
    var e = document.getElementById('sr-hide-login');
    if (e && e.parentNode) e.parentNode.removeChild(e);
  }

  // platformData 는 app_v38.js 의 최상위 let 이라 window 속성이 아니다 → typeof 로 확인
  function ensureFactory(fid) {
    if (typeof platformData === 'undefined' || !platformData || !platformData.factories) return null;
    if (!platformData.factories[fid]) platformData.factories[fid] = { hotels: {}, staffAccounts: {}, history: [] };
    return platformData.factories[fid];
  }

  // ── [2026-12-30] 슈퍼어드민 '공장 바로가기' 탭: 새로고침해도 그 공장 화면 유지 ──
  // 저장소: sessionStorage 'saAccessFactoryId' (탭마다 따로, 탭 닫으면 사라짐).
  // 저장 시점: 바로가기(initApp)가 currentFactoryId 를 정하고 대표 화면을 연 순간에만 → 슈퍼어드민 탭엔 절대 저장 안 됨.
  // 이 스크립트는 DOMContentLoaded(initApp) 전에 실행되므로, 들어온 바로가기 값을 지금 잡아 둔다(initApp 이 곧 지움).
  // Chrome 은 window.open 탭에 opener 의 sessionStorage 를 복사하지만, 새 바로가기 값이 있으면 그 값으로 덮어쓴다.
  var SA_KEY = 'saAccessFactoryId';
  var _incomingAccessId = null;
  try { _incomingAccessId = localStorage.getItem('adminAccessFactoryId'); } catch (e) {}

  function getSaFactory() { try { return sessionStorage.getItem(SA_KEY); } catch (e) { return null; } }
  // 탭 기록(lastTab:adminView)도 함께 지움 — opener 에서 복사돼 온 다른 공장의 탭 기록이 섞이지 않게
  function clearSaFactory() { try { sessionStorage.removeItem(SA_KEY); sessionStorage.removeItem('lastTab:adminView'); } catch (e) {} }

  if (typeof window.showView === 'function' && !window._srSaShowViewWrapped) {
    var _origShowViewSa = window.showView;
    window.showView = function (id) {
      try {
        if (id === 'superAdminView' || id === 'staffView' || id === 'hotelView') {
          clearSaFactory(); // 슈퍼어드민·직원·거래처 화면이 된 탭은 공장 바로가기 탭이 아님
        } else if (id === 'adminView' && _incomingAccessId &&
                   typeof currentFactoryId !== 'undefined' && currentFactoryId === _incomingAccessId) {
          clearSaFactory();
          sessionStorage.setItem(SA_KEY, currentFactoryId); // 새 바로가기 값 우선(덮어쓰기)
          _incomingAccessId = null;
        }
      } catch (e) {}
      return _origShowViewSa.apply(this, arguments);
    };
    window._srSaShowViewWrapped = true;
  }

  if (typeof window.logout === 'function' && !window._srSaLogoutWrapped) {
    var _origLogoutSa = window.logout;
    window.logout = function () {
      clearSaFactory();
      return _origLogoutSa.apply(this, arguments);
    };
    window._srSaLogoutWrapped = true;
  }

  // 마지막 탭 기록: 공장 바로가기 탭은 sessionStorage(탭별)에, 나머지는 기존대로 localStorage.
  // → 쎄고·앤앤씨 탭을 동시에 열어도 서로의 탭 기록이 섞이지 않고, 실제 대표 로그인의 기록도 건드리지 않음.
  function tabStore() { return getSaFactory() ? sessionStorage : localStorage; }

  // ── 탭 유지: switchTab 래핑으로 마지막 탭을 뷰별로 저장 ──
  if (typeof window.switchTab === 'function' && !window._srSwitchTabWrapped) {
    const _origSwitchTab = window.switchTab;
    window.switchTab = function (el, tabId) {
      try {
        const v = el && el.closest ? el.closest('.view') : null;
        if (v && v.id && tabId) tabStore().setItem('lastTab:' + v.id, tabId);
      } catch (e) {}
      return _origSwitchTab.apply(this, arguments);
    };
    window._srSwitchTabWrapped = true;
  }

  // 복원 후 저장된 탭을 '클릭 재생'(onclick 그대로 실행 → 각 탭의 추가 로더까지 정확히 수행)
  function replayTab(viewId) {
    try {
      const tabId = tabStore().getItem('lastTab:' + viewId);
      if (!tabId) return;
      const view = document.getElementById(viewId);
      if (!view) return;
      const cur = view.querySelector('.tab-item.active');
      if (cur) {
        const oc = cur.getAttribute('onclick') || '';
        if (oc.indexOf("'" + tabId + "'") >= 0) return; // 이미 그 탭
      }
      const items = view.querySelectorAll('.tab-item');
      for (let i = 0; i < items.length; i++) {
        const oc = items[i].getAttribute('onclick') || '';
        if (oc.indexOf("'" + tabId + "'") >= 0) { items[i].click(); return; }
      }
    } catch (e) {}
  }

  async function restoreSession() {
    try {
      if (!window.mySupabase || !window.mySupabase.auth) return;

      // 슈퍼어드민 '공장 바로가기'(adminAccessFactoryId)는 initApp이 처리 → 여기선 건너뜀
      if (localStorage.getItem('adminAccessFactoryId')) return;

      // 이미 로그인 외 화면으로 전환됐으면(=다른 경로가 처리) 건너뜀
      const loginEl = document.getElementById('loginView');
      if (!loginEl || !loginEl.classList.contains('active')) return;

      const { data: { session } } = await window.mySupabase.auth.getSession();
      if (!session || !session.user) { clearSaFactory(); return; } // 세션 없음 → 로그인 화면 유지
      const meta = session.user.app_metadata || {};
      const role = meta.role; // 'superadmin' | 'factory' | 'staff' | 'hotel'

      if (role === 'superadmin') {
        // 공장 바로가기 탭 새로고침 → 처음 진입과 같은 경로(공장 조회 → currentFactoryId → 대표 화면 → 마지막 탭)
        const saFid = getSaFactory();
        if (saFid) {
          let f = null;
          try {
            const r = await window.mySupabase.from('factories').select('id, name').eq('id', saFid).maybeSingle();
            f = (!r.error && r.data) ? r.data : null;
          } catch (e) { f = null; }
          if (f) {
            currentFactoryId = f.id; // localStorage currentFactoryId 는 건드리지 않음(탭끼리 공유라서)
            ensureFactory(f.id);
            if (typeof window.loadGlobalNotice === 'function') window.loadGlobalNotice();
            showView('adminView', f.name + ' - 대표'); // showView가 loadAdminDashboard 호출
            replayTab('adminView');
            return;
          }
          clearSaFactory(); // 공장 없음·조회 실패 → 슈퍼어드민 화면으로
        }
        showView('superAdminView', '플랫폼 총괄 관리자'); // showView가 loadSuperAdminDashboard 호출
        if (typeof window.loadGlobalNotice === 'function') window.loadGlobalNotice();
        replayTab('superAdminView');
        return;
      }

      if (role === 'factory') {
        const { data } = await window.mySupabase.from('factories').select('*').eq('id', meta.factory_id).maybeSingle();
        if (!data) return;
        if (data.status === 'pending' || data.status === 'suspended') { await window.mySupabase.auth.signOut(); return; }
        currentFactoryId = data.id;
        localStorage.setItem('currentFactoryId', data.id);
        ensureFactory(data.id);
        if (typeof window.loadGlobalNotice === 'function') window.loadGlobalNotice();

        // [로그인과 동일] 요금제 만료일 체크 → 구독상태 자동 갱신 + 만료·임박 결제창 (20261205_2 에서 추가)
        if (data.plan_expiry) {
          const expiry = new Date(data.plan_expiry);
          expiry.setHours(23, 59, 59, 999);
          const today = new Date();
          let newSubStatus = data.sub_status;
          if (expiry < today) {
            newSubStatus = 'expired';
          } else if (expiry - today < 15 * 24 * 60 * 60 * 1000) {
            newSubStatus = 'expiring';
          } else {
            if (data.sub_status !== 'trial') { newSubStatus = 'active'; }
          }
          if (newSubStatus !== data.sub_status) {
            await window.mySupabase.from('factories').update({ sub_status: newSubStatus }).eq('id', data.id);
            data.sub_status = newSubStatus;
          }
          if (data.sub_status === 'expired' || data.sub_status === 'expiring') {
            if (data.sub_status !== 'trial') {
              const msg = data.sub_status === 'expired' ? "요금제 기간이 만료되었습니다. 결제 후 계속 이용해 주세요." : "요금제 만료가 임박했습니다. 미리 결제해 주세요.";
              const pmEl = document.getElementById('paymentMsg');
              if (pmEl) pmEl.innerText = msg;
              if (typeof openModal === 'function') openModal('paymentModal');
              if (typeof window.loadAdminPayment === 'function') window.loadAdminPayment();
            }
          }
        }

        showView('adminView', data.name + ' - 대표'); // showView가 loadAdminDashboard 호출
        replayTab('adminView');
        return;
      }

      if (role === 'staff') {
        const { data } = await window.mySupabase.from('staff').select('*, factories(name)').eq('id', meta.staff_id).maybeSingle();
        if (!data) return;
        currentFactoryId = data.factory_id;
        currentStaffName = data.name;
        localStorage.setItem('currentFactoryId', data.factory_id);
        localStorage.setItem('staffName', data.name);
        localStorage.setItem('currentStaffName', data.name);
        if (typeof window.loadGlobalNotice === 'function') window.loadGlobalNotice();
        showView('staffView', (data.factories ? data.factories.name : '세탁공장') + ' - 현장직원 (' + data.name + ')');
        return;
      }

      if (role === 'hotel') {
        const { data } = await window.mySupabase.from('hotels').select('*, factories(name, phone, ceo)').eq('id', meta.hotel_id).maybeSingle();
        if (!data) return;
        currentFactoryId = data.factory_id;
        currentHotelId = data.id;
        localStorage.setItem('currentFactoryId', data.factory_id);
        localStorage.setItem('currentHotelId', data.id);
        const f = ensureFactory(data.factory_id);
        if (f && !f.hotels[data.id]) f.hotels[data.id] = { name: data.name };
        if (typeof window.loadGlobalNotice === 'function') window.loadGlobalNotice();
        showView('hotelView', (data.factories ? data.factories.name : '세탁공장') + ' 파트너 대시보드');
        if (typeof window.loadHotelDashboard === 'function') window.loadHotelDashboard();
        return;
      }
    } catch (e) {
      console.warn('[session-restore] 복원 실패', e);
    } finally {
      // 복원 성공 시: 역할 화면이 active → 로그인은 비active라 CSS로 숨김. 실패 시: 로그인 화면 다시 표시.
      removeHideStyle();
    }
  }

  window.addEventListener('DOMContentLoaded', function () {
    setTimeout(restoreSession, 0);
  });
})();
