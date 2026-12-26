-- ============================================================================
-- start_pool_tournament_check.sql — vérification manuelle du lancement d'un
-- tournoi en poules (migration 20261226120100_start_pool_tournament).
--
-- HORS CI, comme les autres contrôles de ce dossier : à exécuter dans le SQL
-- Editor de Supabase Studio, ou avec psql sur une base locale. Encadré par
-- begin/rollback : aucune ligne ne reste en base. Une assertion fausse
-- interrompt le script.
--
-- Couvre :
--   cas 1 : lancements réussis à 6, 7, 12 (deux formules) et 24 équipes
--   cas 2 : tirage et matchs fidèles au lot reçu
--   cas 3 : refus liés à l'appelant, au statut, au format, à l'effectif
--   cas 4 : tailles de tableau refusées
--   cas 5 : tirages refusés
--   cas 6 : matchs refusés
--   cas 7 : chemins directs fermés au client
--   cas 8 : visibilité du tirage
--   cas 9 : le championnat est inchangé
--   cas 10 : une seconde rencontre n'est permise qu'en phase finale
-- Après chaque refus, le brouillon doit être intact : ni statut, ni tirage,
-- ni match.
-- ============================================================================

begin;

-- Parité d'environnement (cf. start_tournament_check.sql). PAS de grant
-- insert / update sur tournaments ni tournament_matches : la migration pose
-- des droits par colonne, un grant de table les annulerait.
grant select, delete on public.tournaments, public.tournament_matches to authenticated;
grant select, insert, update, delete on public.teams, public.team_players to authenticated;

-- ----------------------------------------------------------------------------
-- Helpers (pg_temp : jetés en fin de session).
-- ----------------------------------------------------------------------------

create function pg_temp.assert_equal(p_actual text, p_expected text, p_label text)
returns void language plpgsql as $$
begin
  if p_actual is distinct from p_expected then
    raise exception '[%] attendu « % », obtenu « % »', p_label, p_expected, p_actual;
  end if;
end;
$$;

-- Exécute p_sql et exige un échec. Message null = non vérifié.
create function pg_temp.assert_blocked(
  p_sql text, p_expected_sqlstate text, p_expected_message text, p_label text
)
returns void language plpgsql as $$
declare
  v_state text;
  v_message text;
begin
  begin
    execute p_sql;
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_message = message_text;
    if v_state <> p_expected_sqlstate
       or (p_expected_message is not null and v_message <> p_expected_message) then
      raise exception '[%] attendu % « % », obtenu % « % »',
        p_label, p_expected_sqlstate, p_expected_message, v_state, v_message;
    end if;
    return;
  end;
  raise exception '[%] PAS bloqué : la requête a réussi', p_label;
end;
$$;

create function pg_temp.act_as(p_user_id uuid)
returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', p_user_id, 'role', 'authenticated')::text, true);
$$;

-- Brouillon du propriétaire, avec p_team_count équipes nommées E01, E02…
create function pg_temp.create_draft(
  p_name text, p_team_count integer, p_format public.tournament_format default 'pools'
)
returns uuid language plpgsql as $$
declare
  v_tournament_id uuid;
begin
  insert into public.tournaments (owner_id, name, date, format)
  values ('e1000000-0000-4000-8000-000000000001', p_name, current_date, p_format)
  returning id into v_tournament_id;
  insert into public.teams (tournament_id, name)
  select v_tournament_id, 'E' || lpad(team_number::text, 2, '0')
    from generate_series(1, p_team_count) as team_number;
  return v_tournament_id;
end;
$$;

