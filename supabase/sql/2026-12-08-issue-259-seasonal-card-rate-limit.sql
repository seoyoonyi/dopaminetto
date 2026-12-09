-- 이슈 #259: seasonal_cards 대량 등록 방지 - 적용
--
-- 정책
--   - 사용자(auth.uid())별 event_type당 최대 5장
--   - 사용자별 작성 간격 30초 (event_type 무관)
--   - 테이블 전체 3,000장 (event_type 무관)
--   - anon·authenticated의 id, created_at 직접 지정 금지 (컬럼 단위 INSERT 권한)
--   - 제한 대상 INSERT의 created_at은 잠금 획득 직후 clock_timestamp()로 기록한다 (간격 검사와 같은 값)
--   - 관리 역할(service_role, postgres, supabase_admin)만 제외하고 그 밖의 모든 역할에 적용한다.
--   - 기존 RLS 정책은 변경하지 않는다.
--
-- 실행
--   1. ...precheck.sql 결과를 기록한다 (롤백 비교 기준).
--   2. 대시보드 SQL 에디터에서 테이블 소유자 역할(postgres)로 이 파일 전체를 한 번에 실행한다.
--   3. 전제 조건이나 적용 후 검증이 하나라도 실패하면 예외가 발생하고,
--      트랜잭션 전체가 롤백되어 아무것도 변경되지 않는다.
--
-- 되돌리기: ...rollback.sql
--
-- 이력
--   2026-12-08  운영 DB 적용 (커밋 d17ce19 버전, 작성 간격 30초)
--   2026-12-09  PR #262 리뷰 반영: 0) 전제 조건만 보강했다. 1)~3) 적용 내용은 그대로다.
--               작성 간격 10초와 상태 조회 RPC는 2026-12-09-...-followup.sql에서 적용한다.
--
-- 주의: 이미 적용된 DB(운영 DB 포함)에서 다시 실행하지 않는다.
--       다시 실행해도 0) 전제 조건(기존 트리거, 기존 함수)에서 거부되어 아무것도 바뀌지 않는다.
-- 새 환경 적용 순서: 이 파일 → 2026-12-09-...-followup.sql

begin;

set local lock_timeout = '5s';

-- 0) 전제 조건: 하나라도 다르면 적용하지 않는다 ------------------------------
do $$
declare
  v_rel constant regclass := 'public.seasonal_cards'::regclass;
begin
  -- 컬럼 INSERT 권한을 막은 뒤 id는 DB 기본값으로만 채워진다.
  if not exists (
    select 1 from pg_attribute
    where attrelid = v_rel and attname = 'id'
      and (attidentity <> '' or atthasdef)
  ) then
    raise exception '[259] id에 identity 또는 기본값이 없다';
  end if;

  -- 트리거가 clock_timestamp()(timestamptz)를 그대로 기록하고, 관리 경로는 기본값을 쓴다.
  if not exists (
    select 1 from pg_attribute
    where attrelid = v_rel and attname = 'created_at'
      and atttypid = 'timestamptz'::regtype and atthasdef
  ) then
    raise exception '[259] created_at이 기본값이 있는 timestamptz가 아니다';
  end if;

  if to_regprocedure('auth.uid()') is null then
    raise exception '[259] auth.uid()가 없다';
  end if;

  -- SECURITY DEFINER 함수 소유자(current_user)가 RLS 영향 없이 전체 행을 세야 한다.
  if not exists (
    select 1
    from pg_class c
    join pg_roles u on u.rolname = current_user
    where c.oid = v_rel
      and (u.rolbypassrls or (c.relowner = u.oid and not c.relforcerowsecurity))
  ) then
    raise exception '[259] current_user(%)가 테이블 소유자가 아니거나 RLS를 우회할 수 없다', current_user;
  end if;

  -- 롤백 SQL이 정확히 복구할 수 있는 시작 상태인지 확인한다.
  --   anon·authenticated: 테이블 단위 INSERT 직접 보유, grant option 없음
  --   PUBLIC: INSERT 없음
  --   컬럼 단위 INSERT 권한: 없음
  if (
    select count(distinct a.grantee)
    from pg_class c, aclexplode(c.relacl) a
    where c.oid = v_rel and a.privilege_type = 'INSERT' and not a.is_grantable
      and a.grantee in ('anon'::regrole, 'authenticated'::regrole)
  ) <> 2 then
    raise exception '[259] anon/authenticated의 테이블 단위 INSERT 권한이 예상과 다르다';
  end if;

  if exists (
    select 1 from pg_class c, aclexplode(c.relacl) a
    where c.oid = v_rel and a.privilege_type = 'INSERT'
      and (a.grantee = 0 or (a.is_grantable and a.grantee in ('anon'::regrole, 'authenticated'::regrole)))
  ) then
    raise exception '[259] PUBLIC INSERT 또는 grant option이 있는 INSERT 권한이 있다';
  end if;

  if exists (
    select 1 from pg_attribute att, aclexplode(att.attacl) a
    where att.attrelid = v_rel and att.attnum > 0 and a.privilege_type = 'INSERT'
  ) then
    raise exception '[259] 컬럼 단위 INSERT 권한이 이미 있다';
  end if;

  -- REVOKE는 실행 역할이 부여한 권한만 회수한다. grantor가 다르면 회수와 롤백 복구가 어긋난다.
  if exists (
    select 1 from pg_class c, aclexplode(c.relacl) a
    where c.oid = v_rel and a.privilege_type = 'INSERT'
      and a.grantee in ('anon'::regrole, 'authenticated'::regrole)
      and a.grantor <> (select oid from pg_roles where rolname = current_user)
  ) then
    raise exception '[259] anon/authenticated INSERT 권한의 grantor가 current_user(%)가 아니다', current_user;
  end if;

  if exists (select 1 from pg_trigger where tgrelid = v_rel and not tgisinternal) then
    raise exception '[259] 기존 사용자 정의 트리거가 있다';
  end if;

  if to_regprocedure('public.enforce_seasonal_card_limits()') is not null then
    raise exception '[259] 제한 함수가 이미 있다 (이미 적용된 DB에서는 이 파일을 다시 실행하지 않는다)';
  end if;

  -- 상속받은 INSERT 권한은 직접 REVOKE로 회수되지 않는다.
  if exists (
    select 1 from pg_auth_members m
    where m.member in ('anon'::regrole, 'authenticated'::regrole)
      and has_table_privilege(m.roleid, v_rel, 'INSERT')
  ) then
    raise exception '[259] anon/authenticated가 INSERT 권한이 있는 역할을 상속한다';
  end if;

  if not has_table_privilege('service_role', v_rel, 'INSERT') then
    raise exception '[259] service_role에 INSERT 권한이 없다';
  end if;

  if not (select relrowsecurity from pg_class where oid = v_rel) then
    raise exception '[259] RLS가 비활성화되어 있다';
  end if;

  -- 트리거는 READ COMMITTED가 아닌 요청을 거부한다. 기본값이 다르면 모든 작성 요청이 거부된다.
  if current_setting('default_transaction_isolation') <> 'read committed' then
    raise exception '[259] 기본 격리 수준이 read committed가 아니다 (%)', current_setting('default_transaction_isolation');
  end if;

  -- SQL 에디터 세션 값만으로는 PostgREST 연결(authenticator)과 요청 역할의 설정을 알 수 없다.
  -- 현재 DB 전체와 PostgREST 관련 역할에 다른 격리 수준 기본값이 있는지 확인한다.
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
    raise exception '[259] DB 또는 PostgREST 역할에 read committed가 아닌 기본 격리 수준 설정이 있다';
  end if;
