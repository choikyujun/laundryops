// [2026-12-05] 대표 화면 거래명세서 목록: 수정 버튼(미발송만) + 발송완료 삭제 차단
// - 미발송(is_sent=false) 행에만 '수정'. 발송완료 행은 '삭제' 제거.
// - 수정: 현장직원 작성 폼(#invoiceFormArea)을 대표 모달로 잠시 옮겨 재사용
//   (openInvoiceModal / 출고수량 / 발송 잠금 / saveAndPrintInvoice 공유). 닫거나 저장하면 원위치.
// - 저장 시 작성자(staff_name)는 원래 작성자 유지.
// - deleteInvoice: 발송완료면 차단.
// 롤백: index.html 의 이 파일 <script> 줄과 adminInvoiceEditModal 블록 제거.
(function () {
  var ctx = null; // { invId, staffName, hotelId, date, parent, next, tempOpt }

  function invData() {
    try { if (typeof _adminInvoiceAllData !== 'undefined' && Array.isArray(_adminInvoiceAllData)) return _adminInvoiceAllData; } catch (e) {}
    return window._lastInvoiceData || [];
  }

  function decorateRows() {
    var tbody = document.getElementById('adminRecentInvoiceList');
    if (!tbody) return;
    var byId = {};
    invData().forEach(function (inv) { byId[inv.id] = inv; });
    tbody.querySelectorAll('button').forEach(function (btn) {
      var m = (btn.getAttribute('onclick') || '').match(/deleteInvoice\('([^']+)'\)/);
      if (!m) return;
      var inv = byId[m[1]];
      if (!inv) return;
      if (inv.is_sent) { btn.remove(); return; }            // 발송완료: 삭제 버튼 제거
      var prev = btn.previousElementSibling;
      if (prev && prev.dataset && prev.dataset.adminEdit) return; // 이미 추가됨
      var id = m[1];
      var edit = document.createElement('button');
      edit.className = 'btn btn-neutral';
      edit.dataset.adminEdit = '1';
      edit.style.cssText = 'padding:4px 8px; font-size:11px; margin-right:5px; background:#fef3c7; color:#92400e; border:1px solid #fcd34d;';
      edit.textContent = '수정';
      edit.onclick = function () { window.openAdminInvoiceEdit(id); };
      btn.parentNode.insertBefore(edit, btn);
    });
  }

  function restoreForm() {
    if (!ctx) return;
    var area = document.getElementById('invoiceFormArea');
    if (area && ctx.parent) {
      area.style.display = 'none';
      if (ctx.next && ctx.next.parentNode === ctx.parent) ctx.parent.insertBefore(area, ctx.next);
      else ctx.parent.appendChild(area);
    }
    var sel = document.getElementById('staffHotelSelect');
    if (sel) {
      sel.value = '';
      if (ctx.tempOpt && ctx.tempOpt.parentNode) ctx.tempOpt.parentNode.removeChild(ctx.tempOpt);
    }
    var badge = document.getElementById('editModeBadge');
    if (badge) badge.style.display = 'none';
    ctx = null;
  }

  window.openAdminInvoiceEdit = async function (invId) {
    try {
      if (ctx) restoreForm();
      var res = await window.mySupabase.from('invoices')
        .select('id, hotel_id, date, is_sent, staff_name, hotels ( name )').eq('id', invId).maybeSingle();
      var inv = res.data;
      if (res.error || !inv) { alert('명세서를 불러오지 못했습니다.'); return; }
      if (inv.is_sent) { alert('발송완료 명세서는 수정할 수 없습니다.'); return; }

      var area = document.getElementById('invoiceFormArea');
      var host = document.getElementById('adminInvoiceEditHost');
      var sel = document.getElementById('staffHotelSelect');
      var dateEl = document.getElementById('invoiceDate');
      if (!area || !host || !sel || !dateEl) { alert('수정 폼을 찾을 수 없습니다.'); return; }

      ctx = { invId: inv.id, staffName: inv.staff_name || null, hotelId: inv.hotel_id, date: inv.date,
              parent: area.parentNode, next: area.nextSibling, tempOpt: null };

      // 대표 화면에선 거래처 select 가 비어 있음(종료 거래처도 없음) → 없으면 임시 옵션
      var has = Array.prototype.some.call(sel.options, function (o) { return o.value === inv.hotel_id; });
      if (!has) {
        var opt = document.createElement('option');
        opt.value = inv.hotel_id;
        opt.textContent = (inv.hotels && inv.hotels.name) || inv.hotel_id;
        sel.appendChild(opt);
        ctx.tempOpt = opt;
      }
      sel.value = inv.hotel_id;
      dateEl.value = String(inv.date).substring(0, 10);

      host.appendChild(area); // 폼을 모달로 이동
      var title = document.getElementById('adminInvoiceEditTitle');
      if (title) title.textContent = '명세서 수정 — ' + dateEl.value + ((inv.hotels && inv.hotels.name) ? ' · ' + inv.hotels.name : '');
      openModal('adminInvoiceEditModal');
      await window.openInvoiceModal(); // 품목·수량 로드 + 출고수량 + 발송 잠금(공유)
    } catch (e) {
      console.warn('[admin-invoice-edit] 열기 실패', e);
      alert('수정 화면을 여는 중 오류가 발생했습니다.');
      window.closeAdminInvoiceEdit();
    }
  };

  window.closeAdminInvoiceEdit = function () {
    closeModal('adminInvoiceEditModal');
    restoreForm();
  };

  function install() {
    // 1) 목록 행 꾸미기
    if (typeof window.renderAdminInvoicePage === 'function' && !window.renderAdminInvoicePage._adminEditPatched) {
      var _r = window.renderAdminInvoicePage;
      window.renderAdminInvoicePage = function () {
        var out = _r.apply(this, arguments);
        try { decorateRows(); } catch (e) { console.warn('[admin-invoice-edit] 행 꾸미기 실패', e); }
        return out;
      };
      window.renderAdminInvoicePage._adminEditPatched = true;
    }
    // 2) 발송완료 삭제 차단
    if (typeof window.deleteInvoice === 'function' && !window.deleteInvoice._sentGuard) {
      var _d = window.deleteInvoice;
      window.deleteInvoice = async function (invId) {
        try {
          var r = await window.mySupabase.from('invoices').select('is_sent').eq('id', invId).maybeSingle();
          if (r.data && r.data.is_sent) { alert('발송완료 명세서는 삭제할 수 없습니다.\n발송내역에서 발송취소 후 삭제하세요.'); return; }
        } catch (e) { console.warn('[admin-invoice-edit] 삭제 확인 실패', e); }
        return _d.apply(this, arguments);
      };
      window.deleteInvoice._sentGuard = true;
    }
    // 3) 저장: 대표 수정 모드면 원래 작성자 유지 + 성공 시 모달 닫고 목록 갱신
    //    (안쪽의 발송기간 검사에 막히면 원본이 폼을 숨기지 않으므로 모달은 열린 채 유지)
    if (typeof window.saveAndPrintInvoice === 'function' && !window.saveAndPrintInvoice._adminEditPatched) {
      var _s = window.saveAndPrintInvoice;
      window.saveAndPrintInvoice = async function () {
        if (!ctx) return _s.apply(this, arguments); // 현장직원 저장은 그대로
        var prevName = (typeof currentStaffName !== 'undefined') ? currentStaffName : null;
        try { if (ctx.staffName) currentStaffName = ctx.staffName; } catch (e) {}
        var out;
        try { out = await _s.apply(this, arguments); }
        finally { try { currentStaffName = prevName; } catch (e) {} }
        var area = document.getElementById('invoiceFormArea');
        var saved = area && area.style.display === 'none'; // 원본은 저장 성공 시에만 폼을 숨김
        if (saved) {
          window.closeAdminInvoiceEdit();
          if (typeof window.loadAdminRecentInvoices === 'function') window.loadAdminRecentInvoices();
          if (typeof window.loadAdminDashboard === 'function') window.loadAdminDashboard();
        }
        return out;
      };
      window.saveAndPrintInvoice._adminEditPatched = true;
    }
    try { decorateRows(); } catch (e) {}
  }

  // outbound-qty · date-group-stripe · invoice-sent-lock 이 DOMContentLoaded 에 감싼 뒤, 가장 바깥에서 감싼다
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { setTimeout(install, 0); });
  } else {
    install();
  }
})();