-- Tirage valide : les équipes par nom décroissant (donc PAS l'ordre
-- d'insertion), découpées selon les tailles données.
create function pg_temp.pools_of(p_tournament_id uuid, variadic p_pool_sizes integer[])
returns jsonb language sql as $$
  with team_draw as (
    select id, row_number() over (order by name desc) as draw_position
      from public.teams where tournament_id = p_tournament_id
  ),
  pool_bounds as (
    select pool_number, pool_size,
           sum(pool_size) over (order by pool_number) as last_position
      from unnest(p_pool_sizes) with ordinality as pool(pool_size, pool_number)
  )
  select jsonb_agg(team_ids order by pool_number)
    from (
      select pool_number, jsonb_agg(team_draw.id order by draw_position) as team_ids
        from pool_bounds
        join team_draw
          on draw_position > last_position - pool_size and draw_position <= last_position
       group by pool_number
    ) as drawn_pool;
$$;

-- Toutes les paires de chaque poule.
create function pg_temp.matches_of(p_pools jsonb)
returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object(
           'id', gen_random_uuid(), 'team_a_id', team_a.id,
           'team_b_id', team_b.id, 'round_number', 1))
    from jsonb_array_elements(p_pools) as pool(team_ids)
    cross join lateral jsonb_array_elements_text(pool.team_ids)
      with ordinality as team_a(id, position)
    join lateral jsonb_array_elements_text(pool.team_ids)
      with ordinality as team_b(id, position) on team_b.position > team_a.position;
$$;

create function pg_temp.launch_sql(
  p_tournament_id uuid, p_pools jsonb, p_bracket_size integer, p_matches jsonb
)
returns text language sql as $$
  select format('select public.start_pool_tournament(%L, %L, %L, %L)',
                p_tournament_id, p_pools, p_bracket_size, p_matches);
$$;

-- « statut / taille du tableau / équipes tirées / matchs de poule ».
create function pg_temp.state_of(p_tournament_id uuid)
returns text language sql as $$
  select concat_ws(' / ', t.status, coalesce(t.final_bracket_size::text, '-'),
    (select count(*) from public.tournament_pool_teams where tournament_id = t.id),
    (select count(*) from public.tournament_matches
      where tournament_id = t.id and stage = 'pool'))
    from public.tournaments t where t.id = p_tournament_id;
$$;

-- Refus typé, sous le rôle de l'application, puis brouillon intact.
create function pg_temp.assert_launch_refused(
  p_tournament_id uuid, p_pools jsonb, p_bracket_size integer, p_matches jsonb,
  p_expected_code text, p_label text
)
returns void language plpgsql as $$
begin
  set local role authenticated;
  perform pg_temp.assert_blocked(
    pg_temp.launch_sql(p_tournament_id, p_pools, p_bracket_size, p_matches),
    'P0001', p_expected_code, p_label);
  reset role;
  perform pg_temp.assert_equal(
    pg_temp.state_of(p_tournament_id), 'draft / - / 0 / 0', p_label || ' : intact');
end;
$$;

-- ----------------------------------------------------------------------------
-- Fixtures
-- ----------------------------------------------------------------------------

insert into auth.users (id, email, aud, role, created_at, updated_at) values
  ('e1000000-0000-4000-8000-000000000001', 'pool-owner@petankup.test', 'authenticated', 'authenticated', now(), now()),
  ('e1000000-0000-4000-8000-000000000002', 'pool-other@petankup.test', 'authenticated', 'authenticated', now(), now());

select pg_temp.act_as('e1000000-0000-4000-8000-000000000001');

-- ----------------------------------------------------------------------------
-- Cas 1 et 2 — lancements réussis, sous le rôle de l'application.
-- ----------------------------------------------------------------------------

do $$
declare
  v_formula record;
  v_tournament_id uuid;
  v_pools jsonb;
  v_matches jsonb;
