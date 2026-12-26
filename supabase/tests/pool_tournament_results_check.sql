-- ============================================================================
-- pool_tournament_results_check.sql — vérification manuelle du rang final et
-- des statistiques d'un tournoi en poules (migration
-- 20261226180000_pool_tournament_results).
--
-- HORS CI, comme les autres contrôles de ce dossier : à exécuter dans le SQL
-- Editor de Supabase Studio, ou avec psql sur une base locale. Encadré par
-- begin/rollback : aucune ligne ne reste en base. Une assertion fausse
-- interrompt le script.
--
-- Passe par le vrai chemin : lancement, scores, « Terminer », puis lecture des
-- statistiques enregistrées. Chaque équipe a un joueur lié et un joueur libre.
--
-- Couvre :
--   cas 1 : les trois tournois écrits à la main de
--           tests/fixtures/pool-tournament-vectors.ts
--   cas 2 : bilan des joueurs, poules et phase finale comprises
--   cas 3 : réouverture, finale corrigée, nouvelle fin
--   cas 4 : fonction interne fermée au client
-- Le championnat est vérifié par ranking_fixtures_check.sql.
--
-- ⚠ Synchro manuelle avec pool-tournament-vectors.ts : un tournoi modifié là
-- doit l'être ici, et inversement.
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

create temp table player (team_name text primary key, user_id uuid not null default gen_random_uuid());
insert into pg_temp.player (team_name)
select pool_letter || team_number
  from unnest(array['A', 'B', 'C']) as pool_letter, generate_series(1, 4) as team_number;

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
  values ('e3000000-0000-4000-8000-000000000001', p_name, current_date, 'pools')
  returning id into v_tournament_id;
  insert into public.teams (tournament_id, name)
  select v_tournament_id, team_name
    from jsonb_array_elements(p_pools) as pool(team_names)
    cross join lateral jsonb_array_elements_text(pool.team_names) as team_name;

  -- Le joueur lié à une équipe porte son nom : le compte de A1 joue dans A1.
  insert into public.team_players (team_id, tournament_id, user_id, display_name)
  select te.id, v_tournament_id, player.user_id, te.name
    from public.teams te
    join pg_temp.player on player.team_name = te.name
   where te.tournament_id = v_tournament_id
  union all
  select te.id, v_tournament_id, null, 'Joueur libre'
    from public.teams te where te.tournament_id = v_tournament_id;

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

-- Équipes dans l'ordre du rang enregistré pour leur joueur lié.
create function pg_temp.final_order(p_tournament_id uuid)
returns text language sql as $$
  select string_agg(te.name, ' ' order by result.final_rank)
    from public.user_tournament_results result
    join public.teams te on te.id = result.team_id
   where result.tournament_id = p_tournament_id;
$$;

-- « rang victoires-défaites marqués-encaissés », puis « gagné » et « podium ».
create function pg_temp.result_of(p_tournament_id uuid, p_team text)
returns text language sql as $$
  select concat_ws(' ', final_rank, wins || '-' || losses, points_scored || '-' || points_conceded,
           case when is_winner then 'gagné' end, case when is_podium then 'podium' end)
    from public.user_tournament_results
   where tournament_id = p_tournament_id and team_id = pg_temp.team(p_tournament_id, p_team);
$$;

-- « tournois joués / gagnés / podiums / matchs joués » du joueur de l'équipe.
create function pg_temp.stats_of(p_team text)
returns text language sql as $$
  select concat_ws(' / ', tournaments_played, tournaments_won, podiums, matches_played)
    from public.user_stats join pg_temp.player using (user_id)
   where team_name = p_team;
$$;

-- ----------------------------------------------------------------------------
-- Fixtures
-- ----------------------------------------------------------------------------

insert into auth.users (id, email, aud, role, created_at, updated_at)
select user_id, lower(team_name) || '@petankup.test', 'authenticated', 'authenticated', now(), now()
  from pg_temp.player;

insert into auth.users (id, email, aud, role, created_at, updated_at) values
  ('e3000000-0000-4000-8000-000000000001', 'results-owner@petankup.test', 'authenticated', 'authenticated', now(), now()),
  ('e3000000-0000-4000-8000-000000000002', 'results-other@petankup.test', 'authenticated', 'authenticated', now(), now());

select pg_temp.act_as('e3000000-0000-4000-8000-000000000001');

-- ----------------------------------------------------------------------------
-- Cas 1 à 3.
-- ----------------------------------------------------------------------------

-- 1a : 12 équipes, quarts. A1, A2 et C1 ont toutes 5 victoires.
do $$
declare
  t uuid := pg_temp.start_pools('results-check-quarts',
    '[["A3","A1","A4","A2"],["B2","B4","B1","B3"],["C4","C3","C2","C1"]]', 8);
