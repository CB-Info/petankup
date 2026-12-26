-- ============================================================================
-- final_phase_check.sql — vérification manuelle de la phase finale d'un
-- tournoi en poules (migration 20261226150000_final_phase).
--
-- HORS CI, comme les autres contrôles de ce dossier : à exécuter dans le SQL
-- Editor de Supabase Studio, ou avec psql sur une base locale. Encadré par
-- begin/rollback : aucune ligne ne reste en base. Une assertion fausse
-- interrompt le script.
--
-- Couvre :
--   cas 1 : tournois joués jusqu'au bout, comparés aux résultats écrits à la
--           main de tests/fixtures/pool-tournament-vectors.ts (12 équipes en
--           quarts et en demies, 7 équipes), plus 6 et 24 équipes
--   cas 2 : égalités du classement (résultat direct, boucle, tirage)
--   cas 3 : lancements refusés
--   cas 4 : corrections de score, annulation et relance
--   cas 5 : corrections d'un tour à l'autre
--   cas 6 : fin du tournoi, réouverture, suppression
--   cas 7 : chemins directs fermés au client
--   cas 8 : le championnat est inchangé
--
-- ⚠ Synchro manuelle avec pool-tournament-vectors.ts : un tournoi modifié là
-- doit l'être ici, et inversement.
--
-- Non couvert ici : les saisies simultanées, qui demandent deux connexions.
-- ============================================================================

begin;

-- Parité d'environnement (cf. start_pool_tournament_check.sql).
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

-- Exécute p_sql sous le rôle de l'application et exige un échec.
create function pg_temp.assert_blocked(
  p_sql text, p_expected_message text, p_label text, p_expected_sqlstate text default 'P0001'
)
returns void language plpgsql as $$
declare
  v_state text;
  v_message text;
begin
  begin
    set local role authenticated;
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

create function pg_temp.team(p_tournament_id uuid, p_name text)
returns uuid language sql as $$
  select id from public.teams where tournament_id = p_tournament_id and name = p_name;
$$;

-- Tournoi en poules lancé. p_pools : noms d'équipes, dans l'ordre du tirage.
create function pg_temp.start_pools(p_name text, p_pools jsonb, p_bracket_size integer)
returns uuid language plpgsql as $$
declare
  v_tournament_id uuid;
  v_pools jsonb;
  v_matches jsonb;
begin
  insert into public.tournaments (owner_id, name, date, format)
  values ('e2000000-0000-4000-8000-000000000001', p_name, current_date, 'pools')
  returning id into v_tournament_id;
  insert into public.teams (tournament_id, name)
  select v_tournament_id, team_name
    from jsonb_array_elements(p_pools) as pool(team_names)
    cross join lateral jsonb_array_elements_text(pool.team_names) as team_name;

  select jsonb_agg(team_ids order by pool_number) into v_pools
    from (
      select pool_number,
             jsonb_agg(pg_temp.team(v_tournament_id, team_name) order by position) as team_ids
        from jsonb_array_elements(p_pools) with ordinality as pool(team_names, pool_number)
        cross join lateral jsonb_array_elements_text(pool.team_names)
          with ordinality as team(team_name, position)
       group by pool_number
    ) as drawn_pool;
  select jsonb_agg(jsonb_build_object(
           'id', gen_random_uuid(), 'team_a_id', team_a.id,
           'team_b_id', team_b.id, 'round_number', 1)) into v_matches
    from jsonb_array_elements(v_pools) as pool(team_ids)
    cross join lateral jsonb_array_elements_text(pool.team_ids)
      with ordinality as team_a(id, position)
    join lateral jsonb_array_elements_text(pool.team_ids)
      with ordinality as team_b(id, position) on team_b.position > team_a.position;

  set local role authenticated;
  perform public.start_pool_tournament(v_tournament_id, v_pools, p_bracket_size, v_matches);
  reset role;
  return v_tournament_id;
end;
$$;