begin
  for v_formula in
    select * from (values
      (6,  array[3, 3],             4,  6),
      (7,  array[4, 3],             4,  9),
      (12, array[4, 4, 4],          8,  18),
      (12, array[4, 4, 4],          4,  18),
      (24, array[4, 4, 4, 4, 4, 4], 16, 36)
    ) as formula(team_count, pool_sizes, bracket_size, match_count)
  loop
    v_tournament_id := pg_temp.create_draft('pool-check-ok', v_formula.team_count);
    v_pools := pg_temp.pools_of(v_tournament_id, variadic v_formula.pool_sizes);
    v_matches := pg_temp.matches_of(v_pools);

    set local role authenticated;
    perform public.start_pool_tournament(
      v_tournament_id, v_pools, v_formula.bracket_size, v_matches);
    reset role;

    perform pg_temp.assert_equal(
      pg_temp.state_of(v_tournament_id),
      concat_ws(' / ', 'in_progress', v_formula.bracket_size,
                v_formula.team_count, v_formula.match_count),
      'cas 1 : ' || v_formula.team_count || ' équipes');

    perform pg_temp.assert_equal(
      (select jsonb_agg(team_ids order by pool_number)::text
         from (select pool_number, jsonb_agg(team_id order by draw_position) as team_ids
                 from public.tournament_pool_teams
                where tournament_id = v_tournament_id
                group by pool_number) as stored_pool),
      v_pools::text, 'cas 2 : tirage fidèle');

    perform pg_temp.assert_equal(
      (select count(*)::text
         from jsonb_array_elements(v_matches) as sent(match)
         join public.tournament_matches stored
           on stored.id = (sent.match->>'id')::uuid
          and stored.team_a_id = (sent.match->>'team_a_id')::uuid
          and stored.team_b_id = (sent.match->>'team_b_id')::uuid
          and stored.round_number = 1 and stored.status = 'pending'
          and stored.score_a is null and stored.winner_id is null
         join public.tournament_pool_teams pool_team
           on pool_team.team_id = stored.team_a_id
          and pool_team.pool_number = stored.pool_number),
      v_formula.match_count::text, 'cas 2 : matchs fidèles');
  end loop;
end;
$$;

-- ----------------------------------------------------------------------------
-- Cas 3 à 6 — refus.
-- ----------------------------------------------------------------------------

do $$
declare
  v_draft_id uuid := pg_temp.create_draft('pool-check-refus', 12);
  v_other_draft_id uuid := pg_temp.create_draft('pool-check-voisin', 6);
  v_five_teams_id uuid := pg_temp.create_draft('pool-check-cinq', 5);
  v_nine_teams_id uuid := pg_temp.create_draft('pool-check-neuf', 9);
  v_twenty_teams_id uuid := pg_temp.create_draft('pool-check-vingt', 20);
  v_championship_id uuid := pg_temp.create_draft('pool-check-championnat', 6, 'round_robin');
  v_pools jsonb := pg_temp.pools_of(v_draft_id, 4, 4, 4);
  v_matches jsonb := pg_temp.matches_of(v_pools);
  v_foreign_team_id text := pg_temp.pools_of(v_other_draft_id, 3, 3)->0->>0;
  v_twenty_pools jsonb := pg_temp.pools_of(v_twenty_teams_id, 4, 4, 4, 4, 4);
  v_nine_pools jsonb := pg_temp.pools_of(v_nine_teams_id, 3, 3, 3);
  v_bad_size integer;
  v_changed_pools jsonb;
