// [2026-12-05] 대표 > 매출지표 > 거래명세서 목록: "운영중지 거래처 포함" 체크박스
// 기본(해제) = 운영중지(hotels.status='inactive') 거래처 명세서 숨김 · 체크 = 포함.
// 거래처 필터에서 특정 거래처를 콕 집어 고르면 체크와 무관하게 표시(명시 선택 우선).
// 원본 loadAdminRecentInvoices 를 감싸, 조회 후 목록 데이터를 걸러 다시 렌더한다.
// ★ _adminInvoiceAllData 는 app_v38.js 의 최상위 let 이라 window 속성이 아니다 → 이름으로 직접 읽고 쓴다
//   (features/invoice-view-ux.js 와 같은 방식).
// 롤백: index.html 의 이 파일 <script> 줄과 adminStatsIncludeInactive 체크박스를 제거.
(function () {
  const _orig = window.loadAdminRecentInvoices;
  if (typeof _orig !== 'function') return;

  window.loadAdminRecentInvoices = async function (returnList) {
    const res = await _orig.apply(this, arguments);

    try {
      const includeInactive = !!(document.getElementById('adminStatsIncludeInactive') || {}).checked;
      const hotelFilter = (document.getElementById('adminStatsHotelFilter') || {}).value || 'all';
      // 특정 거래처를 명시적으로 선택한 경우(=all 아님)는 그대로 둔다(명시 선택 우선).
      if (includeInactive || (hotelFilter && hotelFilter !== 'all')) return res;

      if (typeof _adminInvoiceAllData === 'undefined') return res;
      const all = _adminInvoiceAllData;
      if (!Array.isArray(all) || !all.length) return res;

      // status 가 데이터에 없으면(원본 select 미포함) 거를 수 없으므로, 없을 때만 보강 조회 1회.
      const hasStatus = all.some(inv => inv.hotels && 'status' in inv.hotels);
      let inactiveSet = null;
      if (!hasStatus && typeof currentFactoryId !== 'undefined' && currentFactoryId) {
        const { data: hs } = await window.mySupabase
          .from('hotels').select('id, status').eq('factory_id', currentFactoryId).eq('status', 'inactive');
        inactiveSet = new Set((hs || []).map(h => h.id));
      }

      const filtered = all.filter(inv => {
        const st = inv.hotels && inv.hotels.status;
        if (st) return st !== 'inactive';
        if (inactiveSet) return !inactiveSet.has(inv.hotel_id);
        return true;
      });
      if (filtered.length === all.length) return res; // 가릴 것 없음 → 다시 그리지 않음

      _adminInvoiceAllData = filtered;
      window._lastInvoiceData = filtered;
      if (typeof _adminInvoicePage !== 'undefined') _adminInvoicePage = 1;

      if (!filtered.length) {
        // 원본의 0건 표시와 같게
        const tbody = document.getElementById('adminRecentInvoiceList');
        if (tbody) tbody.innerHTML = '<tr><td colspan="6" style="text-align:center;">작성된 명세서가 없습니다.</td></tr>';
        const pg = document.getElementById('adminPagination');
        if (pg) pg.innerHTML = '';
      } else if (typeof window.renderAdminInvoicePage === 'function') {
        window.renderAdminInvoicePage();
      }
      return returnList ? filtered : res;
    } catch (e) {
      console.warn('[admin-invoice-inactive-filter] 필터 실패', e);
      return res;
    }
  };
})();