-- Victoire de p_winner sur p_loser, 13 à p_loser_score : la requête exacte de
-- l'application, à exécuter sous son rôle.
create function pg_temp.score_sql(
  p_tournament_id uuid, p_stage text, p_winner text, p_loser text, p_loser_score integer
)
returns text language sql as $$
  select format(
      'update public.tournament_matches set score_a = %s, score_b = %s, winner_id = %L, status = ''completed'' where id = %L',
      case when m.team_a_id = winner.id then 13 else p_loser_score end,
      case when m.team_a_id = winner.id then p_loser_score else 13 end,
      winner.id, m.id)
    from public.tournament_matches m,
         (select pg_temp.team(p_tournament_id, p_winner) as id) as winner,
         (select pg_temp.team(p_tournament_id, p_loser) as id) as loser
   where m.tournament_id = p_tournament_id
     and m.stage = p_stage::public.tournament_match_stage
     and ((m.team_a_id = winner.id and m.team_b_id = loser.id)
       or (m.team_a_id = loser.id and m.team_b_id = winner.id))
   order by m.teams_in_round
   limit 1;
$$;

create function pg_temp.score(
  p_tournament_id uuid, p_stage text, p_winner text, p_loser text, p_loser_score integer default 5
)
returns void language plpgsql as $$
declare
  v_sql text := pg_temp.score_sql(p_tournament_id, p_stage, p_winner, p_loser, p_loser_score);
  v_updated_count integer;
begin
  set local role authenticated;
  execute v_sql;
  get diagnostics v_updated_count = row_count;
  reset role;
  perform pg_temp.assert_equal(v_updated_count::text, '1', p_winner || ' bat ' || p_loser);
end;
$$;

-- Tous les matchs de poule : le plus petit nom gagne (A1 bat A2), la perdante
-- marque les points donnés pour sa poule.
create function pg_temp.play_pools(p_tournament_id uuid, variadic p_loser_scores integer[])
returns void language plpgsql as $$
declare
  v_match record;
begin
  for v_match in
    select least(team_a.name, team_b.name) as winner,
           greatest(team_a.name, team_b.name) as loser, m.pool_number
      from public.tournament_matches m
      join public.teams team_a on team_a.id = m.team_a_id
      join public.teams team_b on team_b.id = m.team_b_id
     where m.tournament_id = p_tournament_id and m.stage = 'pool'
  loop
    perform pg_temp.score(p_tournament_id, 'pool', v_match.winner, v_match.loser,
      p_loser_scores[v_match.pool_number]);
  end loop;
end;
$$;

create function pg_temp.order_after_pools(p_tournament_id uuid)
returns text language sql as $$
  select string_agg(te.name, ' ' order by ranked.overall_rank)
    from private.rank_teams_after_pools(p_tournament_id) as ranked
    join public.teams te on te.id = ranked.team_id;
$$;

-- p_pairs : [["A1", "B3"], …], de haut en bas du tableau.
create function pg_temp.first_round(p_tournament_id uuid, p_pairs jsonb)
returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object(
           'id', gen_random_uuid(),
           'team_a_id', pg_temp.team(p_tournament_id, pair.names->>0),
           'team_b_id', pg_temp.team(p_tournament_id, pair.names->>1),
           'bracket_position', position) order by position)
    from jsonb_array_elements(p_pairs) with ordinality as pair(names, position);
$$;

create function pg_temp.start_final_sql(p_tournament_id uuid, p_matches jsonb)
returns text language sql as $$
  select format('select public.start_final_phase(%L, %L)', p_tournament_id, p_matches);
$$;

create function pg_temp.start_final(p_tournament_id uuid, p_pairs jsonb)
returns void language plpgsql as $$
declare
  v_matches jsonb := pg_temp.first_round(p_tournament_id, p_pairs);
begin
  set local role authenticated;
  perform public.start_final_phase(p_tournament_id, v_matches);
  reset role;
end;
$$;

