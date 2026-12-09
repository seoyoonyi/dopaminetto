-- 이슈 #259: seasonal_cards 등록 제한 후속 변경 (PR #262 리뷰 반영) - 롤백
--
-- 2026-12-09 후속 SQL을 되돌려 2026-12-08 적용 직후 상태로 만든다.
--   - 상태 조회 RPC 제거
--   - 트리거 함수를 2026-12-08 본문(작성 간격 30초)으로 복구
-- 테이블 권한, RLS, 트리거 연결, 데이터(카드 행)는 바꾸지 않는다.
--
-- 롤백 순서
--   1. 이 파일 (2026-12-09 → 2026-12-08 적용 직후 상태)
--   2. 필요하면 2026-12-08-...-rate-limit.rollback.sql (→ 최초 상태)
--   2번을 먼저 실행하면 RPC가 남아 있어 거부된다.
-- 실행 후 ...precheck.sql의 12번(interval=30 seconds), 17번(none)을 확인한다.

begin;

set local lock_timeout = '5s';

-- 2026-12-08 트리거가 없으면 함수만 다시 만들어지므로 거부한다.
do $$
begin
  if not exists (
    select 1 from pg_trigger
    where tgrelid = 'public.seasonal_cards'::regclass and tgname = 'seasonal_cards_limits' and not tgisinternal
  ) then
    raise exception '[259 followup rollback] seasonal_cards_limits 트리거가 없다. 2026-12-08 적용 상태가 아니다';
  end if;
end;
$$;

drop function if exists public.get_seasonal_card_limit_status(text);

-- 2026-12-08 적용 SQL의 함수 본문 그대로 (작성 간격 30초)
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
    where user_id = v_uid and created_at > v_now - interval '30 seconds'
  ) then
    raise exception 'CARD_RATE_LIMIT';
  end if;

  new.created_at := v_now;
  return new;
end;
$$;

comment on function public.enforce_seasonal_card_limits() is
  '#259 seasonal_cards 등록 제한 (event_type당 5장, 30초 간격, 전체 3,000장). service_role/postgres/supabase_admin 외 모든 역할에 적용.';

do $$
declare
  v_rel constant regclass := 'public.seasonal_cards'::regclass;
  v_fn constant regprocedure := 'public.enforce_seasonal_card_limits()'::regprocedure;
begin
  if to_regprocedure('public.get_seasonal_card_limit_status(text)') is not null then
    raise exception '[259 followup rollback] 상태 조회 RPC가 남아 있다';
  end if;

  if not exists (
    select 1 from pg_trigger
    where tgrelid = v_rel and tgname = 'seasonal_cards_limits' and tgfoid = v_fn
      and tgtype = 7 and tgenabled = 'O'
  ) then
    raise exception '[259 followup rollback] 트리거 연결이 바뀌었다';
  end if;

  if not exists (
    select 1 from pg_proc
    where oid = v_fn and prosecdef
      and position($q$interval '30 seconds'$q$ in prosrc) > 0
  ) then
    raise exception '[259 followup rollback] 제한 함수가 2026-12-08 본문으로 복구되지 않았다';
  end if;

  if has_function_privilege('anon', v_fn, 'EXECUTE')
     or has_function_privilege('authenticated', v_fn, 'EXECUTE') then
    raise exception '[259 followup rollback] 제한 함수 EXECUTE 권한이 남아 있다';
  end if;
end;
$$;

commit;
