-- 이슈 #259: seasonal_cards 등록 제한 후속 변경 (PR #262 리뷰 반영) - 적용
--
-- 변경
--   1. 작성 간격 30초 → 10초 (트리거 함수 본문의 간격 상수만 바꾼다)
--   2. 작성 가능 여부 조회 RPC public.get_seasonal_card_limit_status(text) 추가
-- 그대로 두는 것
--   테이블·컬럼 권한, RLS 정책, 트리거 연결, 관리 역할 예외(전체 상한 포함), 전역 잠금, clock_timestamp() 기준,
--   사용자별 이벤트당 5장, 전체 3,000장
--
-- 전제: 2026-12-08 적용 SQL이 적용된 상태 (작성 간격 30초)
-- 적용 순서
--   운영 DB: 이 파일만 실행한다. 2026-12-08 적용 SQL은 다시 실행하지 않는다.
--   새 환경: 2026-12-08 적용 SQL → 이 파일
-- 실행: 대시보드 SQL 에디터에서 postgres로 이 파일 전체를 한 번에 실행한다.
--       전제 조건이나 적용 후 검증이 실패하면 트랜잭션 전체가 롤백되어 아무것도 바뀌지 않는다.
-- 되돌리기: 2026-12-09-...-followup.rollback.sql (2026-12-08 적용 직후 상태로 복귀)
--           전부 되돌리려면 이어서 2026-12-08-...-rate-limit.rollback.sql

begin;

set local lock_timeout = '5s';

-- 0) 전제 조건: 2026-12-08 적용 직후 상태인지 확인한다 ------------------------
do $$
declare
  v_rel constant regclass := 'public.seasonal_cards'::regclass;
  v_fn constant regprocedure := to_regprocedure('public.enforce_seasonal_card_limits()');
begin
  if v_fn is null then
    raise exception '[259 followup] 제한 함수가 없다. 2026-12-08 적용 SQL을 먼저 실행한다';
  end if;

  -- tgtype 7 = ROW(1) + BEFORE(2) + INSERT(4), tgenabled O = 활성
  if not exists (
    select 1 from pg_trigger
    where tgrelid = v_rel and tgname = 'seasonal_cards_limits' and not tgisinternal
      and tgfoid = v_fn and tgtype = 7 and tgenabled = 'O'
  ) then
    raise exception '[259 followup] seasonal_cards_limits 트리거가 2026-12-08 적용 상태와 다르다';
  end if;

  if not exists (
    select 1 from pg_proc p
    where p.oid = v_fn
      and p.prosecdef
      and 'search_path=""' = any (p.proconfig)
      and pg_has_role(current_user, p.proowner, 'MEMBER')
  ) then
    raise exception '[259 followup] 제한 함수의 SECURITY DEFINER, search_path, 소유자(current_user=%)가 예상과 다르다', current_user;
  end if;

  -- 2026-12-08 본문(30초)을 교체하는지 확인한다. 이미 바뀐 본문을 덮어쓰지 않는다.
  if not exists (
    select 1 from pg_proc
    where oid = v_fn and position($q$interval '30 seconds'$q$ in prosrc) > 0
  ) then
    raise exception '[259 followup] 제한 함수 본문이 2026-12-08 버전(30초)이 아니다';
  end if;

  if to_regprocedure('public.get_seasonal_card_limit_status(text)') is not null then
    raise exception '[259 followup] 상태 조회 RPC가 이미 있다 (이미 적용됨)';
  end if;

  -- 권한이 2026-12-08 적용 후 상태와 같은지 확인한다.
  if has_table_privilege('anon', v_rel, 'INSERT')
     or has_table_privilege('authenticated', v_rel, 'INSERT')
     or has_any_column_privilege('anon', v_rel, 'INSERT') then
    raise exception '[259 followup] anon/authenticated INSERT 권한이 2026-12-08 적용 후 상태와 다르다';
  end if;

  if exists (
    select 1 from pg_attribute
    where attrelid = v_rel and attnum > 0 and not attisdropped
      and has_column_privilege('authenticated', v_rel, attnum, 'INSERT')
           <> (attname in ('nickname', 'content', 'event_type', 'user_id'))
  ) then
    raise exception '[259 followup] authenticated 컬럼 INSERT 권한이 허용 목록과 다르다';
  end if;

  if not (select relrowsecurity from pg_class where oid = v_rel) then
    raise exception '[259 followup] RLS가 비활성화되어 있다';
  end if;

  -- 상태 조회 RPC는 SECURITY INVOKER라 authenticated 권한과 RLS로 행을 센다.
  -- 트리거(소유자 권한, 전체 행)와 같은 개수를 보려면 authenticated가 모든 행을 읽을 수 있어야 한다.
  if not has_table_privilege('authenticated', v_rel, 'SELECT')
     or not exists (
       select 1 from pg_policies
       where schemaname = 'public' and tablename = 'seasonal_cards'
         and permissive = 'PERMISSIVE' and cmd in ('SELECT', 'ALL')
         and roles && array['authenticated', 'public']::name[]
         and qual = 'true'
     )
     or exists (
       select 1 from pg_policies
       where schemaname = 'public' and tablename = 'seasonal_cards'
         and permissive = 'RESTRICTIVE' and cmd in ('SELECT', 'ALL')
         and roles && array['authenticated', 'public']::name[]
     ) then
    raise exception '[259 followup] authenticated가 seasonal_cards 전체 행을 읽을 수 없다 (SELECT 권한 또는 정책 확인)';
  end if;

  if not has_function_privilege('authenticated', 'auth.uid()', 'EXECUTE') then
    raise exception '[259 followup] authenticated가 auth.uid()를 실행할 수 없다';
  end if;

  if current_setting('default_transaction_isolation') <> 'read committed' then
    raise exception '[259 followup] 기본 격리 수준이 read committed가 아니다 (%)', current_setting('default_transaction_isolation');
  end if;

  if exists (
    select 1
    from pg_db_role_setting s
    cross join lateral unnest(s.setconfig) cfg
    left join pg_roles r on r.oid = s.setrole
    where s.setdatabase in (0, (select oid from pg_database where datname = current_database()))
      and (s.setrole = 0 or r.rolname in ('authenticator', 'authenticated', 'anon'))
      and lower(cfg) like 'default_transaction_isolation=%'
      and lower(cfg) <> 'default_transaction_isolation=read committed'
  ) then
    raise exception '[259 followup] DB 또는 PostgREST 역할에 read committed가 아닌 기본 격리 수준 설정이 있다';
  end if;