-- Un tour : « A1-B3 A2-C2 », et « (petite) » pour la petite finale.
create function pg_temp.round_of(p_tournament_id uuid, p_teams_in_round integer)
returns text language sql as $$
  select coalesce(string_agg(
           team_a.name || '-' || team_b.name
             || case when is_third_place_match then '(petite)' else '' end,
           ' ' order by is_third_place_match, bracket_position), 'aucun')
    from public.tournament_matches m
    join public.teams team_a on team_a.id = m.team_a_id
    join public.teams team_b on team_b.id = m.team_b_id
   where m.tournament_id = p_tournament_id and m.teams_in_round = p_teams_in_round;
$$;

create function pg_temp.set_status_sql(p_tournament_id uuid, p_status text)
returns text language sql as $$
  select format('update public.tournaments set status = %L where id = %L', p_status, p_tournament_id);
$$;

create function pg_temp.run_as_app(p_sql text)
returns void language plpgsql as $$
begin
  set local role authenticated;
  execute p_sql;
  reset role;
end;
$$;

-- ----------------------------------------------------------------------------
-- Fixtures
-- ----------------------------------------------------------------------------

insert into auth.users (id, email, aud, role, created_at, updated_at) values
  ('e2000000-0000-4000-8000-000000000001', 'final-owner@petankup.test', 'authenticated', 'authenticated', now(), now()),
  ('e2000000-0000-4000-8000-000000000002', 'final-other@petankup.test', 'authenticated', 'authenticated', now(), now());

select pg_temp.act_as('e2000000-0000-4000-8000-000000000001');

-- ----------------------------------------------------------------------------
-- Cas 1 — tournois complets.
-- ----------------------------------------------------------------------------

-- 1a : 12 équipes, quarts de finale.
do $$
declare
  t uuid := pg_temp.start_pools('final-check-quarts',
    '[["A3","A1","A4","A2"],["B2","B4","B1","B3"],["C4","C3","C2","C1"]]', 8);
begin
  perform pg_temp.play_pools(t, 5, 7, 9);
  perform pg_temp.assert_equal(pg_temp.order_after_pools(t),
    'A1 B1 C1 A2 B2 C2 C3 B3 A3 C4 B4 A4', 'cas 1a : après les poules');
  perform pg_temp.start_final(t, '[["A1","B3"],["A2","C2"],["B1","C3"],["C1","B2"]]');
  perform pg_temp.assert_equal(pg_temp.round_of(t, 8), 'A1-B3 A2-C2 B1-C3 C1-B2', 'cas 1a : quarts');

  perform pg_temp.score(t, 'final_phase', 'A1', 'B3');
  perform pg_temp.score(t, 'final_phase', 'C3', 'B1');
  perform pg_temp.assert_equal(pg_temp.round_of(t, 4), 'aucun',
    'cas 1a : deux gagnantes, mais pas voisines');
  perform pg_temp.score(t, 'final_phase', 'C1', 'B2');
  perform pg_temp.assert_equal(pg_temp.round_of(t, 4), 'C3-C1', 'cas 1a : une demie');
  perform pg_temp.score(t, 'final_phase', 'A2', 'C2');
  perform pg_temp.assert_equal(pg_temp.round_of(t, 4), 'A1-A2 C3-C1', 'cas 1a : demies');
  -- A1 et A2 se sont déjà rencontrées en poule.
  perform pg_temp.score(t, 'final_phase', 'A2', 'A1');
  perform pg_temp.assert_equal(pg_temp.round_of(t, 2), 'aucun', 'cas 1a : une seule demie jouée');
  perform pg_temp.score(t, 'final_phase', 'C1', 'C3');
  perform pg_temp.assert_equal(pg_temp.round_of(t, 2), 'A2-C1 A1-C3(petite)', 'cas 1a : finales');
  perform pg_temp.score(t, 'final_phase', 'A2', 'C1');
  perform pg_temp.score(t, 'final_phase', 'A1', 'C3');

  perform pg_temp.assert_equal(
    (select string_agg(round_label, ', ' order by round_label)
       from (select distinct teams_in_round || ' : manche ' || round_number as round_label
               from public.tournament_matches
              where tournament_id = t and stage = 'final_phase') as final_round),
    '2 : manche 3, 4 : manche 2, 8 : manche 1', 'cas 1a : numéros de manche');
  perform pg_temp.assert_equal(
    (select count(*)::text from public.tournament_matches where tournament_id = t),
    '26', 'cas 1a : 26 matchs au total');
  perform pg_temp.run_as_app(pg_temp.set_status_sql(t, 'completed'));
