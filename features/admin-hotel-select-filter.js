// [2026-12-05] 대표 > 매출지표: 거래처 select(adminStatsHotelFilter, adminTrendHotelFilter)에서 운영중지 거래처 숨김
// '거래명세서 목록' 타이틀 오른쪽 '종료 거래처 표시' 체크: 해제(기본) → 운영중(active)만 · 체크 → 운영중지(inactive) 포함('(종료)' 표시).
// 결과를 거르지 않고 드롭다운 후보만 바꾼다(앞서 넣은 admin-invoice-inactive-filter.js 의 결과 거르기를 대체).
// 롤백: index.html 의 이 파일 <script> 줄과 adminStatsShowInactive 체크박스를 제거.
(function () {
  window.populateAdminHotelFilter = async function () {
    try {
      if (typeof currentFactoryId === 'undefined' || !currentFactoryId) return;
      const showInactive = !!(document.getElementById('adminStatsShowInactive') || {}).checked;

      let q = window.mySupabase.from('hotels').select('id, name, status').eq('factory_id', currentFactoryId);
      if (!showInactive) q = q.neq('status', 'inactive');
      const { data: hotels } = await q.order('name');
      const list = (hotels || []).slice().sort((a, b) => a.name.localeCompare(b.name, 'ko-KR'));

      ['adminStatsHotelFilter', 'adminTrendHotelFilter'].forEach(id => {
        const sel = document.getElementById(id);
        if (!sel) return;
        const prev = sel.value;
        sel.innerHTML = '<option value="all">전체 거래처</option>'
          + list.map(h => `<option value="${h.id}">${h.name}${h.status === 'inactive' ? ' (종료)' : ''}</option>`).join('');
        // 이전 선택 보존: 목록에 있으면 유지, 없으면(숨겨짐) 전체로
        sel.value = (prev && list.some(h => h.id === prev)) ? prev : 'all';
        // 숨겨진 거래처가 선택돼 있다가 '전체'로 바뀌었으면, 그 select 의 결과(목록·차트)도 다시 불러 맞춘다
        if (prev && prev !== 'all' && sel.value !== prev) {
          if (id === 'adminStatsHotelFilter' && typeof window.loadAdminRecentInvoices === 'function') window.loadAdminRecentInvoices();
          if (id === 'adminTrendHotelFilter' && typeof window.updateTrendChartOnly === 'function') window.updateTrendChartOnly();
        }
      });
    } catch (e) {
      console.warn('[admin-hotel-select-filter] 채우기 실패', e);
    }
  };

  // loadAdminDashboard 가 끝나면(기본 select 채운 뒤) 우리 기준으로 다시 채운다.
  const _origLAD = window.loadAdminDashboard;
  if (typeof _origLAD === 'function') {
    window.loadAdminDashboard = async function () {
      const r = await _origLAD.apply(this, arguments);
      await window.populateAdminHotelFilter();
      return r;
    };
  }
})();