begin
  -- Cas 3 : appelant, statut, format, effectif.
  perform pg_temp.act_as('e1000000-0000-4000-8000-000000000002');
  perform pg_temp.assert_launch_refused(v_draft_id, v_pools, 8, v_matches,
    'not_owner', 'cas 3a : autre utilisateur');
  perform set_config('request.jwt.claims', '{"role": "authenticated"}', true);
  perform pg_temp.assert_launch_refused(v_draft_id, v_pools, 8, v_matches,
    'not_authenticated', 'cas 3b : sans identité');
  perform pg_temp.act_as('e1000000-0000-4000-8000-000000000001');
  perform pg_temp.assert_blocked(
    pg_temp.launch_sql(gen_random_uuid(), v_pools, 8, v_matches),
    'P0001', 'not_owner', 'cas 3c : tournoi inexistant');
  perform pg_temp.assert_launch_refused(v_five_teams_id,
    pg_temp.pools_of(v_five_teams_id, 3, 2), 4, v_matches,
    'not_enough_teams', 'cas 3d : 5 équipes');
  perform pg_temp.assert_launch_refused(v_championship_id,
    pg_temp.pools_of(v_championship_id, 3, 3), 4, v_matches,
    'wrong_tournament_format', 'cas 3e : championnat');
  set local role anon;
  perform pg_temp.assert_blocked(
    pg_temp.launch_sql(v_draft_id, v_pools, 8, v_matches),
    '42501', null, 'cas 3f : anon');
  reset role;

  -- Cas 4 : tailles de tableau.
  foreach v_bad_size in array array[null, -4, 0, 1, 2, 6, 16]
  loop
    perform pg_temp.assert_launch_refused(v_draft_id, v_pools, v_bad_size, v_matches,
      'invalid_bracket_size', 'cas 4a : tableau de ' || coalesce(v_bad_size::text, 'null'));
  end loop;
  perform pg_temp.assert_launch_refused(v_twenty_teams_id, v_twenty_pools, 4,
    pg_temp.matches_of(v_twenty_pools),
    'invalid_bracket_size', 'cas 4b : 5 poules pour 4 places');
  perform pg_temp.assert_launch_refused(v_nine_teams_id, v_nine_pools, 8,
    pg_temp.matches_of(v_nine_pools),
    'invalid_bracket_size', 'cas 4c : 8 places pour 9 équipes');

  -- Cas 5 : tirages.
  perform pg_temp.assert_launch_refused(v_draft_id, null, 8, v_matches,
    'invalid_pools', 'cas 5a : tirage absent');
  perform pg_temp.assert_launch_refused(v_draft_id, '{"a": 1}', 8, v_matches,
    'invalid_pools', 'cas 5b : pas un tableau');
  perform pg_temp.assert_launch_refused(v_draft_id, '["x", "y", "z"]', 8, v_matches,
    'invalid_pools', 'cas 5c : poules qui ne sont pas des listes');
  perform pg_temp.assert_launch_refused(v_draft_id,
    jsonb_set(v_pools, '{0,0}', '"pas-un-uuid"'), 8, v_matches,
    'invalid_pools', 'cas 5d : identifiant mal formé');
  perform pg_temp.assert_launch_refused(v_draft_id,
    jsonb_set(v_pools, '{0,0}', 'null'), 8, v_matches,
    'invalid_pools', 'cas 5e : équipe vide');
  perform pg_temp.assert_launch_refused(v_draft_id,
    jsonb_set(v_pools, '{0,0}', v_pools->1->0), 8, v_matches,
    'invalid_pools', 'cas 5f : équipe dans deux poules');
  perform pg_temp.assert_launch_refused(v_draft_id,
    jsonb_set(v_pools, '{0,0}', to_jsonb(v_foreign_team_id)), 8, v_matches,
    'invalid_pools', 'cas 5g : équipe d''un autre tournoi');
  perform pg_temp.assert_launch_refused(v_draft_id, v_pools #- '{2,3}', 8, v_matches,
    'incomplete_pools', 'cas 5h : équipe oubliée');
  perform pg_temp.assert_launch_refused(v_draft_id, '[]', 8, v_matches,
    'incomplete_pools', 'cas 5i : tirage vide');
  v_changed_pools := pg_temp.pools_of(v_draft_id, 5, 4, 3);
  perform pg_temp.assert_launch_refused(v_draft_id, v_changed_pools, 8,
    pg_temp.matches_of(v_changed_pools),
    'invalid_pools', 'cas 5j : poule de 5');
  v_changed_pools := pg_temp.pools_of(v_draft_id, 3, 3, 3, 3);
  perform pg_temp.assert_launch_refused(v_draft_id, v_changed_pools, 8,
    pg_temp.matches_of(v_changed_pools),
    'invalid_pools', 'cas 5k : 4 poules de 3 au lieu de 3 poules de 4');

  -- Cas 6 : matchs.
  perform pg_temp.assert_launch_refused(v_draft_id, v_pools, 8, null,
    'invalid_matches', 'cas 6a : lot absent');
  perform pg_temp.assert_launch_refused(v_draft_id, v_pools, 8, v_matches - 0,
    'incomplete_matches', 'cas 6b : match oublié');
  perform pg_temp.assert_launch_refused(v_draft_id, v_pools, 8,
    jsonb_set(v_matches, '{17}',
      (v_matches->0) || jsonb_build_object('id', gen_random_uuid())),
    'invalid_matches', 'cas 6c : paire en double');
  perform pg_temp.assert_launch_refused(v_draft_id, v_pools, 8,
    jsonb_set(v_matches, '{17,team_b_id}',
      case when v_pools->0 @> jsonb_build_array(v_matches->17->'team_a_id')
           then v_pools->1->0 else v_pools->0->0 end),
    'invalid_matches', 'cas 6d : match entre deux poules');
  perform pg_temp.assert_launch_refused(v_draft_id, v_pools, 8,
    jsonb_set(v_matches, '{17,team_a_id}', to_jsonb(v_foreign_team_id)),
    'invalid_matches', 'cas 6e : équipe d''un autre tournoi');
  perform pg_temp.assert_launch_refused(v_draft_id, v_pools, 8,
    jsonb_set(v_matches, '{17,round_number}', '0'),
    'invalid_matches', 'cas 6f : manche 0');
  perform pg_temp.assert_launch_refused(v_draft_id, v_pools, 8, v_matches #- '{17,id}',
    'invalid_matches', 'cas 6g : id absent');
  perform pg_temp.assert_launch_refused(v_draft_id, v_pools, 8,
    jsonb_set(v_matches, '{17}', '"texte"'),
    'invalid_matches', 'cas 6h : élément qui n''est pas un match');

  -- Le même lot, intact, passe ; relancer ensuite est refusé.
  perform public.start_pool_tournament(v_draft_id, v_pools, 8, v_matches);
  perform pg_temp.assert_equal(pg_temp.state_of(v_draft_id),
    'in_progress / 8 / 12 / 18', 'cas 6i : lot intact');
  perform pg_temp.assert_blocked(
    pg_temp.launch_sql(v_draft_id, v_pools, 8, v_matches),
    'P0001', 'tournament_not_draft', 'cas 6j : déjà lancé');
