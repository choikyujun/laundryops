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

  function ensureActionStyle() {
    if (document.getElementById('admin-inv-actions-style')) return;
    var st = document.createElement('style');
    st.id = 'admin-inv-actions-style';
    st.textContent =
      '#adminRecentInvoiceList .inv-actions{display:flex;flex-wrap:wrap;gap:3px;justify-content:center;align-items:center;}' +
      '#adminRecentInvoiceList .inv-actions > .btn,#adminRecentInvoiceList .inv-actions > .inv-act-slot{' +
        'flex:0 0 38px;width:38px;height:22px;padding:0 !important;margin:0 !important;font-size:11px !important;' +
        'line-height:1 !important;border-radius:4px !important;box-sizing:border-box;' +
        'display:inline-flex !important;align-items:center;justify-content:center;white-space:nowrap;}' +
      '#adminRecentInvoiceList .inv-act-slot{visibility:hidden;}' +
      '#adminRecentInvoiceList .inv-actions > .btn:hover{transform:none;}';
    document.head.appendChild(st);
  }

  // 관리 칸을 4칸 고정(비교·보기·수정·삭제)으로 다시 배치. 없는 자리는 빈칸.
  function decorateRows() {
    var tbody = document.getElementById('adminRecentInvoiceList');
    if (!tbody) return;
    ensureActionStyle();
    var byId = {};
    invData().forEach(function (inv) { byId[inv.id] = inv; });

    tbody.querySelectorAll('tr').forEach(function (tr) {
      var td = tr.lastElementChild;
      if (!td || td.dataset.actionsDone) return;
      var btns = Array.prototype.slice.call(td.querySelectorAll('button'));
      if (!btns.length) return;

      var cmp = null, view = null, edit = null, del = null, invId = null;
      btns.forEach(function (b) {
        var oc = b.getAttribute('onclick') || '';
        var mv = oc.match(/viewInvoiceDetail\('([^']+)'\)/);
        var md = oc.match(/deleteInvoice\('([^']+)'\)/);
        if (oc.indexOf('openObCompareModal') >= 0) cmp = b;
        else if (mv) { view = b; invId = invId || mv[1]; }
        else if (md) { del = b; invId = invId || md[1]; }
        else if (b.dataset && b.dataset.adminEdit) edit = b;
      });

      var inv = invId ? byId[invId] : null;
      if (inv && inv.is_sent) { del = null; edit = null; }          // 발송완료: 수정·삭제 없음
      else if (inv && !edit) {                                        // 미발송: 수정 추가
        var id = invId;
        edit = document.createElement('button');
        edit.className = 'btn btn-neutral';
        edit.dataset.adminEdit = '1';
        edit.style.cssText = 'background:#fef3c7; color:#92400e; border:1px solid #fcd34d;';
        edit.textContent = '수정';
        edit.onclick = function () { window.openAdminInvoiceEdit(id); };
      }

      var box = document.createElement('div');
      box.className = 'inv-actions';
      [cmp, view, edit, del].forEach(function (el) {
        if (el) { box.appendChild(el); }
        else { var s = document.createElement('span'); s.className = 'inv-act-slot'; box.appendChild(s); }
      });
      td.innerHTML = '';
      td.appendChild(box);
      td.dataset.actionsDone = '1';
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
    // 새 명세서 작성 때 옮긴 거래처·날짜 선택칸 원위치
    if (ctx.selBox && ctx.selParent) {
      if (ctx.selNext && ctx.selNext.parentNode === ctx.selParent) ctx.selParent.insertBefore(ctx.selBox, ctx.selNext);
      else ctx.selParent.appendChild(ctx.selBox);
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

  // 대표가 새 명세서 작성: 거래처·날짜 선택칸 + 작성 폼을 모달로 옮겨 현장직원 흐름 그대로 사용
  window.openAdminInvoiceCreate = async function () {
    try {
      if (ctx) restoreForm();
      var area = document.getElementById('invoiceFormArea');
      var host = document.getElementById('adminInvoiceEditHost');
      var sel = document.getElementById('staffHotelSelect');
      var dateEl = document.getElementById('invoiceDate');
      if (!area || !host || !sel || !dateEl) { alert('작성 폼을 찾을 수 없습니다.'); return; }
      var selBox = sel.parentNode; // #staffHotelSelect · #invoiceDate 를 감싼 div

      ctx = { mode: 'create', invId: null, staffName: null,
              parent: area.parentNode, next: area.nextSibling, tempOpt: null,
              selBox: selBox, selParent: selBox.parentNode, selNext: selBox.nextSibling };

      if (typeof window.loadStaffHotelSelect === 'function') await window.loadStaffHotelSelect(); // 운영중 거래처
      sel.value = '';
      dateEl.value = (typeof getTodayString === 'function') ? getTodayString() : new Date().toISOString().slice(0, 10);
      area.style.display = 'none'; // 거래처를 고르면 openInvoiceModal(onchange)이 폼을 연다

      host.appendChild(selBox);
      host.appendChild(area);
      var title = document.getElementById('adminInvoiceEditTitle');
      if (title) title.textContent = '새 명세서 작성';
      openModal('adminInvoiceEditModal');
    } catch (e) {
      console.warn('[admin-invoice-edit] 새 명세서 열기 실패', e);
      alert('작성 화면을 여는 중 오류가 발생했습니다.');
      window.closeAdminInvoiceEdit();
    }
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
        // 작성자: 그 거래처·날짜에 기존 명세서(차감 제외)가 있으면 원래 작성자, 없으면 '대표'
        var author = null;
        try {
          var aH = (document.getElementById('staffHotelSelect') || {}).value;
          var aD = (document.getElementById('invoiceDate') || {}).value;
          if (aH && aD) {
            var aq = await window.mySupabase.from('invoices').select('staff_name').eq('hotel_id', aH).eq('date', aD);
            var ex = (aq.data || []).filter(function (r) { return !(r.staff_name && r.staff_name.indexOf('관리자(차감)') === 0); });
            author = ex.length ? (ex[0].staff_name || null) : '대표';
          }
        } catch (e) { author = ctx.staffName || null; }
        try { if (author) currentStaffName = author; } catch (e) {}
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
