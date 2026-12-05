// [2026-12-05] 발송완료(is_sent=true) 명세서를 작성/수정 폼에서 '읽기 전용'으로 연다.
// 발송완료면: 수량 input 비활성 + 저장 버튼 숨김 + '발송완료 — 수정할 수 없습니다' 배지. 미발송(작성됨·발송취소)이면 정상.
// 기존 명세서 판정은 원본 openInvoiceModal 과 같은 키(hotel_id + date)를 쓴다 — 화면의 '수정 모드' 판정과 어긋나지 않게.
// ★ 설치 시점: features/outbound-qty.js 가 DOMContentLoaded 에서 openInvoiceModal 을 감싼다. 그보다 먼저 감싸면
//   출고수량 열 적용이 잠금 뒤에 돌아 칸 스타일을 되돌릴 수 있으므로, 이 파일도 DOMContentLoaded 에서(그 뒤에) 감싸
//   잠금이 맨 마지막에 적용되게 한다.
// 롤백: index.html 의 이 파일 <script> 줄을 제거.
(function () {
  function applyLock(locked) {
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
        badge.innerHTML = '<svg class="icon" aria-hidden="true"><use href="#i-lock"/></svg> 발송완료 — 수정할 수 없습니다';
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

        const { data } = await window.mySupabase
          .from('invoices').select('is_sent').eq('hotel_id', hId).eq('date', date).maybeSingle();
        const locked = !!(data && data.is_sent);
        applyLock(locked);
      } catch (e) {
        console.warn('[invoice-sent-lock] 확인 실패', e);
      }
      return result;
    };
    window.openInvoiceModal._sentLockPatched = true;
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', install);
  } else {
    install();
  }
})();