end;
$$;

-- 1) id·created_at 직접 지정 차단 --------------------------------------------
-- 테이블 단위 REVOKE는 같은 종류의 컬럼 단위 권한도 함께 회수한다.
revoke insert on public.seasonal_cards from anon, authenticated;
grant insert (nickname, content, event_type, user_id) on public.seasonal_cards to authenticated;

-- 2) 등록 제한 트리거 함수 ----------------------------------------------------
create function public.enforce_seasonal_card_limits()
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

-- 트리거 실행에는 INSERT 사용자의 EXECUTE 권한이 필요 없다. 직접 호출과 RPC 노출만 막는다.
revoke execute on function public.enforce_seasonal_card_limits() from public, anon, authenticated;

create trigger seasonal_cards_limits
before insert on public.seasonal_cards
for each row execute function public.enforce_seasonal_card_limits();

-- 3) 적용 후 검증: 실패하면 전체 롤백 -----------------------------------------
do $$
declare
  v_rel constant regclass := 'public.seasonal_cards'::regclass;
begin
  -- 실효 권한 기준 검사: 역할 상속과 PUBLIC 권한까지 반영된다.
  if has_table_privilege('anon', v_rel, 'INSERT')
     or has_table_privilege('authenticated', v_rel, 'INSERT') then
    raise exception '[259] anon/authenticated에 테이블 단위 INSERT가 남아 있다 (다른 grantor 또는 상속 권한 확인)';
  end if;

  if has_any_column_privilege('anon', v_rel, 'INSERT') then
    raise exception '[259] anon에 컬럼 INSERT 권한이 남아 있다';
  end if;

  if exists (
    select 1 from pg_attribute
    where attrelid = v_rel and attnum > 0 and not attisdropped
      and has_column_privilege('authenticated', v_rel, attnum, 'INSERT')
           <> (attname in ('nickname', 'content', 'event_type', 'user_id'))
  ) then
    raise exception '[259] authenticated 컬럼 INSERT 권한이 허용 목록과 다르다';
  end if;

  if not has_table_privilege('service_role', v_rel, 'INSERT') then
    raise exception '[259] service_role INSERT 권한이 사라졌다';
  end if;

  if has_function_privilege('anon', 'public.enforce_seasonal_card_limits()', 'EXECUTE')
     or has_function_privilege('authenticated', 'public.enforce_seasonal_card_limits()', 'EXECUTE') then
    raise exception '[259] 제한 함수 EXECUTE 권한이 남아 있다';
  end if;

  if not (select relrowsecurity from pg_class where oid = v_rel) then
    raise exception '[259] RLS가 비활성화되어 있다';
  end if;
end;
$$;

commit;
