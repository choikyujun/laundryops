// [2026-12-05] 발송취소(deleteSentLog) 시 그 발송에 묶였던 명세서를 미발송(is_sent=false)으로 되돌린다.
// 발송(confirmSendInvoice)은 factory_id + hotel_id + date∈[sDate,eDate] 로 is_sent=true 를 박았다 → 같은 기준으로 is_sent=false 로 되돌린다.
// (invoices 에 report_period 컬럼은 없다 — 넣으면 UPDATE 전체가 실패한다)
// ★ 되돌리지 않는 것 (둘 다 '아직 유효한 발송'에 묶인 명세서를 수정 가능 상태로 만들지 않기 위해)
//   · 같은 거래처의 **남아 있는 다른 발송** 기간에 드는 날짜의 명세서
//   · 월말 차감 명세서(staff_name '관리자(차감)_<sent_log_id>') — 다른 발송에 딸린 것
// 롤백: index.html 의 이 파일 <script> 줄을 제거.
(function () {
  const _origDeleteSentLog = window.deleteSentLog;
  if (typeof _origDeleteSentLog !== 'function') return;

  function parsePeriod(p) {
    const parts = String(p || '').split('~').map(s => s.trim());
    return (parts.length === 2 && parts[0] && parts[1]) ? { s: parts[0], e: parts[1] } : null;
  }

  window.deleteSentLog = async function (logId) {
    // 되돌릴 대상(기간/거래처)을 '삭제 전에' 읽어둔다. 원본이 confirm 취소하면 아무 일도 안 일어나야 하므로,
    // 여기서는 조회만 하고 실제 복귀는 원본 성공 이후에 수행.
    let target = null;
    try {
      const { data: log } = await window.mySupabase
        .from('sent_logs').select('id, factory_id, hotel_id, period').eq('id', logId).maybeSingle();
      const pr = log && log.hotel_id ? parsePeriod(log.period) : null;
      if (pr) target = { factory_id: log.factory_id, hotel_id: log.hotel_id, sDate: pr.s, eDate: pr.e };
    } catch (e) { console.warn('[sent-cancel-unsend] 사전 조회 실패', e); }

    // 원본 실행(사용자 confirm + sent_logs/차감명세서 삭제 + 목록 갱신)
    await _origDeleteSentLog.apply(this, arguments);

    // 원본이 정말 삭제했는지 확인(취소했으면 로그가 남아 있음) → 삭제됐을 때만 되돌림
    if (!target) return;
    try {
      const { data: still } = await window.mySupabase
        .from('sent_logs').select('id').eq('id', logId).maybeSingle();
      if (still) return; // confirm 취소 등으로 삭제 안 됨 → 되돌리지 않음

      // 같은 거래처의 남아 있는 다른 발송 기간 — 그 안의 날짜는 되돌리지 않는다
      const { data: others, error: oErr } = await window.mySupabase
        .from('sent_logs').select('period')
        .eq('factory_id', target.factory_id).eq('hotel_id', target.hotel_id);
      if (oErr) { console.warn('[sent-cancel-unsend] 다른 발송 조회 실패 — 되돌리지 않음', oErr); return; }
      const covered = (others || []).map(o => parsePeriod(o.period)).filter(Boolean);

      const { data: invs, error: iErr } = await window.mySupabase.from('invoices')
        .select('id, date, staff_name')
        .eq('factory_id', target.factory_id)
        .eq('hotel_id', target.hotel_id)
        .gte('date', target.sDate)
        .lte('date', target.eDate);
      if (iErr) { console.warn('[sent-cancel-unsend] 명세서 조회 실패 — 되돌리지 않음', iErr); return; }

      const ids = (invs || [])
        .filter(inv => !(inv.staff_name && inv.staff_name.startsWith('관리자(차감)')))
        .filter(inv => !covered.some(c => inv.date >= c.s && inv.date <= c.e))
        .map(inv => inv.id);

      for (let i = 0; i < ids.length; i += 200) {
        const { error } = await window.mySupabase.from('invoices')
          .update({ is_sent: false })
          .in('id', ids.slice(i, i + 200));
        if (error) { console.warn('[sent-cancel-unsend] 되돌리기 실패', error); return; }
      }

      // 목록 새로고침(원본도 loadAdminSentList 호출하지만, 명세서 목록/대시보드도 갱신)
      if (typeof window.loadAdminRecentInvoices === 'function') window.loadAdminRecentInvoices();
    } catch (e) {
      console.warn('[sent-cancel-unsend] 되돌리기 예외', e);
    }
  };
})();
