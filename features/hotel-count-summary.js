// [2026-12-18] 거래처 탭 제목 옆 거래처 수(총·운영중·운영중지). loadAdminHotelList 끝에 갱신.
// 롤백: index.html 의 이 파일 <script> 줄과 #hotelCountSummary 를 제거.
(function () {
  async function updateHotelCount() {
    var el = document.getElementById('hotelCountSummary');
    if (!el) return;
    try {
      var fid = (typeof currentFactoryId !== 'undefined' && currentFactoryId) ? currentFactoryId : localStorage.getItem('currentFactoryId');
      if (!fid) { el.textContent = ''; return; }
      var r = await window.mySupabase.from('hotels').select('status').eq('factory_id', fid);
      if (r.error) throw r.error;
      var rows = r.data || [];
      var inactive = rows.filter(function (h) { return h.status === 'inactive'; }).length;
      var total = rows.length;
      el.innerHTML = '총 거래처 : <b>' + total + '</b>&nbsp;&nbsp;운영중 : <b style="color:var(--success,#16a34a);">' + (total - inactive)
        + '</b>&nbsp;&nbsp;운영중지 : <b style="color:var(--danger,#dc2626);">' + inactive + '</b>';
    } catch (e) {
      console.warn('[hotel-count-summary] 집계 실패', e);
      el.textContent = '';
    }
  }
  window.updateHotelCountSummary = updateHotelCount;

  function install() {
    var orig = window.loadAdminHotelList;
    if (typeof orig !== 'function' || orig._countPatched) return;
    window.loadAdminHotelList = async function () {
      var out = await orig.apply(this, arguments);
      updateHotelCount();
      return out;
    };
    window.loadAdminHotelList._countPatched = true;
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', install);
  else install();
})();