begin
  perform pg_temp.play_pools(t, 5, 7, 9);
  perform pg_temp.start_final(t, '[["A1","B3"],["A2","C2"],["B1","C3"],["C1","B2"]]');
  perform pg_temp.score(t, 'final_phase', 'A1', 'B3', 0);
  perform pg_temp.score(t, 'final_phase', 'A2', 'C2');
  perform pg_temp.score(t, 'final_phase', 'C3', 'B1');
  perform pg_temp.score(t, 'final_phase', 'C1', 'B2');
  perform pg_temp.score(t, 'final_phase', 'A2', 'A1', 12);
  perform pg_temp.score(t, 'final_phase', 'C1', 'C3');
  perform pg_temp.score(t, 'final_phase', 'A2', 'C1', 11);
  perform pg_temp.score(t, 'final_phase', 'A1', 'C3', 0);
  perform pg_temp.assert_equal(
    (select count(*)::text from public.user_tournament_results where tournament_id = t),
    '0', 'cas 1a : rien avant la fin');
  perform pg_temp.run_as_app(pg_temp.set_status_sql(t, 'completed'));
  perform pg_temp.assert_equal(pg_temp.final_order(t),
    'A2 C1 A1 C3 B1 B2 C2 B3 A3 C4 B4 A4', 'cas 1a : rang final');

  -- Cas 2 : A2 a perdu en poule contre A1 (5-13) et l'a battue en demie.
  perform pg_temp.assert_equal(pg_temp.result_of(t, 'A2'),
    '1 5-1 70-51 gagné podium', 'cas 2a : gagnante');
  perform pg_temp.assert_equal(pg_temp.result_of(t, 'A1'),
    '3 5-1 77-28 podium', 'cas 2b : gagnante de la petite finale');
  perform pg_temp.assert_equal(pg_temp.result_of(t, 'C3'),
    '4 2-4 49-66', 'cas 2c : quatrième, hors podium');
  perform pg_temp.assert_equal(pg_temp.result_of(t, 'A4'),
    '12 0-3 15-39', 'cas 2d : dernière, trois matchs de poule');
  perform pg_temp.assert_equal(
    (select count(*)::text from public.user_tournament_results where tournament_id = t),
    '12', 'cas 2e : un résultat par joueur lié, aucun pour les joueurs libres');
  perform pg_temp.assert_equal(pg_temp.stats_of('A2'), '1 / 1 / 1 / 6', 'cas 2f : statistiques');

  -- Cas 3 : la finale était inversée.
  perform pg_temp.run_as_app(pg_temp.set_status_sql(t, 'in_progress'));
  perform pg_temp.assert_equal(pg_temp.stats_of('A2'), null, 'cas 3a : statistiques retirées');
  perform pg_temp.score(t, 'final_phase', 'C1', 'A2', 11);
  perform pg_temp.run_as_app(pg_temp.set_status_sql(t, 'completed'));
  perform pg_temp.assert_equal(pg_temp.final_order(t),
    'C1 A2 A1 C3 B1 B2 C2 B3 A3 C4 B4 A4', 'cas 3b : rang corrigé');
  perform pg_temp.assert_equal(pg_temp.stats_of('A2'), '1 / 0 / 1 / 6', 'cas 3c : A2 n''a plus gagné');
  perform pg_temp.assert_equal(pg_temp.stats_of('C1'), '1 / 1 / 1 / 6', 'cas 3d : C1 a gagné');
end;
$$;

-- 1b : 12 équipes, demi-finales.
do $$
declare
  t uuid := pg_temp.start_pools('results-check-demies',
    '[["A3","A1","A4","A2"],["B2","B4","B1","B3"],["C4","C3","C2","C1"]]', 4);
begin
  perform pg_temp.play_pools(t, 5, 7, 9);
  perform pg_temp.start_final(t, '[["A1","C1"],["B1","A2"]]');
  perform pg_temp.score(t, 'final_phase', 'A1', 'C1');
  perform pg_temp.score(t, 'final_phase', 'A2', 'B1');
  perform pg_temp.score(t, 'final_phase', 'A1', 'A2');
  perform pg_temp.score(t, 'final_phase', 'C1', 'B1');
  perform pg_temp.run_as_app(pg_temp.set_status_sql(t, 'completed'));
  perform pg_temp.assert_equal(pg_temp.final_order(t),
    'A1 A2 C1 B1 B2 C2 C3 B3 A3 C4 B4 A4', 'cas 1b : rang final');
  -- Second tournoi du même joueur : les deux s'ajoutent.
  perform pg_temp.assert_equal(pg_temp.stats_of('A1'), '2 / 1 / 2 / 11', 'cas 2g : cumul');
end;
$$;

-- 1c : 7 équipes, poules de tailles différentes.
do $$
declare
  t uuid := pg_temp.start_pools('results-check-sept',
    '[["A1","A2","A3","A4"],["B1","B2","B3"]]', 4);
begin
  perform pg_temp.play_pools(t, 6, 5);
  perform pg_temp.start_final(t, '[["B1","A2"],["A1","B2"]]');
  perform pg_temp.score(t, 'final_phase', 'B1', 'A2');
  perform pg_temp.score(t, 'final_phase', 'A1', 'B2');
  perform pg_temp.score(t, 'final_phase', 'A1', 'B1');
  perform pg_temp.score(t, 'final_phase', 'A2', 'B2');
  perform pg_temp.run_as_app(pg_temp.set_status_sql(t, 'completed'));
  perform pg_temp.assert_equal(pg_temp.final_order(t), 'A1 B1 A2 B2 A3 B3 A4', 'cas 1c : rang final');
  perform pg_temp.assert_blocked(format('select * from private.rank_pool_tournament(%L)', t),
    null, 'cas 4 : fonction interne', '42501');
end;
$$;

select 'pool_tournament_results_check : tout est vert' as resultat;

rollback;