end;
$$;

-- 1b : 12 équipes, demi-finales.
do $$
declare
  t uuid := pg_temp.start_pools('final-check-demies',
    '[["A3","A1","A4","A2"],["B2","B4","B1","B3"],["C4","C3","C2","C1"]]', 4);
begin
  perform pg_temp.play_pools(t, 5, 7, 9);
  perform pg_temp.start_final(t, '[["A1","C1"],["B1","A2"]]');
  perform pg_temp.score(t, 'final_phase', 'A1', 'C1');
  perform pg_temp.score(t, 'final_phase', 'A2', 'B1');
  perform pg_temp.assert_equal(pg_temp.round_of(t, 2), 'A1-A2 C1-B1(petite)', 'cas 1b : finales');
end;
$$;

-- 1c : 7 équipes, poules de tailles différentes (moyennes par match).
do $$
declare
  t uuid := pg_temp.start_pools('final-check-sept',
    '[["A1","A2","A3","A4"],["B1","B2","B3"]]', 4);
begin
  perform pg_temp.play_pools(t, 6, 5);
  perform pg_temp.assert_equal(pg_temp.order_after_pools(t),
    'B1 A1 A2 B2 A3 B3 A4', 'cas 1c : après les poules');
  perform pg_temp.start_final(t, '[["B1","A2"],["A1","B2"]]');
  perform pg_temp.score(t, 'final_phase', 'B1', 'A2');
  perform pg_temp.score(t, 'final_phase', 'A1', 'B2');
  perform pg_temp.assert_equal(pg_temp.round_of(t, 2), 'B1-A1 A2-B2(petite)', 'cas 1c : finales');
end;
$$;

-- 1d : 6 équipes, le minimum. Scores égaux partout : le tirage départage.
do $$
declare
  t uuid := pg_temp.start_pools('final-check-six', '[["A1","A2","A3"],["B1","B2","B3"]]', 4);
begin
  perform pg_temp.play_pools(t, 5, 5);
  perform pg_temp.assert_equal(pg_temp.order_after_pools(t),
    'A1 B1 A2 B2 A3 B3', 'cas 1d : après les poules');
  perform pg_temp.start_final(t, '[["A1","B2"],["B1","A2"]]');
end;
$$;

-- 1e : 24 équipes, huitièmes de finale ; quatre tours s'enchaînent.
do $$
declare
  t uuid := pg_temp.start_pools('final-check-vingt-quatre',
    '[["A1","A2","A3","A4"],["B1","B2","B3","B4"],["C1","C2","C3","C4"],
      ["D1","D2","D3","D4"],["E1","E2","E3","E4"],["F1","F2","F3","F4"]]', 16);
  v_match record;
  v_teams_in_round integer;
begin
  perform pg_temp.play_pools(t, 5, 5, 5, 5, 5, 5);
  perform pg_temp.assert_equal(pg_temp.order_after_pools(t),
    'A1 B1 C1 D1 E1 F1 A2 B2 C2 D2 E2 F2 A3 B3 C3 D3 E3 F3 A4 B4 C4 D4 E4 F4',
    'cas 1e : après les poules');
  perform pg_temp.start_final(t, '[["A1","D3"],["B2","C2"],["D1","A3"],["E1","F2"],
                                   ["B1","C3"],["A2","D2"],["C1","B3"],["F1","E2"]]');
  -- L'équipe du haut gagne toujours.
  foreach v_teams_in_round in array array[16, 8, 4, 2]
  loop
    for v_match in
      select team_a.name as winner, team_b.name as loser
        from public.tournament_matches m
        join public.teams team_a on team_a.id = m.team_a_id
        join public.teams team_b on team_b.id = m.team_b_id
       where m.tournament_id = t and m.teams_in_round = v_teams_in_round
    loop
      perform pg_temp.score(t, 'final_phase', v_match.winner, v_match.loser);
    end loop;
  end loop;
  perform pg_temp.assert_equal(pg_temp.round_of(t, 8), 'A1-B2 D1-E1 B1-A2 C1-F1', 'cas 1e : quarts');
  perform pg_temp.assert_equal(pg_temp.round_of(t, 4), 'A1-D1 B1-C1', 'cas 1e : demies');
  perform pg_temp.assert_equal(pg_temp.round_of(t, 2), 'A1-B1 D1-C1(petite)', 'cas 1e : finales');
  perform pg_temp.run_as_app(pg_temp.set_status_sql(t, 'completed'));
