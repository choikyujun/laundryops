// [2026-12-05] 발송완료(is_sent=true) 명세서를 작성/수정 폼에서 '읽기 전용'으로 연다.
// 발송완료면: 수량 input 비활성 + 저장 버튼 숨김 + '발송완료 — 수정할 수 없습니다' 배지. 미발송(작성됨·발송취소)이면 정상.
// 기존 명세서 판정은 원본 openInvoiceModal 과 같은 키(hotel_id + date)를 쓴다 — 화면의 '수정 모드' 판정과 어긋나지 않게.
// ★ 설치 시점: features/outbound-qty.js 가 DOMContentLoaded 에서 openInvoiceModal 을 감싼다. 그보다 먼저 감싸면
//   출고수량 열 적용이 잠금 뒤에 돌아 칸 스타일을 되돌릴 수 있으므로, 이 파일도 DOMContentLoaded 에서(그 뒤에) 감싸
//   잠금이 맨 마지막에 적용되게 한다.
// 롤백: index.html 의 이 파일 <script> 줄을 제거.
(function () {
  // 그 거래처의 발송기록 중 date 를 포함하는 기간을 찾는다. 없으면 null.
  async function findSentPeriod(hId, date) {
    const { data, error } = await window.mySupabase
      .from('sent_logs').select('id, period').eq('hotel_id', hId);
    if (error) throw error;
    for (const s of (data || [])) {
      const p = String(s.period || '').split('~').map(x => x.trim());
      if (p.length === 2 && p[0] && p[1] && date >= p[0] && date <= p[1]) return { s: p[0], e: p[1] };
    }
    return null;
  }
  window._findSentPeriod = findSentPeriod;

  function applyLock(locked, msg) {
    // 수량 입력
    document.querySelectorAll('#staffInvoiceBody .qty-input').forEach(inp => {
      inp.disabled = locked;
      inp.style.background = locked ? '#f1f5f9' : '';
      inp.style.cursor = locked ? 'not-allowed' : '';
    });
    // 저장 버튼
    const saveBtn = document.getElementById('btnSaveInvoice');
    if (saveBtn) saveBtn.style.display = locked ? 'none' : '';
    // 잠금 배지(editModeBadge 재사용)
    const badge = document.getElementById('editModeBadge');
    if (badge) {
      if (locked) {
        badge.style.display = 'block';
        badge.style.background = '#fee2e2';
        badge.style.color = '#b91c1c';
        badge.innerHTML = '<svg class="icon" aria-hidden="true"><use href="#i-lock"/></svg> ' + (msg || '발송완료 — 수정할 수 없습니다');
      } else {
        // 미발송: 색/문구를 원래 '수정 모드'로 복구(배지 표시 여부는 원본이 결정)
        badge.style.background = '#fef3c7';
        badge.style.color = '#92400e';
        // innerHTML/display 는 원본 openInvoiceModal 이 이미 세팅했으므로 건드리지 않음
      }
    }
  }

  function install() {
    const _orig = window.openInvoiceModal;
    if (typeof _orig !== 'function' || _orig._sentLockPatched) return;

    window.openInvoiceModal = async function () {
      const result = await _orig.apply(this, arguments);
      try {
        const hId = (document.getElementById('staffHotelSelect') || {}).value;
        const date = (document.getElementById('invoiceDate') || {}).value;
        const formArea = document.getElementById('invoiceFormArea');
        // 폼이 안 열렸으면(거래처/날짜 미선택) 아무것도 안 함
        if (!hId || !date || !formArea || formArea.style.display === 'none') return result;

        // 같은 날짜에 월말 차감 명세서가 함께 있을 수 있어 maybeSingle 대신 목록 조회 후 차감 제외
        const { data: rows, error: qErr } = await window.mySupabase
          .from('invoices').select('id, is_sent, staff_name').eq('hotel_id', hId).eq('date', date);
        if (qErr) throw qErr;
        const normal = (rows || []).filter(r => !(r.staff_name && r.staff_name.startsWith('관리자(차감)')));
        const sentInv = normal.some(r => r.is_sent);
        const period = sentInv ? null : await findSentPeriod(hId, date);
        const locked = sentInv || !!period;
        const msg = sentInv ? null
          : (period ? '이미 발송된 기간(' + period.s + ' ~ ' + period.e + ')입니다 — 대표에게 발송취소를 요청한 뒤 작성하세요' : null);
        console.info('[invoice-sent-lock]', { hId, date, rows: (rows || []).length, normal: normal.length, sentInv, period, locked });
        applyLock(locked, msg);
      } catch (e) {
        console.warn('[invoice-sent-lock] 확인 실패', e);
      }
      return result;
    };
    window.openInvoiceModal._sentLockPatched = true;

    // 저장 단계 이중 확인: 발송된 기간 안의 날짜면 저장 중단
    // (outbound-qty.js 도 DOMContentLoaded 에서 감싸지만 이 파일이 뒤에 로드되므로 이 확인이 바깥에서 먼저 돈다)
    const _origSave = window.saveAndPrintInvoice;
    if (typeof _origSave === 'function' && !_origSave._sentPeriodGuard) {
      window.saveAndPrintInvoice = async function () {
        try {
          const hId = (document.getElementById('staffHotelSelect') || {}).value;
          const date = (document.getElementById('invoiceDate') || {}).value;
          if (hId && date) {
            const period = await findSentPeriod(hId, date);
            if (period) {
              alert('이미 발송된 기간(' + period.s + ' ~ ' + period.e + ')의 날짜입니다.\n대표에게 발송취소를 요청한 뒤 작성하세요.');
              return;
            }
          }
        } catch (e) {
          console.warn('[invoice-sent-lock] 저장 전 기간 확인 실패', e);
        }
        return _origSave.apply(this, arguments);
      };
      window.saveAndPrintInvoice._sentPeriodGuard = true;
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', install);
  } else {
    install();
  }
})();
