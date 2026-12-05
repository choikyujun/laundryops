// [2026-12-05] 새로고침 시 로그인 상태 유지
// Supabase auth 세션(localStorage)이 살아 있으면 app_metadata(JWT, 클라이언트가 못 고침)의
// role·id 로 원래 역할 화면을 복원한다. 역할/ID 는 localStorage 가 아니라 app_metadata 에서만 읽는다.
// 롤백: index.html 의 <script src="features/session-restore.js"> 한 줄을 주석 처리.
(function () {
  // platformData 는 app_v38.js 의 최상위 let 이라 window 속성이 아니다 → typeof 로 확인
  function ensureFactory(fid) {
    if (typeof platformData === 'undefined' || !platformData || !platformData.factories) return null;
    if (!platformData.factories[fid]) platformData.factories[fid] = { hotels: {}, staffAccounts: {}, history: [] };
    return platformData.factories[fid];
  }

  async function restoreSession() {
    if (!window.mySupabase || !window.mySupabase.auth) return;

    // 슈퍼어드민 '공장 바로가기'(adminAccessFactoryId)는 initApp이 처리 → 여기선 건너뜀
    if (localStorage.getItem('adminAccessFactoryId')) return;

    // 이미 로그인 외 화면으로 전환됐으면(=다른 경로가 처리) 건너뜀
    const loginEl = document.getElementById('loginView');
    if (!loginEl || !loginEl.classList.contains('active')) return;

    try {
      const { data: { session } } = await window.mySupabase.auth.getSession();
      if (!session || !session.user) return; // 세션 없음 → 로그인 화면 유지
      const meta = session.user.app_metadata || {};
      const role = meta.role; // 'superadmin' | 'factory' | 'staff' | 'hotel'

      if (role === 'superadmin') {
        showView('superAdminView', '플랫폼 총괄 관리자'); // showView가 loadSuperAdminDashboard 호출
        if (typeof window.loadGlobalNotice === 'function') window.loadGlobalNotice();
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

        // [로그인과 동일] 요금제 만료일 체크 → 구독상태 자동 갱신 + 만료·임박 결제창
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
        showView('staffView', (data.factories ? data.factories.name : '세탁공장') + ' - 현장직원 (' + data.name + ')'); // showView가 loadStaffDashboard 호출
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
        if (typeof window.loadHotelDashboard === 'function') window.loadHotelDashboard(); // hotelView는 showView가 자동 로드 안 함
        return;
      }
    } catch (e) {
      console.warn('[session-restore] 복원 실패', e);
    }
  }

  // initApp(동일 DOMContentLoaded에 먼저 등록됨)의 동기 구간 뒤에 돌도록 0ms 뒤 실행.
  window.addEventListener('DOMContentLoaded', function () {
    setTimeout(restoreSession, 0);
  });
})();