end;
$$;

-- 1) 트리거 함수: 작성 간격 10초 ---------------------------------------------
-- 2026-12-08 본문과 같고, 간격 상수와 동기화 주석 한 줄만 다르다.
-- create or replace는 함수 OID를 유지하므로 트리거 연결과 EXECUTE 권한이 그대로 남는다.
create or replace function public.enforce_seasonal_card_limits()
returns trigger
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  -- 실제 요청 역할: PostgREST는 SET ROLE을 쓰고, SET ROLE이 없으면 'none'이라 session_user가 실제 역할이다.
  -- SECURITY DEFINER는 current_user만 바꾸고 두 값은 바꾸지 않는다. JWT claim 해석에 의존하지 않는다.
  v_role text := current_setting('role');
  v_uid uuid;
  v_now timestamptz;
begin
  if v_role = 'none' then
    v_role := session_user;
  end if;

  -- 허용 목록의 관리 역할만 제외한다 (service_role 키, 대시보드 SQL·Table Editor).
  -- authenticated와 예상하지 못한 역할은 모두 아래 제한을 거친다.
  if v_role in ('service_role', 'postgres', 'supabase_admin') then
    return new;
  end if;

  -- 아래 개수 조회는 잠금 이후 새 스냅샷으로 최신 커밋을 봐야 한다.
  -- READ COMMITTED + VOLATILE 함수에서만 조회마다 새 스냅샷을 쓰므로 다른 격리 수준은 거부한다.
  if current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'CARD_LIMIT_UNSUPPORTED_ISOLATION';
  end if;

  -- 사용자 식별이 안 되면 사용자별 제한을 걸 수 없으므로 거부한다.
  v_uid := auth.uid();
  if v_uid is null then
    raise exception 'CARD_LIMIT_NO_USER';
  end if;

  -- ponytail: 전역 잠금 하나로 모든 카드 INSERT를 직렬화한다 (동일·다른 사용자, 전체 상한 경쟁 조건 모두 방어).
  -- 초당 수십 건 이상 몰리면 사용자 단위 잠금 + 전역 카운터 행으로 교체한다.
  perform pg_advisory_xact_lock(hashtext('public.seasonal_cards:insert'));

  -- 잠금 대기가 끝난 시각. 간격 검사와 created_at에 같은 값을 써서 대기 시간만큼 간격이 줄지 않게 한다.
  v_now := clock_timestamp();

  -- 제한 조건·순서·상수(3000, 5, 10초)를 바꾸면 public.get_seasonal_card_limit_status()도 함께 바꾼다.
  if (select count(*) from public.seasonal_cards) >= 3000 then
    raise exception 'CARD_GLOBAL_LIMIT';
  end if;

  if (
    select count(*) from public.seasonal_cards
    where user_id = v_uid and event_type = new.event_type
  ) >= 5 then
    raise exception 'CARD_EVENT_LIMIT';
  end if;

  if exists (
    select 1 from public.seasonal_cards
    where user_id = v_uid and created_at > v_now - interval '10 seconds'
  ) then
    raise exception 'CARD_RATE_LIMIT';
  end if;

  new.created_at := v_now;
  return new;
end;
$$;

comment on function public.enforce_seasonal_card_limits() is
  '#259 seasonal_cards 등록 제한 (event_type당 5장, 10초 간격, 전체 3,000장). service_role/postgres/supabase_admin 외 모든 역할에 적용.';

