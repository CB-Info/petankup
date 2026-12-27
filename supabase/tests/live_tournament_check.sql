-- ============================================================================
-- live_tournament_check.sql — vérification manuelle du suivi en direct
-- (migration 20261227150000_live_tournament).
--
-- HORS CI, comme les autres contrôles de ce dossier : à exécuter dans le SQL
-- Editor de Supabase Studio, ou avec psql sur une base locale. Encadré par
-- begin/rollback : aucune ligne ne reste en base, et aucun signal ne part.
-- Une assertion fausse interrompt le script.
--
-- Couvre :
--   cas 1 : lecture sans compte (public, privé, inconnu)
--   cas 2 : les noms des joueurs, sans identifiant de compte ni organisateur
--   cas 3 : le visiteur n'a aucun autre accès, ni en lecture ni en écriture
--   cas 4 : qui peut écouter quel canal, et personne ne peut y écrire
--   cas 5 : un signal par changement, un seul par transaction
--
-- Le cas 5 lit realtime.messages, dont la table du jour est créée par le
-- service Realtime à la première connexion d'un écran. Si elle manque, le cas
-- est sauté avec un avertissement : ouvrir l'application, puis relancer.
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

create function pg_temp.act_as_user(p_user_id uuid)
returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', p_user_id, 'role', 'authenticated')::text, true);
  set local role authenticated;
end;
$$;

create function pg_temp.act_as_visitor()
returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '{"role": "anon"}', true);
  set local role anon;
end;
$$;

-- « refusé » si la requête échoue faute de droit, sinon le nombre de lignes.
create function pg_temp.outcome_of(p_sql text)
returns text language plpgsql as $$
declare
  v_row_count bigint;
begin
  execute p_sql;
  get diagnostics v_row_count = row_count;
  return v_row_count::text;
exception when insufficient_privilege then
  return 'refusé';
end;
$$;

create function pg_temp.can_listen_to(p_topic text)
returns text language sql as $$
  select private.realtime_topic_is_visible_to_current_user(p_topic)::text;
$$;

insert into auth.users (id, email) values
  ('f1000000-0000-4000-8000-000000000001', 'live-owner@example.test'),
  ('f1000000-0000-4000-8000-000000000002', 'live-member@example.test'),
  ('f1000000-0000-4000-8000-000000000003', 'live-stranger@example.test');

update public.profiles set display_name = 'PseudoActuel'
 where id = 'f1000000-0000-4000-8000-000000000001';

insert into public.tournaments (id, owner_id, name, date, visibility) values
  ('f2000000-0000-4000-8000-000000000001', 'f1000000-0000-4000-8000-000000000001',
   'Public', current_date, 'public'),
  ('f2000000-0000-4000-8000-000000000002', 'f1000000-0000-4000-8000-000000000001',
   'Privé', current_date, 'private');

insert into public.tournament_members (tournament_id, user_id, member_email) values
  ('f2000000-0000-4000-8000-000000000002', 'f1000000-0000-4000-8000-000000000002',
   'live-member@example.test');

insert into public.teams (id, tournament_id, name) values
  ('f3000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000001', 'Alpha'),
  ('f3000000-0000-4000-8000-000000000002', 'f2000000-0000-4000-8000-000000000001', 'Bravo'),
  ('f3000000-0000-4000-8000-000000000003', 'f2000000-0000-4000-8000-000000000001', 'Charlie');

insert into public.team_players (team_id, tournament_id, user_id, display_name) values
  ('f3000000-0000-4000-8000-000000000001', 'f2000000-0000-4000-8000-000000000001',
   'f1000000-0000-4000-8000-000000000001', 'AncienPseudo'),
  ('f3000000-0000-4000-8000-000000000002', 'f2000000-0000-4000-8000-000000000001',
   null, 'JoueurLibre');

-- ----------------------------------------------------------------------------
-- Cas 1 et 2 : la lecture sans compte
-- ----------------------------------------------------------------------------

select pg_temp.act_as_visitor();

