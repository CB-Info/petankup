-- ============================================================================
-- delete_account_check.sql — vérification manuelle de la suppression d'un
-- compte et de l'effacement d'un nom (migration 20261228100000_delete_account).
--
-- HORS CI, comme les autres contrôles de ce dossier : à exécuter dans le SQL
-- Editor de Supabase Studio, ou avec psql sur une base locale. Encadré par
-- begin/rollback : aucune ligne ne reste en base. Une assertion fausse
-- interrompt le script.
--
-- Couvre :
--   cas 1 : un joueur supprime son compte
--   cas 2 : l'organisatrice supprime le sien
--   cas 3 : un tournoi sans organisateur ne se modifie plus
--   cas 4 : il disparaît avec le dernier compte relié
--   cas 5 : effacer un nom à la demande
--   cas 6 : droits
--
-- Décor : Olga organise quatre tournois. « Coupe » est terminée (Olga et Marc
-- contre Julie et Paul, qui n'a pas répondu). « Solo » est terminé, sans autre
-- compte qu'elle. « Brouillon » et « En cours » ne sont pas finis.
-- ============================================================================

begin;

create function pg_temp.assert_equal(p_actual text, p_expected text, p_label text)
returns void language plpgsql as $$
begin
  if p_actual is distinct from p_expected then
    raise exception '[%] attendu « % », obtenu « % »', p_label, p_expected, p_actual;
  end if;
end;
$$;

create function pg_temp.assert_blocked(p_sql text, p_expected text, p_label text)
returns void language plpgsql as $$
declare
  v_state text;
  v_message text;
begin
  begin
    execute p_sql;
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_message = message_text;
    if p_expected not in (v_state, v_message) then
      raise exception '[%] attendu « % », obtenu % « % »', p_label, p_expected, v_state, v_message;
    end if;
    return;
  end;
  raise exception '[%] PAS bloqué : la requête a réussi', p_label;
end;
$$;

create temp table person (name text primary key, id uuid not null);
insert into pg_temp.person values
  ('Olga',  'a8000000-0000-4000-8000-000000000001'),
  ('Marc',  'a8000000-0000-4000-8000-000000000002'),
  ('Julie', 'a8000000-0000-4000-8000-000000000003'),
  ('Paul',  'a8000000-0000-4000-8000-000000000004');
grant select on pg_temp.person to authenticated;

create function pg_temp.person_id(p_name text)
returns uuid language sql as $$
  select id from pg_temp.person where name = p_name;
$$;

create function pg_temp.act_as(p_name text)
returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', pg_temp.person_id(p_name), 'role', 'authenticated')::text, true);
  set local role authenticated;
end;
$$;

create function pg_temp.player(p_name text)
returns jsonb language sql as $$
  select jsonb_build_object('user_id', pg_temp.person_id(p_name), 'display_name', p_name);
$$;

-- Lectures de contrôle, sans les règles d'accès.
create function pg_temp.names_in_cup()
returns text language sql security definer as $$
  select string_agg(
           player.display_name || ':' || coalesce(person.name, '-'), ' '
           order by team.name, player.display_name)
    from public.team_players player
    join public.teams team on team.id = player.team_id
    left join pg_temp.person on person.id = player.user_id
   where player.tournament_id = 'b8000000-0000-4000-8000-000000000001';
$$;

create function pg_temp.tournaments_left()
returns text language sql security definer as $$
  select string_agg(t.name || ':' || coalesce(person.name, '-'), ' ' order by t.name)
    from public.tournaments t
    left join pg_temp.person on person.id = t.owner_id
   where t.id::text like 'b8000000-%';
$$;

create function pg_temp.results()
returns text language sql security definer as $$
  select string_agg(
           person.name || ' ' || result.wins || 'V rang ' || result.final_rank,
           ', ' order by person.name)
    from public.user_tournament_results result
    join pg_temp.person on person.id = result.user_id;
$$;

create function pg_temp.traces_of(p_name text)
returns text language sql security definer as $$
  select (
    (select count(*) from auth.users where id = pg_temp.person_id(p_name))
    + (select count(*) from public.profiles where id = pg_temp.person_id(p_name))
    + (select count(*) from public.user_stats where user_id = pg_temp.person_id(p_name))
    + (select count(*) from public.user_free_match_stats where user_id = pg_temp.person_id(p_name))
    + (select count(*) from public.tournament_members where user_id = pg_temp.person_id(p_name))
    + (select count(*) from public.tournament_invitations where user_id = pg_temp.person_id(p_name))
    + (select count(*) from public.free_match_invitations where user_id = pg_temp.person_id(p_name))
    + (select count(*) from auth.audit_log_entries
        where payload::text like '%' || pg_temp.person_id(p_name)::text || '%')
  )::text;
$$;

insert into auth.users (id, email, aud, role, created_at, updated_at)
select id, 'delete-' || row_number() over (order by id) || '@petankup.test',
       'authenticated', 'authenticated', now(), now()
  from pg_temp.person;
update public.profiles
   set display_name = person.name || ' suppr'
  from pg_temp.person
 where person.id = profiles.id;
insert into auth.audit_log_entries (instance_id, id, payload, created_at, ip_address)
select '00000000-0000-0000-0000-000000000000', gen_random_uuid(),
       json_build_object('action', 'login', 'actor_id', id, 'actor_username', name || '@petankup.test'),
       now(), ''
  from pg_temp.person;

select pg_temp.act_as('Olga');
insert into public.tournaments (id, owner_id, name, date) values
  ('b8000000-0000-4000-8000-000000000001', pg_temp.person_id('Olga'), 'Coupe', current_date),
  ('b8000000-0000-4000-8000-000000000002', pg_temp.person_id('Olga'), 'Solo', current_date),
  ('b8000000-0000-4000-8000-000000000003', pg_temp.person_id('Olga'), 'Brouillon', current_date),
  ('b8000000-0000-4000-8000-000000000004', pg_temp.person_id('Olga'), 'En cours', current_date);
select public.invite_tournament_member_by_display_name(
  'b8000000-0000-4000-8000-000000000001', name || ' suppr')
  from pg_temp.person where name <> 'Olga';

select public.create_team_with_players('b8000000-0000-4000-8000-000000000001', 'Rouge',
  jsonb_build_array(pg_temp.player('Olga'), pg_temp.player('Marc')));
select public.create_team_with_players('b8000000-0000-4000-8000-000000000001', 'Verte',
  jsonb_build_array(pg_temp.player('Julie'), pg_temp.player('Paul'),
                    '{"user_id": null, "display_name": "Bernard"}'::jsonb));
select public.create_team_with_players(tournament_id, team_name,
  case when team_name = 'Rouge' then jsonb_build_array(pg_temp.player('Olga'))
       else '[{"user_id": null, "display_name": "Bernard"}]' end)
  from (values ('b8000000-0000-4000-8000-000000000002'::uuid),
               ('b8000000-0000-4000-8000-000000000004'::uuid)) as started(tournament_id),
       (values ('Rouge'), ('Verte')) as team(team_name);

select public.start_tournament(t.id, jsonb_build_array(jsonb_build_object(
    'id', gen_random_uuid(),
    'team_a_id', (select id from public.teams where tournament_id = t.id and name = 'Rouge'),
    'team_b_id', (select id from public.teams where tournament_id = t.id and name = 'Verte'),
    'round_number', 1)))
  from public.tournaments t where t.name <> 'Brouillon' and t.owner_id = pg_temp.person_id('Olga');

select pg_temp.act_as('Marc');
select public.accept_tournament_invitation((public.get_my_invitations()->'tournaments'->0->>'id')::uuid);
select pg_temp.act_as('Julie');
select public.accept_tournament_invitation((public.get_my_invitations()->'tournaments'->0->>'id')::uuid);

select pg_temp.act_as('Olga');
update public.tournament_matches
   set score_a = 13, score_b = 5, status = 'completed', winner_id = team_a_id
 where tournament_id in ('b8000000-0000-4000-8000-000000000001', 'b8000000-0000-4000-8000-000000000002');
update public.tournaments set status = 'completed'
 where id in ('b8000000-0000-4000-8000-000000000001', 'b8000000-0000-4000-8000-000000000002');

create temp table free_match (id uuid);
insert into pg_temp.free_match
select public.create_free_match(null, 'private', 13, 8, jsonb_build_array(
  pg_temp.player('Olga') || '{"side": "A"}', pg_temp.player('Marc') || '{"side": "B"}'));

reset role;
select pg_temp.assert_equal(pg_temp.names_in_cup(),
  'Marc suppr:Marc Olga suppr:Olga Bernard:- Julie suppr:Julie Paul suppr:-', 'décor : noms');
select pg_temp.assert_equal(pg_temp.results(),
  'Julie 0V rang 2, Marc 1V rang 1, Olga 1V rang 1, Olga 1V rang 1', 'décor : résultats');

-- ----------------------------------------------------------------------------
-- Cas 1 : un joueur supprime son compte
-- ----------------------------------------------------------------------------

select pg_temp.act_as('Paul');
select public.delete_my_account();
select public.delete_my_account();
reset role;
select pg_temp.assert_equal(pg_temp.names_in_cup(),
  'Marc suppr:Marc Olga suppr:Olga Bernard:- Joueur supprimé:- Julie suppr:Julie',
  'cas 1 : un invité sans réponse n''est plus nommé');
select pg_temp.assert_equal(pg_temp.traces_of('Paul'), '0', 'cas 1 : plus rien sur Paul');

select pg_temp.act_as('Marc');
select public.delete_my_account();
reset role;
select pg_temp.assert_equal(pg_temp.names_in_cup(),
  'Joueur supprimé:- Olga suppr:Olga Bernard:- Joueur supprimé:- Julie suppr:Julie',
  'cas 1 : un joueur relié n''est plus nommé');
select pg_temp.assert_equal(pg_temp.traces_of('Marc'), '0', 'cas 1 : plus rien sur Marc');
select pg_temp.assert_equal(
  (select string_agg(display_name, ' ' order by side) from public.free_match_players
    where match_id = (select id from pg_temp.free_match)),
  'Olga suppr Joueur supprimé', 'cas 1 : match libre, invitation sans réponse');
select pg_temp.assert_equal(pg_temp.results(),
  'Julie 0V rang 2, Olga 1V rang 1, Olga 1V rang 1',
  'cas 1 : les résultats des autres ne bougent pas');
select pg_temp.assert_equal(pg_temp.tournaments_left(),
  'Brouillon:Olga Coupe:Olga En cours:Olga Solo:Olga', 'cas 1 : aucun tournoi touché');

-- ----------------------------------------------------------------------------
-- Cas 2 : l'organisatrice supprime son compte
-- ----------------------------------------------------------------------------

select pg_temp.act_as('Olga');
select public.delete_my_account();
reset role;
select pg_temp.assert_equal(pg_temp.tournaments_left(), 'Coupe:-',
  'cas 2 : seul reste le tournoi terminé où un compte est relié');
select pg_temp.assert_equal(pg_temp.results(), 'Julie 0V rang 2',
  'cas 2 : Julie garde son résultat');
select pg_temp.assert_equal(
  (select matches_played || ' ' || losses from public.user_stats
    where user_id = pg_temp.person_id('Julie')), '1 1', 'cas 2 : et ses statistiques');
select pg_temp.assert_equal(
  (select score_a || '-' || score_b from public.tournament_matches
    where tournament_id = 'b8000000-0000-4000-8000-000000000001'), '13-5', 'cas 2 : score gardé');
select pg_temp.assert_equal(pg_temp.traces_of('Olga'), '0', 'cas 2 : plus rien sur Olga');
select pg_temp.assert_equal(
  (select count(*) from public.free_matches where id = (select id from pg_temp.free_match))::text,
  '0', 'cas 2 : le match libre sans plus aucun compte disparaît');

select pg_temp.act_as('Julie');
select pg_temp.assert_equal(
  (select name || coalesce(owner_id::text, ' sans organisateur') from public.tournaments
    where id = 'b8000000-0000-4000-8000-000000000001'),
  'Coupe sans organisateur', 'cas 2 : Julie lit toujours ce tournoi privé');
select pg_temp.assert_equal(
  json_array_length(public.get_user_profile(pg_temp.person_id('Julie'), false)->'results')::text,
  '1', 'cas 2 : il reste dans son journal');

-- ----------------------------------------------------------------------------
-- Cas 3 : un tournoi sans organisateur ne se modifie plus
-- ----------------------------------------------------------------------------

update public.tournaments set name = 'Piratée', owner_id = pg_temp.person_id('Julie');
delete from public.tournaments;
select pg_temp.assert_equal((select string_agg(name, ' ') from public.tournaments
  where id = 'b8000000-0000-4000-8000-000000000001'), 'Coupe',
  'cas 3 : une joueuse ne le reprend ni ne le supprime');
reset role;
select pg_temp.assert_blocked($sql$
  update public.tournaments set status = 'in_progress' where id = 'b8000000-0000-4000-8000-000000000001' $sql$,
  '23514', 'cas 3 : pas de réouverture sans organisateur');
select pg_temp.assert_blocked($sql$
  update public.tournaments set owner_id = pg_temp.person_id('Julie')
   where id = 'b8000000-0000-4000-8000-000000000001' $sql$,
  'tournament_completed', 'cas 3 : pas de nouvel organisateur');

-- ----------------------------------------------------------------------------
-- Cas 5, avant le cas 4 qui supprime le décor : effacer un nom à la demande
-- ----------------------------------------------------------------------------

select pg_temp.assert_blocked($sql$
  select private.erase_player_name('b8000000-0000-4000-8000-000000000001', 'Julie suppr') $sql$,
  'player_not_found', 'cas 5 : un nom relié à un compte');
select pg_temp.assert_blocked($sql$
  select private.erase_player_name('b8000000-0000-4000-8000-000000000001', 'Joueur supprimé') $sql$,
  'several_players_found', 'cas 5 : deux fois le même nom');
select private.erase_player_name('b8000000-0000-4000-8000-000000000001', ' bernard ');
select pg_temp.assert_equal(pg_temp.names_in_cup(),
  'Joueur supprimé:- Joueur supprimé:- Joueur supprimé:- Joueur supprimé:- Julie suppr:Julie',
  'cas 5 : le nom écrit à la main est effacé, tournoi terminé compris');
select pg_temp.assert_equal(pg_temp.results(), 'Julie 0V rang 2', 'cas 5 : le classement ne bouge pas');

-- ----------------------------------------------------------------------------
-- Cas 4 : le dernier compte relié part
-- ----------------------------------------------------------------------------

savepoint before_last_player;
select pg_temp.act_as('Julie');
select public.leave_tournament('b8000000-0000-4000-8000-000000000001');
reset role;
select pg_temp.assert_equal(pg_temp.tournaments_left(), null, 'cas 4 : la dernière joueuse se retire');
select pg_temp.assert_equal(
  (select count(*) from public.user_stats where user_id = pg_temp.person_id('Julie'))::text, '0',
  'cas 4 : ses statistiques suivent');
rollback to savepoint before_last_player;
select pg_temp.act_as('Julie');
select public.delete_my_account();
reset role;
select pg_temp.assert_equal(pg_temp.tournaments_left(), null, 'cas 4 : ou supprime son compte');

-- ----------------------------------------------------------------------------
-- Cas 6 : droits
-- ----------------------------------------------------------------------------

select set_config('request.jwt.claims', '', true);
set local role authenticated;
select pg_temp.assert_blocked('select public.delete_my_account()', 'not_authenticated',
  'cas 6 : sans identité');
select pg_temp.assert_blocked($sql$
  select private.erase_player_name(gen_random_uuid(), 'x') $sql$, '42501',
  'cas 6 : effacer un nom est réservé à l''administrateur');
set local role anon;
select pg_temp.assert_blocked('select public.delete_my_account()', '42501', 'cas 6 : visiteur');
reset role;

rollback;

select 'delete_account_check : tous les cas passent' as result;