-- 2) 작성 가능 여부 조회 RPC -------------------------------------------------
-- 안내용이다. 실제 제한은 트리거가 최종적으로 강제한다. 잠금을 잡지 않아 작성 요청을 기다리게 하지 않는다.
-- SECURITY INVOKER: 호출자(authenticated) 권한과 기존 RLS(SELECT using true)로 읽는다. 별도 권한 상승이 필요 없다.
-- 사용자는 auth.uid()로만 정한다. 클라이언트가 user_id를 넘길 수 없다.
create function public.get_seasonal_card_limit_status(p_event_type text)
returns table (reason text, retry_after_ms integer)
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  -- 남은 시간은 DB 시각으로 계산한다. 클라이언트 시계와 무관하다.
  v_now timestamptz := clock_timestamp();
  v_last timestamptz;
begin
  if v_uid is null then
    raise exception 'CARD_LIMIT_NO_USER';
  end if;

  -- 기존 INSERT RLS 정책의 event_type 허용 목록과 같다. null·빈 문자열·그 밖의 값은 거부한다.
  if p_event_type is null or p_event_type not in ('christmas', 'newyear') then
    raise exception 'CARD_LIMIT_INVALID_EVENT';
  end if;

  -- 트리거와 같은 조건·순서·상수(3000, 5, 10초). 트리거를 바꾸면 함께 바꾼다.
  if (select count(*) from public.seasonal_cards) >= 3000 then
    return query select 'CARD_GLOBAL_LIMIT'::text, null::integer;
    return;
  end if;

  if (
    select count(*) from public.seasonal_cards
    where user_id = v_uid and event_type = p_event_type
  ) >= 5 then
    return query select 'CARD_EVENT_LIMIT'::text, null::integer;
    return;
  end if;

  select max(created_at) into v_last
  from public.seasonal_cards
  where user_id = v_uid;

  if v_last > v_now - interval '10 seconds' then
    return query select
      'CARD_RATE_LIMIT'::text,
      ceil(extract(epoch from (v_last + interval '10 seconds' - v_now)) * 1000)::integer;
    return;
  end if;

  return query select null::text, null::integer;
end;
$$;

comment on function public.get_seasonal_card_limit_status(text) is
  '#259 현재 사용자의 카드 작성 가능 여부 (안내용, 실제 제한은 seasonal_cards_limits 트리거). reason이 null이면 작성 가능.';

-- 새 함수는 PUBLIC EXECUTE가 기본이고, Supabase 기본 권한은 anon에도 EXECUTE를 준다. authenticated만 남긴다.
revoke execute on function public.get_seasonal_card_limit_status(text) from public, anon;
grant execute on function public.get_seasonal_card_limit_status(text) to authenticated;

-- 3) 적용 후 검증: 실패하면 전체 롤백 -----------------------------------------
do $$
declare
  v_rel constant regclass := 'public.seasonal_cards'::regclass;
  v_fn constant regprocedure := 'public.enforce_seasonal_card_limits()'::regprocedure;
  v_rpc constant regprocedure := 'public.get_seasonal_card_limit_status(text)'::regprocedure;
begin
  if not exists (
    select 1 from pg_trigger
    where tgrelid = v_rel and tgname = 'seasonal_cards_limits' and tgfoid = v_fn
      and tgtype = 7 and tgenabled = 'O'
  ) then
    raise exception '[259 followup] 트리거 연결이 바뀌었다';
  end if;

  if not exists (
    select 1 from pg_proc
    where oid = v_fn and prosecdef
      and position($q$interval '10 seconds'$q$ in prosrc) > 0
      and position($q$interval '30 seconds'$q$ in prosrc) = 0
  ) then
    raise exception '[259 followup] 제한 함수 작성 간격이 10초가 아니다';
  end if;

  if has_function_privilege('anon', v_fn, 'EXECUTE')
     or has_function_privilege('authenticated', v_fn, 'EXECUTE') then
    raise exception '[259 followup] 제한 함수 EXECUTE 권한이 남아 있다';
  end if;

  if (select prosecdef from pg_proc where oid = v_rpc) then
    raise exception '[259 followup] 상태 조회 RPC가 SECURITY DEFINER다';
  end if;

  if not has_function_privilege('authenticated', v_rpc, 'EXECUTE')
     or has_function_privilege('anon', v_rpc, 'EXECUTE') then
    raise exception '[259 followup] 상태 조회 RPC EXECUTE 권한이 authenticated 전용이 아니다';
  end if;

  if has_table_privilege('anon', v_rel, 'INSERT')
     or has_table_privilege('authenticated', v_rel, 'INSERT')
     or has_any_column_privilege('anon', v_rel, 'INSERT')
     or exists (
       select 1 from pg_attribute
       where attrelid = v_rel and attnum > 0 and not attisdropped
         and has_column_privilege('authenticated', v_rel, attnum, 'INSERT')
              <> (attname in ('nickname', 'content', 'event_type', 'user_id'))
     ) then
    raise exception '[259 followup] INSERT 권한이 바뀌었다';
  end if;

  if not has_table_privilege('service_role', v_rel, 'INSERT') then
    raise exception '[259 followup] service_role INSERT 권한이 사라졌다';
  end if;

  if not (select relrowsecurity from pg_class where oid = v_rel) then
    raise exception '[259 followup] RLS가 비활성화되어 있다';
  end if;
end;
$$;

commit;
