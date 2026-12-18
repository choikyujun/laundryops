-- 2026-12-18 운영 DB 적용 완료: 거래처 탭 목록 순서(드래그) 저장용
ALTER TABLE public.hotels ADD COLUMN IF NOT EXISTS sort_order integer;