end;
$$;

-- ----------------------------------------------------------------------------
-- Cas 2 — égalités dans une poule.
-- ----------------------------------------------------------------------------

do $$
declare
  t uuid := pg_temp.start_pools('final-check-egalites',
    '[["A3","A1","A2"],["B4","B1","B3","B2"]]', 4);
begin
  -- Poule A : A1 bat A2, A2 bat A3, A3 bat A1, tous 13-5. Égalité parfaite en
  -- boucle : l'ordre du tirage.
  perform pg_temp.score(t, 'pool', 'A1', 'A2');
  perform pg_temp.score(t, 'pool', 'A2', 'A3');
  perform pg_temp.score(t, 'pool', 'A3', 'A1');
  -- Poule B : B1 et B4 finissent à 2 victoires, +4 et 34 points marqués. B1 a
  -- battu B4 : elle passe devant, alors que le tirage place B4 avant.
  perform pg_temp.score(t, 'pool', 'B1', 'B4', 8);
  perform pg_temp.score(t, 'pool', 'B1', 'B2', 9);
  perform pg_temp.score(t, 'pool', 'B3', 'B1', 8);
  perform pg_temp.score(t, 'pool', 'B4', 'B2', 7);
  perform pg_temp.score(t, 'pool', 'B4', 'B3', 10);
  perform pg_temp.score(t, 'pool', 'B2', 'B3', 0);
  perform pg_temp.assert_equal(
    (select string_agg(te.name, ' ' order by pool_number, pool_rank)
       from private.rank_teams_after_pools(t) ranked
       join public.teams te on te.id = ranked.team_id),
    'A3 A1 A2 B1 B4 B2 B3', 'cas 2 : boucle au tirage, puis résultat direct');
end;
$$;

-- ----------------------------------------------------------------------------
-- Cas 3 — lancements refusés, puis cas 4 — correction, annulation, relance.
-- ----------------------------------------------------------------------------

do $$
declare
  t uuid := pg_temp.start_pools('final-check-refus',
    '[["A1","A2","A3","A4"],["B1","B2","B3","B4"]]', 4);
  v_good jsonb;
  v_championship_id uuid;
  v_draft_id uuid;