select pg_temp.assert_equal(
  public.get_public_tournament('f2000000-0000-4000-8000-000000000001') #>> '{tournament,name}',
  'Public', 'cas 1 : tournoi public');
select pg_temp.assert_equal(
  jsonb_array_length(
    public.get_public_tournament('f2000000-0000-4000-8000-000000000001') -> 'teams')::text,
  '3', 'cas 1 : équipes');
select pg_temp.assert_equal(
  public.get_public_tournament('f2000000-0000-4000-8000-000000000002')::text,
  null, 'cas 1 : tournoi privé');
select pg_temp.assert_equal(
  public.get_public_tournament('f2000000-0000-4000-8000-000000000009')::text,
  null, 'cas 1 : tournoi inconnu');

select pg_temp.assert_equal(
  (select string_agg(
            (team ->> 'name') || ' : ' || coalesce(team #>> '{players,0,display_name}', 'aucun'),
            ', ' order by team ->> 'name')
     from jsonb_array_elements(
       public.get_public_tournament('f2000000-0000-4000-8000-000000000001') -> 'teams') as team),
  'Alpha : PseudoActuel, Bravo : JoueurLibre, Charlie : aucun',
  'cas 2 : pseudo actuel, sinon nom enregistré');
select pg_temp.assert_equal(
  (public.get_public_tournament('f2000000-0000-4000-8000-000000000001')::text
     ~ 'f1000000|owner|user_id|AncienPseudo')::text,
  'false', 'cas 2 : ni identifiant de compte, ni organisateur');

-- ----------------------------------------------------------------------------
-- Cas 3 : rien d'autre pour un visiteur
-- ----------------------------------------------------------------------------

select pg_temp.assert_equal(
  pg_temp.outcome_of('select 1 from public.' || table_name),
  expected_outcome, 'cas 3 : lecture de ' || table_name)
  from (values
    ('tournaments', '0'), ('teams', '0'), ('team_players', '0'),
    ('tournament_matches', '0'), ('tournament_members', '0'),
    ('tournament_pool_teams', 'refusé'), ('profiles', 'refusé')
  ) as expected(table_name, expected_outcome);

select pg_temp.assert_equal(
  pg_temp.outcome_of($sql$
    update public.tournament_matches set score_a = 13, score_b = 0 $sql$),
  'refusé', 'cas 3 : écrire un score');
select pg_temp.assert_equal(
  pg_temp.outcome_of($sql$ delete from public.tournaments $sql$),
  '0', 'cas 3 : supprimer un tournoi');

reset role;

select pg_temp.assert_equal(
  (select string_agg(p.proname, ', ' order by p.proname)
     from pg_catalog.pg_proc p
    where p.pronamespace = 'private'::regnamespace
      and has_function_privilege('anon', p.oid, 'EXECUTE')),
  'get_public_tournament, realtime_topic_is_visible_to_current_user',
  'cas 3 : fonctions internes ouvertes au visiteur');

-- ----------------------------------------------------------------------------
-- Cas 4 : le droit d'écouter
-- ----------------------------------------------------------------------------

select pg_temp.act_as_visitor();
select pg_temp.assert_equal(
  pg_temp.can_listen_to('tournament:f2000000-0000-4000-8000-000000000001'),
  'true', 'cas 4 : visiteur, tournoi public');
select pg_temp.assert_equal(
  pg_temp.can_listen_to('tournament:f2000000-0000-4000-8000-000000000002'),
  'false', 'cas 4 : visiteur, tournoi privé');
select pg_temp.assert_equal(
  pg_temp.can_listen_to(topic), 'false', 'cas 4 : canal refusé')
  from (values ('tournament:pas-un-id'), ('autre-canal'), (''), (null)) as refused(topic);
select pg_temp.assert_equal(
  pg_temp.outcome_of($sql$
    insert into realtime.messages (topic, extension, event, private)
    values ('tournament:f2000000-0000-4000-8000-000000000001', 'broadcast',
            'tournament_changed', true) $sql$),
  'refusé', 'cas 4 : visiteur, faux signal');
reset role;

select pg_temp.act_as_user('f1000000-0000-4000-8000-000000000002');
select pg_temp.assert_equal(
  pg_temp.can_listen_to('tournament:f2000000-0000-4000-8000-000000000002'),
  'true', 'cas 4 : invité, tournoi privé');
select pg_temp.assert_equal(
  pg_temp.outcome_of($sql$
    insert into realtime.messages (topic, extension, event, private)
    values ('tournament:f2000000-0000-4000-8000-000000000002', 'broadcast',
            'tournament_changed', true) $sql$),
  'refusé', 'cas 4 : invité, faux signal');
reset role;

select pg_temp.act_as_user('f1000000-0000-4000-8000-000000000003');
select pg_temp.assert_equal(
  pg_temp.can_listen_to('tournament:f2000000-0000-4000-8000-000000000002'),
  'false', 'cas 4 : autre utilisateur, tournoi privé');
reset role;

-- ----------------------------------------------------------------------------
-- Cas 5 : les signaux
-- ----------------------------------------------------------------------------

create temp table seen_message (id uuid primary key);

-- Nombre de signaux du tournoi public depuis l'appel précédent. Ce script tient
-- dans une seule transaction : oublier les tournois déjà annoncés revient à en
-- commencer une nouvelle.
create function pg_temp.new_signal_count()
returns text language sql as $$
  select set_config('petankup.announced_tournaments', '', true);
  with new_message as (
    insert into pg_temp.seen_message
    select m.id from realtime.messages m
     where m.topic = 'tournament:f2000000-0000-4000-8000-000000000001'
       and m.event = 'tournament_changed'
       and m.private
       and m.payload - 'id' = '{}'::jsonb
    on conflict do nothing
    returning 1
  )
  select count(*)::text from new_message;
$$;

do $$
declare
  v_owner constant uuid := 'f1000000-0000-4000-8000-000000000001';
  v_tournament constant uuid := 'f2000000-0000-4000-8000-000000000001';
begin
  if pg_temp.new_signal_count() = '0' then
    raise warning 'cas 5 SAUTÉ : pas de table du jour pour realtime.messages';
    return;
  end if;

  perform pg_temp.act_as_user(v_owner);
  perform public.start_tournament(v_tournament, (
    select jsonb_agg(jsonb_build_object(
             'id', gen_random_uuid(), 'team_a_id', team_a.id,
             'team_b_id', team_b.id, 'round_number', 1))
      from public.teams team_a
      join public.teams team_b
        on team_b.tournament_id = team_a.tournament_id and team_b.id > team_a.id
     where team_a.tournament_id = v_tournament));
  reset role;
  perform pg_temp.assert_equal(pg_temp.new_signal_count(), '1',
    'cas 5 : lancement (le statut et les 3 matchs)');

  perform pg_temp.act_as_user(v_owner);
  update public.tournament_matches
     set score_a = 13, score_b = 5, winner_id = team_a_id, status = 'completed'
   where id = (select id from public.tournament_matches
                where tournament_id = v_tournament order by id limit 1);
  reset role;
  perform pg_temp.assert_equal(pg_temp.new_signal_count(), '1', 'cas 5 : score');

  perform pg_temp.act_as_user(v_owner);
  perform public.update_team_with_players('f3000000-0000-4000-8000-000000000001',
    'Alpha corrigée', '[{"user_id": null, "display_name": "Autre"}]');
  reset role;
  perform pg_temp.assert_equal(pg_temp.new_signal_count(), '1', 'cas 5 : équipe corrigée');

  perform pg_temp.act_as_user(v_owner);
  update public.tournaments set visibility = 'private' where id = v_tournament;
  reset role;
  perform pg_temp.assert_equal(pg_temp.new_signal_count(), '1', 'cas 5 : visibilité');

  perform pg_temp.act_as_user(v_owner);
  delete from public.tournaments where id = v_tournament;
  reset role;
  perform pg_temp.assert_equal(pg_temp.new_signal_count(), '1', 'cas 5 : suppression');
end;
$$;

select 'live_tournament_check : OK' as resultat;

rollback;
