// [2026-12-18] 거래처별 '파트너 화면 가격 숨김' (hotels.hide_price)
// - window.isPartnerPriceHidden(hotel): 숨김 판정 공통 함수. 모든 파트너 화면이 이 함수 하나로 판정한다.
//   (파트너 뷰 = currentHotelId 있음) && hotel.hide_price === true 일 때만 true.
//   호출하는 쪽은 hide_price 를 포함해 조회한 hotels 행을 넘긴다.
// - 대표 > 거래처 등록·수정 모달: #h_hidePrice 체크박스 값 세팅 + 저장 성공 후 hotels.hide_price 직접 갱신.
//   (Edge Function account-admin 의 허용 필드에 hide_price 가 없어 callAccountAdmin 으로 보내지 않는다)
// 실제 숨김 처리는 consignment-hotel.js(대시보드·보기 팝업·수신함·정산 상세)와 excel-redesign.js(엑셀)에서 이 함수를 호출.
// 롤백: index.html 의 이 파일 <script> 줄 제거 → 판정 함수가 없어 모든 화면이 가격 표시(기존 동작)로 돌아감.
(function () {
  'use strict';

  window.isPartnerPriceHidden = function (hotel) {
    var partnerView = (typeof currentHotelId !== 'undefined' && !!currentHotelId);
    return partnerView && !!(hotel && hotel.hide_price === true);
  };

  function install() {
    // ── openHotelModal: 체크박스 세팅 (수정=DB값, 신규=해제) ──
    var _origOpen = window.openHotelModal;
    if (typeof _origOpen === 'function' && !_origOpen._hidePricePatched) {
      window.openHotelModal = async function (hId) {
        await _origOpen.apply(this, arguments);
        var cb = document.getElementById('h_hidePrice');          // '숨김' 라디오
        var cbShow = document.getElementById('h_hidePrice_show'); // '표시' 라디오
        if (!cb) return;
        var setHide = function (v) { cb.checked = !!v; if (cbShow) cbShow.checked = !v; };
        setHide(false);
        if (hId) {
          var r = await window.mySupabase.from('hotels').select('hide_price').eq('id', hId).maybeSingle();
          setHide(!!(r.data && r.data.hide_price === true));
        }
      };
      window.openHotelModal._hidePricePatched = true;
    }

    // ── saveNewHotel: 저장 성공 시에만 hide_price 갱신 ──
    var _origSave = window.saveNewHotel;
    if (typeof _origSave === 'function' && !_origSave._hidePricePatched) {
      window.saveNewHotel = async function () {
        var cb = document.getElementById('h_hidePrice');
        var hidePrice = !!(cb && cb.checked);
        var editId = window.editingHotelIdForInfo || null;
        var saveOk = false, createdId = null, createdLoginId = null;

        // callAccountAdmin 을 잠깐 감싸 실제 응답(성공 여부·신규 hotel_id)을 관찰한다.
        // (consignment-company.js 와 같은 방식. 안쪽 래퍼들이 이 함수를 원본으로 잡고 최종적으로 여기를 거친다)
        var _realCaa = window.callAccountAdmin;
        window.callAccountAdmin = async function (payload) {
          var res = await _realCaa(payload);
          if (payload && (payload.action === 'create_hotel' || payload.action === 'update_hotel')
              && res && !res.error && res.data) {
            saveOk = true;
            if (payload.action === 'create_hotel') {
              createdId = res.data.hotel_id || null;
              createdLoginId = payload.login_id || null;
            }
          }
          return res;
        };
        try {
          await _origSave.apply(this, arguments);
        } finally {
          window.callAccountAdmin = _realCaa;
        }
        if (!saveOk) return; // 저장 실패/검증 중단 → 갱신 안 함

        try {
          var targetId = editId || createdId;
          if (!targetId && createdLoginId) {
            // 응답에 hotel_id 가 없을 때: 같은 공장 + login_id 로 방금 만든 거래처를 찾는다
            var fid = (typeof currentFactoryId !== 'undefined' && currentFactoryId) ? currentFactoryId : null;
            var q = window.mySupabase.from('hotels').select('id').eq('login_id', createdLoginId);
            if (fid) q = q.eq('factory_id', fid);
            var found = await q.maybeSingle();
            targetId = found.data && found.data.id;
          }
          if (!targetId) { console.warn('[partner-price-hide] 대상 거래처를 찾지 못해 가격 숨김 저장 생략'); return; }
          var up = await window.mySupabase.from('hotels').update({ hide_price: hidePrice }).eq('id', targetId);
          if (up.error) throw up.error;
        } catch (e) {
          console.warn('[partner-price-hide] 가격 숨김 저장 실패', e);
          alert('가격 숨김 설정 저장 실패: ' + ((e && e.message) || '오류'));
        }
      };
      window.saveNewHotel._hidePricePatched = true;
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', install);
  else install();
})();