end;
$$;

-- ----------------------------------------------------------------------------
-- Cas 7 — chemins directs, sous le rôle de l'application (propriétaire).
-- ----------------------------------------------------------------------------

do $$
declare
  v_draft_id uuid := pg_temp.create_draft('pool-check-direct', 6);
  v_started_id uuid;
  v_match_id uuid;
  v_updated_count integer;
begin
  select id into v_started_id from public.tournaments where name = 'pool-check-refus';
  select id into v_match_id from public.tournament_matches
   where tournament_id = v_started_id limit 1;

  set local role authenticated;

  perform pg_temp.assert_blocked(
    format('update public.tournaments set status = ''in_progress'' where id = %L', v_draft_id),
    '23514', null, 'cas 7a : lancer par UPDATE');
  perform pg_temp.assert_blocked(
    format('update public.tournaments set status = ''in_progress'', final_bracket_size = 4 where id = %L', v_draft_id),
    '42501', null, 'cas 7b : écrire la taille du tableau');
  perform pg_temp.assert_blocked(
    format('update public.tournaments set format = ''round_robin'' where id = %L', v_started_id),
    '23514', null, 'cas 7c : changer de format après le lancement');
  perform pg_temp.assert_blocked(
    format('insert into public.tournaments (owner_id, name, date, format, status) values (%L, ''x'', current_date, ''pools'', ''in_progress'')',
           'e1000000-0000-4000-8000-000000000001'),
    '23514', null, 'cas 7d : créer un tournoi en poules déjà lancé');
  perform pg_temp.assert_blocked(
    format('update public.tournament_matches set stage = ''final_phase'', pool_number = null where id = %L', v_match_id),
    '42501', null, 'cas 7e : changer la phase d''un match');
  perform pg_temp.assert_blocked(
    format('update public.tournament_pool_teams set pool_number = 1 where tournament_id = %L', v_started_id),
    '42501', null, 'cas 7f : modifier le tirage');
  perform pg_temp.assert_blocked(
    format('delete from public.tournament_pool_teams where tournament_id = %L', v_started_id),
    '42501', null, 'cas 7g : effacer le tirage');
  perform pg_temp.assert_blocked(
    format('select private.insert_tournament_pools(%L, ''[]'', 6)', v_draft_id),
    '42501', null, 'cas 7h : sous-fonction du tirage');
  perform pg_temp.assert_blocked(
    format('select private.insert_pool_matches(%L, ''[]'')', v_draft_id),
    '42501', null, 'cas 7i : sous-fonction des matchs');

  -- Ce que fait l'application aujourd'hui reste permis.
  update public.tournament_matches
     set score_a = 13, score_b = 7, winner_id = team_a_id, status = 'completed'
   where id = v_match_id;
  get diagnostics v_updated_count = row_count;
  perform pg_temp.assert_equal(v_updated_count::text, '1', 'cas 7j : saisir un score');
  update public.tournaments set visibility = 'public' where id = v_draft_id;
  get diagnostics v_updated_count = row_count;
  perform pg_temp.assert_equal(v_updated_count::text, '1', 'cas 7k : changer la visibilité');
  insert into public.tournaments
    (id, owner_id, name, date, location, description, format, status, visibility)
  values (gen_random_uuid(), 'e1000000-0000-4000-8000-000000000001', 'pool-check-creation',
          current_date, null, null, 'pools', 'draft', 'private');

  reset role;
