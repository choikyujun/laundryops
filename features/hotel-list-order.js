// [2026-12-18] 거래처 탭 목록: 운영중지 하단 정렬 + 드래그 순서(hotels.sort_order)
// loadAdminHotelList(원본은 이름순 렌더) 이후 행을 다시 배치하고 손잡이를 붙인다.
// 롤백: index.html 의 이 파일 <script> 줄 제거(sort_order 칸은 남아도 무해).
(function () {
  function rowHotelId(tr) {
    var b = tr.querySelector('button[onclick*="openHotelModal("]');
    var m = b && (b.getAttribute('onclick') || '').match(/openHotelModal\('([^']+)'\)/);
    return m ? m[1] : null;
  }

  function ensureStyle() {
    if (document.getElementById('hotel-list-order-style')) return;
    var st = document.createElement('style');
    st.id = 'hotel-list-order-style';
    st.textContent =
      '#adminHotelList .hotel-drag-handle{cursor:grab;color:#94a3b8;font-size:15px;padding:0 6px 0 0;user-select:none;}' +
      '#adminHotelList .hotel-drag-handle:active{cursor:grabbing;}' +
      '#adminHotelList tr.hotel-drop-before td{box-shadow:inset 0 2px 0 var(--primary,#2563eb);}' +
      '#adminHotelList tr.hotel-drop-after td{box-shadow:inset 0 -2px 0 var(--primary,#2563eb);}' +
      '#adminHotelList tr.hotel-grp-sep td{background:#f8fafc;color:#64748b;font-size:12px;font-weight:600;text-align:left;padding:6px 10px;}';
    document.head.appendChild(st);
  }

  async function arrange() {
    var tbody = document.getElementById('adminHotelList');
    if (!tbody) return;
    var fid = (typeof currentFactoryId !== 'undefined' && currentFactoryId) ? currentFactoryId : localStorage.getItem('currentFactoryId');
    if (!fid) return;
    var rows = Array.prototype.filter.call(tbody.querySelectorAll('tr'), function (tr) { return !!rowHotelId(tr); });
    if (!rows.length) return;

    var r = await window.mySupabase.from('hotels').select('id, name, status, sort_order').eq('factory_id', fid);
    if (r.error) throw r.error;
    var meta = {};
    (r.data || []).forEach(function (h) { meta[h.id] = h; });

    rows.forEach(function (tr) {
      var id = rowHotelId(tr), h = meta[id] || {};
      tr.dataset.hid = id;
      tr.dataset.grp = h.status === 'inactive' ? 'inactive' : 'active';
      tr.dataset.sort = (h.sort_order === null || h.sort_order === undefined) ? '' : String(h.sort_order);
      tr.dataset.name = h.name || '';
    });

    rows.sort(function (a, b) {
      if (a.dataset.grp !== b.dataset.grp) return a.dataset.grp === 'active' ? -1 : 1;
      var sa = a.dataset.sort === '' ? Infinity : Number(a.dataset.sort);
      var sb = b.dataset.sort === '' ? Infinity : Number(b.dataset.sort);
      if (sa !== sb) return sa - sb;
      return a.dataset.name.localeCompare(b.dataset.name, 'ko-KR');
    });

    tbody.querySelectorAll('tr.hotel-grp-sep').forEach(function (s) { s.remove(); });
    rows.forEach(function (tr) { tbody.appendChild(tr); }); // 안내 행은 움직이지 않아 맨 위 유지

    var inactiveRows = rows.filter(function (tr) { return tr.dataset.grp === 'inactive'; });
    if (inactiveRows.length) {
      var sep = document.createElement('tr');
      sep.className = 'hotel-grp-sep';
      sep.innerHTML = '<td colspan="5">운영중지 거래처 · ' + inactiveRows.length + '곳</td>';
      tbody.insertBefore(sep, inactiveRows[0]);
    }

    rows.forEach(function (tr) {
      var td = tr.cells[0];
      if (td && !td.querySelector('.hotel-drag-handle')) {
        var hd = document.createElement('span');
        hd.className = 'hotel-drag-handle';
        hd.title = '끌어서 순서 변경';
        hd.textContent = '⠿';
        td.insertBefore(hd, td.firstChild);
      }
    });

    bindDrag(tbody);
  }

  function clearMarks(tbody) {
    tbody.querySelectorAll('tr.hotel-drop-before, tr.hotel-drop-after').forEach(function (t) {
      t.classList.remove('hotel-drop-before', 'hotel-drop-after');
    });
  }

  function bindDrag(tbody) {
    if (tbody.dataset.hotelDragBound) return;
    tbody.dataset.hotelDragBound = '1';
    var dragging = null;

    // 손잡이를 눌렀을 때만 그 행을 끌 수 있게
    tbody.addEventListener('mousedown', function (e) {
      var hd = e.target.closest('.hotel-drag-handle');
      if (!hd) return;
      var tr = hd.closest('tr[data-hid]');
      if (tr) tr.draggable = true;
    });
    document.addEventListener('mouseup', function () {
      if (!dragging) tbody.querySelectorAll('tr[draggable="true"]').forEach(function (t) { t.draggable = false; });
    });

    tbody.addEventListener('dragstart', function (e) {
      var tr = e.target.closest && e.target.closest('tr[data-hid]');
      if (!tr || !tr.draggable) { e.preventDefault(); return; }
      dragging = tr;
      tr.style.opacity = '0.4';
      e.dataTransfer.effectAllowed = 'move';
      try { e.dataTransfer.setData('text/plain', tr.dataset.hid); } catch (x) {}
    });

    tbody.addEventListener('dragover', function (e) {
      if (!dragging) return;
      var tr = e.target.closest('tr[data-hid]');
      clearMarks(tbody);
      if (!tr || tr === dragging || tr.dataset.grp !== dragging.dataset.grp) return; // 다른 그룹: 놓기 불가
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      var rect = tr.getBoundingClientRect();
      tr.classList.add(e.clientY < rect.top + rect.height / 2 ? 'hotel-drop-before' : 'hotel-drop-after');
    });

    tbody.addEventListener('drop', async function (e) {
      if (!dragging) return;
      var tr = e.target.closest('tr[data-hid]');
      var before = tr && tr.classList.contains('hotel-drop-before');
      clearMarks(tbody);
      if (!tr || tr === dragging || tr.dataset.grp !== dragging.dataset.grp) return;
      e.preventDefault();
      if (before) tr.before(dragging); else tr.after(dragging);
      await saveGroup(tbody, dragging.dataset.grp);
    });

    tbody.addEventListener('dragend', function () {
      if (dragging) { dragging.style.opacity = ''; dragging.draggable = false; }
      dragging = null;
      clearMarks(tbody);
    });
  }

  async function saveGroup(tbody, grp) {
    var ids = Array.prototype.map.call(tbody.querySelectorAll('tr[data-hid][data-grp="' + grp + '"]'), function (t) { return t.dataset.hid; });
    try {
      var results = await Promise.all(ids.map(function (id, idx) {
        return window.mySupabase.from('hotels').update({ sort_order: idx }).eq('id', id);
      }));
      var err = results.find(function (x) { return x.error; });
      if (err) throw err.error;
      ids.forEach(function (id, idx) {
        var t = tbody.querySelector('tr[data-hid="' + id + '"]');
        if (t) t.dataset.sort = String(idx);
      });
    } catch (e) {
      console.warn('[hotel-list-order] 순서 저장 실패', e);
      alert('순서 저장에 실패했습니다. 목록을 다시 불러옵니다.');
      if (typeof window.loadAdminHotelList === 'function') window.loadAdminHotelList();
    }
  }

  function install() {
    var orig = window.loadAdminHotelList;
    if (typeof orig !== 'function' || orig._orderPatched) return;
    ensureStyle();
    window.loadAdminHotelList = async function () {
      var out = await orig.apply(this, arguments);
      try { await arrange(); } catch (e) { console.warn('[hotel-list-order] 정렬 실패', e); }
      return out;
    };
    window.loadAdminHotelList._orderPatched = true;
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', install);
  else install();
})();