begin
  v_good := pg_temp.first_round(t, '[["A1","B2"],["B1","A2"]]');
  perform pg_temp.assert_blocked(pg_temp.start_final_sql(t, v_good),
    'pool_matches_not_completed', 'cas 3a : aucun score');
  perform pg_temp.play_pools(t, 5, 6);
  perform pg_temp.run_as_app(format(
    'update public.tournament_matches set score_a = null, score_b = null, winner_id = null, status = ''pending''
      where tournament_id = %L and team_a_id = %L and team_b_id = %L',
    t, pg_temp.team(t, 'A3'), pg_temp.team(t, 'A4')));
  perform pg_temp.assert_blocked(pg_temp.start_final_sql(t, v_good),
    'pool_matches_not_completed', 'cas 3b : un score manque');
  perform pg_temp.score(t, 'pool', 'A3', 'A4');

  perform pg_temp.act_as('e2000000-0000-4000-8000-000000000002');
  perform pg_temp.assert_blocked(pg_temp.start_final_sql(t, v_good), 'not_owner', 'cas 3c : autre utilisateur');
  perform set_config('request.jwt.claims', '{"role": "authenticated"}', true);
  perform pg_temp.assert_blocked(pg_temp.start_final_sql(t, v_good), 'not_authenticated', 'cas 3d : sans identité');
  perform pg_temp.act_as('e2000000-0000-4000-8000-000000000001');

  insert into public.tournaments (owner_id, name, date)
  values ('e2000000-0000-4000-8000-000000000001', 'final-check-championnat', current_date)
  returning id into v_championship_id;
  perform pg_temp.assert_blocked(pg_temp.start_final_sql(v_championship_id, v_good),
    'wrong_tournament_format', 'cas 3e : championnat');
  insert into public.tournaments (owner_id, name, date, format)
  values ('e2000000-0000-4000-8000-000000000001', 'final-check-brouillon', current_date, 'pools')
  returning id into v_draft_id;
  perform pg_temp.assert_blocked(pg_temp.start_final_sql(v_draft_id, v_good),
    'tournament_not_in_progress', 'cas 3f : brouillon');

  perform pg_temp.assert_blocked(pg_temp.start_final_sql(t, null), 'invalid_matches', 'cas 3g : lot absent');
  perform pg_temp.assert_blocked(pg_temp.start_final_sql(t, '{"a": 1}'), 'invalid_matches', 'cas 3h : pas une liste');
  perform pg_temp.assert_blocked(pg_temp.start_final_sql(t, v_good - 0), 'invalid_matches', 'cas 3i : affiche oubliée');
  perform pg_temp.assert_blocked(pg_temp.start_final_sql(t, v_good || v_good), 'invalid_matches', 'cas 3j : trop d''affiches');
  perform pg_temp.assert_blocked(
    pg_temp.start_final_sql(t, jsonb_set(v_good, '{1,bracket_position}', '1')),
    'invalid_matches', 'cas 3k : place en double');
  perform pg_temp.assert_blocked(
    pg_temp.start_final_sql(t, jsonb_set(v_good, '{1,bracket_position}', '3')),
    'invalid_matches', 'cas 3l : place hors du tableau');
  perform pg_temp.assert_blocked(
    pg_temp.start_final_sql(t, v_good #- '{1,bracket_position}'),
    'invalid_matches', 'cas 3m : place absente');
  perform pg_temp.assert_blocked(
    pg_temp.start_final_sql(t, pg_temp.first_round(t, '[["A1","B2"],["B1","A3"]]')),
    'wrong_qualified_teams', 'cas 3n : A3 à la place de A2');
  perform pg_temp.assert_blocked(
    pg_temp.start_final_sql(t, pg_temp.first_round(t, '[["A1","B2"],["B1","B2"]]')),
    'wrong_qualified_teams', 'cas 3o : B2 deux fois');
  perform pg_temp.assert_blocked(
    pg_temp.start_final_sql(t, pg_temp.first_round(t, '[["A1","A2"],["B1","B2"]]')),
    'same_pool_pairing', 'cas 3p : équipes de la même poule');
  perform pg_temp.assert_equal(pg_temp.round_of(t, 4), 'aucun', 'cas 3 : rien n''est resté');

  -- Cas 4.
  perform pg_temp.assert_blocked(format('select public.cancel_final_phase(%L)', t),
    'final_phase_not_started', 'cas 4a : rien à annuler');
  perform pg_temp.run_as_app(pg_temp.start_final_sql(t, v_good));
  perform pg_temp.assert_blocked(pg_temp.start_final_sql(t, v_good),
    'final_phase_already_started', 'cas 4b : lancer deux fois');
  perform pg_temp.assert_blocked(pg_temp.score_sql(t, 'pool', 'A3', 'A2', 11),
    'final_phase_already_started', 'cas 4c : score de poule verrouillé');
  perform pg_temp.score(t, 'pool', 'A2', 'A3', 5);  -- même score renvoyé : accepté

  perform pg_temp.act_as('e2000000-0000-4000-8000-000000000002');
  perform pg_temp.assert_blocked(format('select public.cancel_final_phase(%L)', t),
    'not_owner', 'cas 4d : annulation par un autre');
  perform pg_temp.act_as('e2000000-0000-4000-8000-000000000001');
  perform pg_temp.run_as_app(format('select public.cancel_final_phase(%L)', t));
  perform pg_temp.assert_equal(pg_temp.round_of(t, 4), 'aucun', 'cas 4e : annulée');
  perform pg_temp.assert_equal(
    (select count(*)::text from public.tournament_matches where tournament_id = t and status = 'completed'),
    '12', 'cas 4e : scores de poule gardés');

  -- A3 bat finalement A2 : les affiches d'avant la correction sont périmées.
  perform pg_temp.score(t, 'pool', 'A3', 'A2', 11);
  perform pg_temp.assert_blocked(pg_temp.start_final_sql(t, v_good),
    'wrong_qualified_teams', 'cas 4f : écran périmé');
  perform pg_temp.start_final(t, '[["A1","B2"],["B1","A3"]]');
  perform pg_temp.score(t, 'final_phase', 'A1', 'B2');
  perform pg_temp.assert_blocked(format('select public.cancel_final_phase(%L)', t),
    'final_phase_has_scores', 'cas 4g : annuler après un score');
end;
$$;

-- ----------------------------------------------------------------------------
-- Cas 5 et 6 — corrections d'un tour à l'autre, fin, réouverture, suppression.
-- ----------------------------------------------------------------------------

do $$
declare
  t uuid := pg_temp.start_pools('final-check-corrections',
    '[["A1","A2","A3","A4"],["B1","B2","B3","B4"]]', 4);
begin
  perform pg_temp.play_pools(t, 5, 6);
  perform pg_temp.assert_blocked(pg_temp.set_status_sql(t, 'completed'),
    'final_phase_not_completed', 'cas 6a : terminer après les poules');
  perform pg_temp.start_final(t, '[["A1","B2"],["B1","A2"]]');
  perform pg_temp.score(t, 'final_phase', 'A1', 'B2');
  perform pg_temp.score(t, 'final_phase', 'B1', 'A2');
  perform pg_temp.assert_equal(pg_temp.round_of(t, 2), 'A1-B1 B2-A2(petite)', 'cas 5a : finales');

  perform pg_temp.score(t, 'final_phase', 'B2', 'A1', 12);
  perform pg_temp.assert_equal(pg_temp.round_of(t, 2), 'B2-B1 A1-A2(petite)', 'cas 5b : vainqueur corrigé');
  perform pg_temp.score(t, 'final_phase', 'B2', 'A1', 3);
  perform pg_temp.assert_equal(pg_temp.round_of(t, 2), 'B2-B1 A1-A2(petite)', 'cas 5c : score corrigé, même vainqueur');
  perform pg_temp.run_as_app(format(
    'update public.tournament_matches set score_a = null, score_b = null, winner_id = null, status = ''pending''
      where tournament_id = %L and stage = ''final_phase'' and bracket_position = 1 and teams_in_round = 4', t));
  perform pg_temp.assert_equal(pg_temp.round_of(t, 2), 'aucun', 'cas 5d : score effacé');
  perform pg_temp.score(t, 'final_phase', 'A1', 'B2');

  -- La petite finale suffit à verrouiller les demies.
  perform pg_temp.score(t, 'final_phase', 'A2', 'B2');
  perform pg_temp.assert_blocked(pg_temp.score_sql(t, 'final_phase', 'A2', 'B1', 2),
    'next_match_has_score', 'cas 5e : demie verrouillée');
  perform pg_temp.assert_blocked(pg_temp.set_status_sql(t, 'completed'),
    'final_phase_not_completed', 'cas 6b : terminer sans la finale');
  perform pg_temp.score(t, 'final_phase', 'B2', 'A2');  -- dernier tour : corrigeable
  perform pg_temp.score(t, 'final_phase', 'A1', 'B1');

  perform pg_temp.run_as_app(pg_temp.set_status_sql(t, 'completed'));
  perform pg_temp.assert_equal((select status::text from public.tournaments where id = t),
    'completed', 'cas 6c : terminé');
  perform pg_temp.assert_blocked(format('select public.cancel_final_phase(%L)', t),
    'tournament_not_in_progress', 'cas 6d : annuler un tournoi terminé');

  perform pg_temp.run_as_app(pg_temp.set_status_sql(t, 'in_progress'));
  perform pg_temp.score(t, 'final_phase', 'B1', 'A1');
  perform pg_temp.run_as_app(pg_temp.set_status_sql(t, 'completed'));
  perform pg_temp.run_as_app(format('delete from public.tournaments where id = %L', t));
  perform pg_temp.assert_equal(
    (select count(*)::text from public.tournament_matches where tournament_id = t),
    '0', 'cas 6e : tournoi supprimé avec ses matchs');
end;
$$;

-- ----------------------------------------------------------------------------
-- Cas 7 — chemins directs, sous le rôle de l'application (propriétaire).
-- ----------------------------------------------------------------------------

do $$
declare
  t uuid := pg_temp.start_pools('final-check-direct', '[["A1","A2","A3"],["B1","B2","B3"]]', 4);
  v_final_match_id uuid;
  v_deleted_count integer;
begin
  perform pg_temp.play_pools(t, 5, 5);
  perform pg_temp.start_final(t, '[["A1","B2"],["B1","A2"]]');
  select id into v_final_match_id from public.tournament_matches
   where tournament_id = t and stage = 'final_phase' and bracket_position = 1;

  perform pg_temp.assert_blocked(
    format('update public.tournament_matches set team_b_id = %L where id = %L', pg_temp.team(t, 'B3'), v_final_match_id),
    'match_pairing_locked', 'cas 7a : changer une équipe');
  perform pg_temp.assert_blocked(
    format('update public.tournament_matches set round_number = 9 where id = %L', v_final_match_id),
    'match_pairing_locked', 'cas 7b : changer la manche');
  perform pg_temp.assert_blocked(
    format('update public.tournament_matches set bracket_position = 2 where id = %L', v_final_match_id),
    null, 'cas 7c : changer de place', '42501');
  perform pg_temp.assert_blocked(
    format('select * from private.rank_teams_after_pools(%L)', t),
    null, 'cas 7d : classement interne', '42501');
  perform pg_temp.assert_blocked(
    format('select private.insert_first_final_round(%L, 4, ''[]'')', t),
    null, 'cas 7e : sous-fonction', '42501');

  set local role authenticated;
  delete from public.tournament_matches where tournament_id = t;
  get diagnostics v_deleted_count = row_count;
  reset role;
  perform pg_temp.assert_equal(v_deleted_count::text, '0', 'cas 7f : supprimer des matchs');

  set local role anon;
  begin
    perform public.start_final_phase(t, '[]');
    raise exception 'cas 7g : anon n''est pas bloqué';
  exception when insufficient_privilege then null;
  end;
  reset role;
end;
$$;

-- ----------------------------------------------------------------------------
-- Cas 8 — championnat inchangé : scores libres, fin sans phase finale.
-- ----------------------------------------------------------------------------

do $$
declare
  t uuid;
  v_match_id uuid := gen_random_uuid();
begin
  insert into public.tournaments (owner_id, name, date)
  values ('e2000000-0000-4000-8000-000000000001', 'final-check-championnat-ok', current_date)
  returning id into t;
  insert into public.teams (tournament_id, name) values (t, 'A1'), (t, 'A2');
  perform pg_temp.run_as_app(format('select public.start_tournament(%L, %L)', t,
    jsonb_build_array(jsonb_build_object('id', v_match_id, 'team_a_id', pg_temp.team(t, 'A1'),
      'team_b_id', pg_temp.team(t, 'A2'), 'round_number', 1))));
  perform pg_temp.score(t, 'round_robin', 'A1', 'A2');
  perform pg_temp.score(t, 'round_robin', 'A2', 'A1');
  perform pg_temp.assert_equal(
    (select count(*)::text from public.tournament_matches where tournament_id = t),
    '1', 'cas 8a : aucun match ajouté');
  perform pg_temp.run_as_app(pg_temp.set_status_sql(t, 'completed'));
end;
$$;

select 'final_phase_check : tout est vert' as resultat;

rollback;
