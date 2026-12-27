// [2026-12-27] 대표 > 매출지표 > 거래명세서 목록: [H2O용 내보내기] 버튼
// 조회 기간(adminStatsStartDate~EndDate)의 H2O 위탁 거래처 명세서를 엣지 확장 "H2O 수량 채우기"용 JSON 파일로 내려받는다.
// 읽기(select)만 한다. 위탁사(consignment_companies)에 'H2O'가 있는 공장에서만 버튼이 보인다.
// 대상은 거래처 이름이 아니라 hotels.consignment_company_id 기준(VOW 처럼 이름에 H2O 가 없는 곳 포함).
// 롤백: index.html 의 이 파일 <script> 줄 제거.
(function () {
  const PAGE = 500;
  const db = () => window.mySupabase;
  const fid = () => (typeof currentFactoryId !== 'undefined' && currentFactoryId) ? currentFactoryId : null;
  const byName = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

  // Supabase 1000행 제한 대비: 끝까지 나눠 읽는다
  async function readAll(make) {
    const out = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await make().range(from, from + PAGE - 1);
      if (error) throw error;
      out.push(...data);
      if (data.length < PAGE) return out;
    }
  }

  async function h2oCompany(factoryId) {
    const { data, error } = await db().from('consignment_companies').select('id, name').eq('factory_id', factoryId);
    if (error) throw error;
    return (data || []).find(c => /h2o/i.test(c.name || '')) || null;
  }

  async function build(factoryId, from, to) {
    const company = await h2oCompany(factoryId);
    if (!company) throw new Error('위탁사 H2O가 등록되어 있지 않습니다.');
    const hotels = await readAll(() => db().from('hotels').select('id, name, sort_order')
      .eq('factory_id', factoryId).eq('is_consignment', true).eq('consignment_company_id', company.id).order('id'));
    if (!hotels.length) throw new Error('H2O 위탁 거래처가 없습니다.');
    const ids = hotels.map(h => h.id), nameOf = new Map(hotels.map(h => [h.id, h.name]));
    if (new Set(nameOf.values()).size !== hotels.length) throw new Error('이름이 같은 H2O 거래처가 있습니다. 거래처 이름을 구분해 주세요.');

    const prices = await readAll(() => db().from('hotel_item_prices').select('id, hotel_id, name, price, sort_order')
      .in('hotel_id', ids).order('id'));
    const rows = await readAll(() => db().from('invoices').select('id, hotel_id, date, total_amount, staff_name, invoice_items(name, qty, price)')
      .eq('factory_id', factoryId).in('hotel_id', ids).gte('date', from).lte('date', to).order('date').order('id'));

    const invoices = [], problems = [], seen = new Set();
    for (const r of rows) {
      if (r.staff_name && r.staff_name.startsWith('관리자(차감)')) continue; // 월말 차감 명세서는 실제 세탁 수량이 아님
      const label = `${nameOf.get(r.hotel_id).trim()} ${r.date}`;
      const items = (r.invoice_items || []).filter(i => i.qty !== 0 && i.qty !== null).map(i => [i.name, i.qty, i.price]).sort((a, b) => byName(a[0], b[0]));
      if (!items.length) { problems.push(`${label}: 수량이 없는 명세서`); continue; }
      if (items.some(i => !Number.isInteger(i[1]) || i[1] < 0)) { problems.push(`${label}: 수량이 이상함`); continue; }
      if (new Set(items.map(i => i[0])).size !== items.length) { problems.push(`${label}: 같은 품목이 두 줄`); continue; }
      const k = r.hotel_id + '|' + r.date;
      if (seen.has(k)) { problems.push(`${label}: 같은 날짜 명세서가 두 장`); continue; }
      seen.add(k);
      invoices.push({ hotel: nameOf.get(r.hotel_id), date: r.date, total: r.total_amount, items });
    }
    if (problems.length) throw new Error('먼저 아래 명세서를 확인해 주세요.\n\n' + problems.slice(0, 15).join('\n') + (problems.length > 15 ? `\n외 ${problems.length - 15}건` : ''));
    if (!invoices.length) throw new Error('이 기간에 H2O 위탁 거래처 명세서가 없습니다.');

    const has = new Set(invoices.map(i => i.hotel));
    const list = hotels.filter(h => has.has(h.name))
      .sort((a, b) => (a.sort_order ?? 1e9) - (b.sort_order ?? 1e9) || byName(a.name, b.name));
    const rank = new Map(list.map((h, i) => [h.name, i]));
    invoices.sort((a, b) => rank.get(a.hotel) - rank.get(b.hotel) || byName(a.date, b.date));
    return {
      app: 'laundryops-h2o', v: 1, from, to,
      hotels: list.map(h => ({
        name: h.name,
        items: prices.filter(p => p.hotel_id === h.id).sort((a, b) => (a.sort_order ?? 1e9) - (b.sort_order ?? 1e9)).map(p => [p.name, p.price]),
      })),
      invoices,
    };
  }

  window.exportForH2O = async function (btn) {
    const from = (document.getElementById('adminStatsStartDate') || {}).value, to = (document.getElementById('adminStatsEndDate') || {}).value;
    if (!fid()) return;
    if (!from || !to || from > to) { alert('거래명세서 목록의 조회 기간을 먼저 정해 주세요.'); return; }
    if (btn) btn.disabled = true;
    try {
      const d = await build(fid(), from, to);
      const days = new Set(d.invoices.map(i => i.date)), missing = [];
      for (let t = new Date(from + 'T00:00:00Z'); t.toISOString().slice(0, 10) <= to; t.setUTCDate(t.getUTCDate() + 1)) {
        const s = t.toISOString().slice(0, 10);
        if (!days.has(s)) missing.push(s.slice(5));
      }
      const qty = d.invoices.reduce((s, i) => s + i.items.reduce((x, y) => x + y[1], 0), 0);
      if (!confirm(`${from} ~ ${to}\nH2O 위탁 거래처 ${d.hotels.length}곳, 명세서 ${d.invoices.length}장, 총수량 ${qty.toLocaleString()}개`
        + (missing.length ? `\n\n명세서가 한 장도 없는 날: ${missing.join(', ')}` : '') + '\n\n내려받을까요?')) return;
      const url = URL.createObjectURL(new Blob([JSON.stringify(d)], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url; a.download = `H2O_명세서_${from.slice(5).replace('-', '')}-${to.slice(5).replace('-', '')}.json`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) {
      console.warn('[h2o-export] 실패', e);
      alert('H2O용 파일을 만들지 못했습니다.\n' + (e.message || e));
    } finally { if (btn) btn.disabled = false; }
  };

  async function showButton() {
    const start = document.getElementById('adminStatsStartDate');
    const old = document.getElementById('h2oExportBtn');
    if (!start || !fid()) return;
    let ok = false;
    try { ok = !!(await h2oCompany(fid())); } catch (e) { console.warn('[h2o-export] 위탁사 조회 실패', e); }
    if (!ok) { if (old) old.remove(); return; }
    if (document.getElementById('h2oExportBtn')) return;
    const b = document.createElement('button');
    b.id = 'h2oExportBtn'; b.type = 'button'; b.className = 'btn'; b.textContent = 'H2O용 내보내기';
    b.style.cssText = 'width:100%; padding:10px; font-size:13px; border:1px solid var(--primary); border-radius:6px; background:#fff; color:var(--primary); font-weight:700;';
    b.onclick = () => window.exportForH2O(b);
    start.parentElement.insertAdjacentElement('afterend', b);
  }

  const orig = window.loadAdminDashboard;
  if (typeof orig === 'function') {
    window.loadAdminDashboard = async function () {
      const r = await orig.apply(this, arguments);
      showButton();
      return r;
    };
  }
})();
