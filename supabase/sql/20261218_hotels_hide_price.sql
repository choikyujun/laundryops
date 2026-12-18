-- 2026-12-18 운영 DB 적용 완료(기록용 — 다시 실행하지 말 것)
-- 거래처별 '파트너 화면 가격 숨김' 옵션. true 면 거래처 파트너 화면에서 단가·금액·합계를 숨기고 수량만 표시.
ALTER TABLE public.hotels ADD COLUMN IF NOT EXISTS hide_price boolean NOT NULL DEFAULT false;

-- 기존 '위탁 + 정액제' 자동 숨김 거래처를 옵션으로 이관 (4곳)
UPDATE public.hotels SET hide_price = true WHERE is_consignment = true AND contract_type = 'fixed';
