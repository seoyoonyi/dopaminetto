-- 이슈 #259: seasonal_cards 대량 등록 방지 - 롤백
--
-- 적용 SQL의 전제 조건이 보장한 원래 상태로 되돌린다.
--   - anon·authenticated: 테이블 단위 INSERT 직접 보유 (grant option 없음)
--   - 컬럼 단위 INSERT 권한 없음
--   - 사용자 정의 트리거 없음
-- 적용 때와 같은 역할(postgres)로 실행해야 grantor가 원래와 같아진다.
-- 실행 후 ...precheck.sql을 다시 실행해 적용 전 결과와 03~05, 08, 11, 12번 항목을 비교한다.
-- 데이터(카드 행)는 변경하지 않는다.
-- 2026-12-09 후속 SQL이 적용되어 있으면 2026-12-09-...-followup.rollback.sql을 먼저 실행한다 (아니면 거부된다).

begin;

set local lock_timeout = '5s';

-- 2026-12-09 후속 SQL이 적용된 상태에서 이 파일만 실행하면 상태 조회 RPC가 남는다.
do $$
begin
  if to_regprocedure('public.get_seasonal_card_limit_status(text)') is not null then
    raise exception '[259 rollback] 2026-12-09 후속 SQL이 적용되어 있다. 2026-12-09-...-followup.rollback.sql을 먼저 실행한다';
  end if;
end;
$$;

drop trigger if exists seasonal_cards_limits on public.seasonal_cards;
drop function if exists public.enforce_seasonal_card_limits();

-- 테이블 단위 REVOKE는 컬럼 단위 INSERT(nickname, content, event_type, user_id)도 함께 회수한다.
revoke insert on public.seasonal_cards from anon, authenticated;
grant insert on public.seasonal_cards to anon, authenticated;

do $$
declare
  v_rel constant regclass := 'public.seasonal_cards'::regclass;
begin
  if not (has_table_privilege('anon', v_rel, 'INSERT')
          and has_table_privilege('authenticated', v_rel, 'INSERT')) then
    raise exception '[259 rollback] anon/authenticated 테이블 단위 INSERT 복구 실패';
  end if;

  if exists (
    select 1 from pg_attribute att, aclexplode(att.attacl) a
    where att.attrelid = v_rel and att.attnum > 0 and a.privilege_type = 'INSERT'
  ) then
    raise exception '[259 rollback] 컬럼 단위 INSERT 권한이 남아 있다';
  end if;

  if exists (select 1 from pg_trigger where tgrelid = v_rel and not tgisinternal)
     or to_regprocedure('public.enforce_seasonal_card_limits()') is not null then
    raise exception '[259 rollback] 트리거 또는 함수가 남아 있다';
  end if;
end;
$$;

commit;