end;
$$;

-- ----------------------------------------------------------------------------
-- Cas 8 — le tirage se lit comme le tournoi : caché d'un tiers tant qu'il est
-- privé, visible une fois public.
-- ----------------------------------------------------------------------------

do $$
declare
  v_started_id uuid;
  v_visible_count integer;
begin
  select id into v_started_id from public.tournaments where name = 'pool-check-refus';
  perform pg_temp.act_as('e1000000-0000-4000-8000-000000000002');

  set local role authenticated;
  select count(*) into v_visible_count from public.tournament_pool_teams where tournament_id = v_started_id;
  perform pg_temp.assert_equal(v_visible_count::text, '0', 'cas 8a : tournoi privé');
  reset role;

  update public.tournaments set visibility = 'public' where id = v_started_id;

  set local role authenticated;
  select count(*) into v_visible_count from public.tournament_pool_teams where tournament_id = v_started_id;
  perform pg_temp.assert_equal(v_visible_count::text, '12', 'cas 8b : tournoi public');
  reset role;

  perform pg_temp.act_as('e1000000-0000-4000-8000-000000000001');
end;
$$;

-- ----------------------------------------------------------------------------
-- Cas 9 et 10 — championnat inchangé ; seconde rencontre en phase finale.
-- ----------------------------------------------------------------------------

do $$
declare
  v_championship_id uuid := pg_temp.create_draft('pool-check-championnat-ok', 4, 'round_robin');
  v_pools_draft_id uuid := pg_temp.create_draft('pool-check-mauvaise-rpc', 6);
  v_all_teams jsonb := pg_temp.pools_of(v_championship_id, 4);
  v_six_teams jsonb := pg_temp.pools_of(v_pools_draft_id, 6);
  v_insert_rematch text;
begin
  set local role authenticated;
  perform public.start_tournament(v_championship_id, pg_temp.matches_of(v_all_teams));
  perform pg_temp.assert_blocked(
    format('select public.start_tournament(%L, %L)', v_pools_draft_id, pg_temp.matches_of(v_six_teams)),
    'P0001', 'wrong_tournament_format', 'cas 9a : poules lancées en championnat');
  reset role;

  perform pg_temp.assert_equal(
    (select string_agg(distinct concat_ws(' / ', stage, coalesce(pool_number::text, '-')), ', ')
       from public.tournament_matches where tournament_id = v_championship_id),
    'round_robin / -', 'cas 9b : phase des matchs de championnat');
  perform pg_temp.assert_equal(pg_temp.state_of(v_pools_draft_id),
    'draft / - / 0 / 0', 'cas 9c : brouillon intact');

  -- En postgres : le client ne crée un match de phase finale que par
  -- start_final_phase (cf. final_phase_check.sql).
  perform pg_temp.assert_blocked(
    format('insert into public.tournament_matches
        (tournament_id, team_a_id, team_b_id, round_number)
      select tournament_id, team_b_id, team_a_id, 4
        from public.tournament_matches where tournament_id = %L limit 1', v_championship_id),
    '23505', null, 'cas 10a : seconde rencontre en championnat');
  insert into public.tournament_matches
    (tournament_id, team_a_id, team_b_id, round_number, stage,
     teams_in_round, bracket_position, is_third_place_match)
  select tournament_id, team_b_id, team_a_id, 4, 'final_phase', 2, 1, false
    from public.tournament_matches where tournament_id = v_championship_id limit 1;
end;
$$;

select 'start_pool_tournament_check : tout est vert' as resultat;

rollback;
