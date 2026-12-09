-- 이슈 #259: seasonal_cards 대량 등록 방지 - 사전/사후 점검 (읽기 전용)
--
-- 실행 시점: 적용 전, 적용 후, 롤백 후 각 1회. 결과를 troubleshooting 문서에 기록하고 비교한다.
-- 2026-12-08 적용 SQL과 2026-12-09 후속 SQL 모두에 쓴다 (12번 작성 간격, 17번 상태 조회 RPC, 18번 후속 SQL 전제 조건, 19번 정책 PERMISSIVE).
-- 대시보드 SQL 에디터는 마지막 결과만 보여 주므로 하나의 SELECT로 구성했다.
-- 데이터와 권한을 변경하지 않는다.

with t as (select 'public.seasonal_cards'::regclass as rel)
select item, value from (
  select '00 environment (version / database / current_user / session_user / role)' as item,
         format('%s / %s / %s / %s / %s', current_setting('server_version'), current_database(),
           current_user, session_user, current_setting('role')) as value

  union all
  select '01 owner / rls / force_rls',
         format('%s / %s / %s', c.relowner::regrole, c.relrowsecurity, c.relforcerowsecurity)
  from pg_class c, t where c.oid = t.rel

  union all
  select '02 current_user / owner bypassrls / current_user bypassrls',
         format('%s / %s / %s', current_user, o.rolbypassrls, u.rolbypassrls)
  from pg_class c, t, pg_roles o, pg_roles u
  where c.oid = t.rel and o.oid = c.relowner and u.rolname = current_user

  union all
  select '03 table acl (relacl)', coalesce(c.relacl::text, 'NULL')
  from pg_class c, t where c.oid = t.rel

  union all
  select '04 table INSERT grants (grantee by grantor, grantable)',
         coalesce(string_agg(format('%s by %s, grantable=%s',
           case when a.grantee = 0 then 'PUBLIC' else a.grantee::regrole::text end,
           a.grantor::regrole, a.is_grantable), E'\n'), 'none')
  from pg_class c, t, aclexplode(c.relacl) a
  where c.oid = t.rel and a.privilege_type = 'INSERT'

  union all
  select '05 explicit column INSERT grants (attacl)',
         coalesce(string_agg(format('%s: %s by %s',
           att.attname,
           case when a.grantee = 0 then 'PUBLIC' else a.grantee::regrole::text end,
           a.grantor::regrole), E'\n'), 'none')
  from pg_attribute att, t, aclexplode(att.attacl) a
  where att.attrelid = t.rel and att.attnum > 0 and not att.attisdropped
    and a.privilege_type = 'INSERT'

  union all
  select '06 columns (type / nullable / default / identity)',
         string_agg(format('%s %s nullable=%s default=%s identity=%s',
           a.attname, format_type(a.atttypid, a.atttypmod), not a.attnotnull,
           coalesce(pg_get_expr(d.adbin, d.adrelid), '-'),
           coalesce(nullif(a.attidentity::text, ''), '-')), E'\n' order by a.attnum)
  from t, pg_attribute a
  left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
  where a.attrelid = t.rel and a.attnum > 0 and not a.attisdropped

  union all
  select '07 id sequence (role: USAGE/UPDATE)',
         coalesce(s.seq, 'none') || coalesce(E'\n' || (
           select string_agg(format('%s: %s/%s', r,
             has_sequence_privilege(r, s.seq, 'USAGE'),
             has_sequence_privilege(r, s.seq, 'UPDATE')), E'\n')
           from unnest(array['anon', 'authenticated']) r), '')
  from (select pg_get_serial_sequence('public.seasonal_cards', 'id') as seq) s

  union all
  select '08 effective INSERT (role: table | per column)',
         string_agg(format('%s: table=%s | %s', r,
           has_table_privilege(r, t.rel, 'INSERT'),
           (select string_agg(format('%s=%s', a.attname,
                     has_column_privilege(r, t.rel, a.attnum, 'INSERT')), ' ' order by a.attnum)
            from pg_attribute a
            where a.attrelid = t.rel and a.attnum > 0 and not a.attisdropped)), E'\n')
  from t, unnest(array['anon', 'authenticated', 'service_role']) r

  union all
  select '09 role memberships (anon / authenticated)',
         coalesce(string_agg(format('%s member of %s', m.member::regrole, m.roleid::regrole), E'\n'), 'none')
  from pg_auth_members m
  where m.member in ('anon'::regrole, 'authenticated'::regrole)

  union all
  select '10 RLS policies',
         coalesce(string_agg(format('%s [%s] roles=%s using=%s check=%s',
           p.policyname, p.cmd, p.roles, coalesce(p.qual, '-'), coalesce(p.with_check, '-')),
           E'\n' order by p.policyname), 'none')
  from pg_policies p
  where p.schemaname = 'public' and p.tablename = 'seasonal_cards'

  union all
  select '11 user triggers',
         coalesce(string_agg(tg.tgname, ', '), 'none')
  from pg_trigger tg, t
  where tg.tgrelid = t.rel and not tg.tgisinternal

  union all
  select '12 limit function (definer / config / acl / rate interval / body md5)',
         coalesce((select format('%s definer=%s config=%s acl=%s interval=%s md5=%s',
                     p.oid::regprocedure, p.prosecdef, p.proconfig, coalesce(p.proacl::text, 'NULL'),
                     coalesce(substring(p.prosrc from $re$interval '(\d+ seconds)'$re$), '?'), md5(p.prosrc))
                   from pg_proc p
                   where p.oid = to_regprocedure('public.enforce_seasonal_card_limits()')), 'none')

  union all
  select '17 status rpc (definer / config / acl / body md5)',
         coalesce((select format('%s definer=%s config=%s acl=%s md5=%s',
                     p.oid::regprocedure, p.prosecdef, p.proconfig, coalesce(p.proacl::text, 'NULL'), md5(p.prosrc))
                   from pg_proc p
                   where p.oid = to_regprocedure('public.get_seasonal_card_limit_status(text)')), 'none')

  union all
  select '13 auth.role() / auth.uid()',
         format('%s / %s', to_regprocedure('auth.role()'), to_regprocedure('auth.uid()'))

  union all
  select '14 isolation (default / role settings)',
         format('%s / %s', current_setting('default_transaction_isolation'),
           coalesce((select string_agg(format('%s: %s', r.rolname, s.setconfig), '; ')
                     from pg_db_role_setting s join pg_roles r on r.oid = s.setrole
                     where r.rolname in ('authenticator', 'authenticated', 'anon')), 'none'))

  union all
  select '15 row counts (total / christmas / newyear)',
         (select format('%s / %s / %s', count(*),
            count(*) filter (where event_type = 'christmas'),
            count(*) filter (where event_type = 'newyear'))
          from public.seasonal_cards)

  -- 적용 SQL 0) 전제 조건과 같은 검사. 적용 전에는 모두 OK여야 한다.
  -- 롤백 SQL은 이 조건이 보장하는 상태(anon·authenticated 테이블 단위 INSERT, 컬럼 단위 INSERT 없음)로 복구한다.
  -- (적용 후에는 권한 관련 항목이 NG로 바뀌는 것이 정상이다)
  union all
  select '16 apply preconditions',
         string_agg(format('%s %s', case when v.ok then 'OK' else 'NG' end, v.name), E'\n' order by v.ord)
  from t, lateral (values
    (1, 'id: identity 또는 기본값',
      exists (select 1 from pg_attribute where attrelid = t.rel and attname = 'id'
                and (attidentity <> '' or atthasdef))),
    (2, 'created_at: 기본값이 있는 timestamptz',
      exists (select 1 from pg_attribute where attrelid = t.rel and attname = 'created_at'
                and atttypid = 'timestamptz'::regtype and atthasdef)),
    (3, 'auth.uid() 존재',
      to_regprocedure('auth.uid()') is not null),
    (4, 'current_user가 소유자(FORCE RLS 아님) 또는 BYPASSRLS',
      exists (select 1 from pg_class c join pg_roles u on u.rolname = current_user
              where c.oid = t.rel
                and (u.rolbypassrls or (c.relowner = u.oid and not c.relforcerowsecurity)))),
    (5, 'anon·authenticated 테이블 단위 INSERT 직접 보유 (grant option 없음)',
      (select count(distinct a.grantee) from pg_class c, aclexplode(c.relacl) a
       where c.oid = t.rel and a.privilege_type = 'INSERT' and not a.is_grantable
         and a.grantee in ('anon'::regrole, 'authenticated'::regrole)) = 2),
    (6, 'PUBLIC INSERT 없음, anon·authenticated grant option 없음',
      not exists (select 1 from pg_class c, aclexplode(c.relacl) a
                  where c.oid = t.rel and a.privilege_type = 'INSERT'
                    and (a.grantee = 0 or (a.is_grantable
                         and a.grantee in ('anon'::regrole, 'authenticated'::regrole))))),
    (7, 'INSERT grantor가 current_user (REVOKE·롤백 GRANT가 같은 grantor로 동작)',
      not exists (select 1 from pg_class c, aclexplode(c.relacl) a
                  where c.oid = t.rel and a.privilege_type = 'INSERT'
                    and a.grantee in ('anon'::regrole, 'authenticated'::regrole)
                    and a.grantor <> (select oid from pg_roles where rolname = current_user))),
    (8, '컬럼 단위 INSERT 권한 없음',
      not exists (select 1 from pg_attribute att, aclexplode(att.attacl) a
                  where att.attrelid = t.rel and att.attnum > 0 and a.privilege_type = 'INSERT')),
    (9, '사용자 정의 트리거 없음',
      not exists (select 1 from pg_trigger where tgrelid = t.rel and not tgisinternal)),
    (10, '제한 함수 미존재 (create function 충돌 없음)',
      to_regprocedure('public.enforce_seasonal_card_limits()') is null),
    (11, 'anon·authenticated가 INSERT 보유 역할을 상속하지 않음',
      not exists (select 1 from pg_auth_members m
                  where m.member in ('anon'::regrole, 'authenticated'::regrole)
                    and has_table_privilege(m.roleid, t.rel, 'INSERT'))),
    (12, 'service_role INSERT 보유 (적용 후에도 유지되어야 함)',
      has_table_privilege('service_role', t.rel, 'INSERT')),
    (13, 'RLS 활성화',
      (select relrowsecurity from pg_class where oid = t.rel)),
    (14, '기본 격리 수준 read committed',
      current_setting('default_transaction_isolation') = 'read committed'),
    (15, 'DB 전체·PostgREST 역할(authenticator, authenticated, anon)에 다른 격리 수준 설정 없음',
      not exists (select 1
                  from pg_db_role_setting s
                  cross join lateral unnest(s.setconfig) cfg
                  left join pg_roles r on r.oid = s.setrole
                  where s.setdatabase in (0, (select oid from pg_database where datname = current_database()))
                    and (s.setrole = 0 or r.rolname in ('authenticator', 'authenticated', 'anon'))
                    and lower(cfg) like 'default_transaction_isolation=%'
                    and lower(cfg) <> 'default_transaction_isolation=read committed'))
  ) v(ord, name, ok)

  -- 2026-12-09 후속 SQL 0) 전제 조건과 같은 검사. 후속 SQL 적용 전에는 모두 OK여야 한다.
  -- (적용 후에는 4번 본문 30초, 5번 RPC 미존재가 NG로 바뀌는 것이 정상이다)
  union all
  select '18 followup preconditions',
         string_agg(format('%s %s', case when v.ok then 'OK' else 'NG' end, v.name), E'\n' order by v.ord)
  from t, lateral (select to_regprocedure('public.enforce_seasonal_card_limits()') as fn) f, lateral (values
    (1, '제한 함수 존재 (2026-12-08 적용됨)', f.fn is not null),
    (2, '트리거 seasonal_cards_limits: BEFORE INSERT FOR EACH ROW, 활성, 제한 함수 호출',
      exists (select 1 from pg_trigger
              where tgrelid = t.rel and tgname = 'seasonal_cards_limits' and not tgisinternal
                and tgfoid = f.fn and tgtype = 7 and tgenabled = 'O')),
    (3, '제한 함수 SECURITY DEFINER, search_path="", current_user가 소유자(또는 멤버)',
      exists (select 1 from pg_proc p
              where p.oid = f.fn and p.prosecdef and 'search_path=""' = any (p.proconfig)
                and pg_has_role(current_user, p.proowner, 'MEMBER'))),
    (4, '제한 함수 본문이 2026-12-08 버전(30초)',
      exists (select 1 from pg_proc where oid = f.fn and position($q$interval '30 seconds'$q$ in prosrc) > 0)),
    (5, '상태 조회 RPC 미존재',
      to_regprocedure('public.get_seasonal_card_limit_status(text)') is null),
    (6, 'INSERT 권한이 2026-12-08 적용 후 상태 (anon 없음, authenticated는 4개 컬럼만)',
      not has_table_privilege('anon', t.rel, 'INSERT')
      and not has_table_privilege('authenticated', t.rel, 'INSERT')
      and not has_any_column_privilege('anon', t.rel, 'INSERT')
      and not exists (select 1 from pg_attribute
                      where attrelid = t.rel and attnum > 0 and not attisdropped
                        and has_column_privilege('authenticated', t.rel, attnum, 'INSERT')
                             <> (attname in ('nickname', 'content', 'event_type', 'user_id')))),
    (7, 'RLS 활성화',
      (select relrowsecurity from pg_class where oid = t.rel)),
    (8, 'authenticated 전체 행 읽기 (SELECT 권한, PERMISSIVE using true 정책, RESTRICTIVE SELECT 정책 없음)',
      has_table_privilege('authenticated', t.rel, 'SELECT')
      and exists (select 1 from pg_policies
                  where schemaname = 'public' and tablename = 'seasonal_cards'
                    and permissive = 'PERMISSIVE' and cmd in ('SELECT', 'ALL')
                    and roles && array['authenticated', 'public']::name[] and qual = 'true')
      and not exists (select 1 from pg_policies
                      where schemaname = 'public' and tablename = 'seasonal_cards'
                        and permissive = 'RESTRICTIVE' and cmd in ('SELECT', 'ALL')
                        and roles && array['authenticated', 'public']::name[])),
    (9, 'authenticated가 auth.uid() 실행 가능',
      has_function_privilege('authenticated', 'auth.uid()', 'EXECUTE')),
    (10, '기본 격리 수준 read committed',
      current_setting('default_transaction_isolation') = 'read committed'),
    (11, 'DB 전체·PostgREST 역할에 다른 격리 수준 설정 없음',
      not exists (select 1
                  from pg_db_role_setting s
                  cross join lateral unnest(s.setconfig) cfg
                  left join pg_roles r on r.oid = s.setrole
                  where s.setdatabase in (0, (select oid from pg_database where datname = current_database()))
                    and (s.setrole = 0 or r.rolname in ('authenticator', 'authenticated', 'anon'))
                    and lower(cfg) like 'default_transaction_isolation=%'
                    and lower(cfg) <> 'default_transaction_isolation=read committed'))
  ) v(ord, name, ok)

  union all
  select '19 RLS policy permissive / roles / cmd',
         coalesce(string_agg(format('%s: %s roles=%s cmd=%s', p.policyname, p.permissive, p.roles, p.cmd),
           E'\n' order by p.policyname), 'none')
  from pg_policies p
  where p.schemaname = 'public' and p.tablename = 'seasonal_cards'
) checks
order by item;
