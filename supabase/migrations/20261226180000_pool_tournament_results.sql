-- ============================================================================
-- 20261226180000_pool_tournament_results
-- Pétankup — rang final et statistiques d'un tournoi en poules (ticket 4 sur
-- six, dernier côté base).
--
-- Source : docs/spec_poules_phase_finale.md, §2.7, §2.8 et §4 (points 1 et 8).
--
-- Contenu :
--   Bloc 1 : private.rank_pool_tournament — rang final, même règle que
--            computeFinalRanking (app/utils/final-phase.ts).
--   Bloc 2 : private.materialize_tournament_results prend ce rang pour un
--            tournoi en poules.
--
-- Victoires, défaites et points comptent tous les matchs, poules et phase
-- finale : le calcul existant le fait déjà, il ne regarde pas la phase.
--
-- Ce qui ne change pas : le classement d'un championnat et les statistiques
-- déjà enregistrées. Aucun recalcul n'est lancé ici.
--
-- Idempotence : create or replace, droits rejouables. Rejouée deux fois sans
-- erreur.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Bloc 1 : rang final (spec §2.7)
-- 1 et 2 : la finale ; 3 et 4 : la petite finale ; ensuite les perdantes, de
-- celles qui sont allées le plus loin aux non qualifiées ; à tour égal, le
-- classement à l'issue des poules.
--
-- Miroir de computeFinalRanking : toute modification se fait des deux côtés.
-- N'a de sens que si la finale et la petite finale ont un vainqueur, ce que la
-- garde tournaments_pool_completion_guard impose avant toute matérialisation.
-- ----------------------------------------------------------------------------

create or replace function private.rank_pool_tournament(p_tournament_id uuid)
returns table (team_id uuid, final_rank integer)
language sql
stable
set search_path = ''
as $$
  with final_phase_result as (
    select ranked_team.team_id,
           ranked_team.overall_rank as rank_after_pools,
           -- Plus ce nombre est petit, plus l'équipe est allée loin.
           min(m.teams_in_round) as last_round_reached,
           bool_or(m.teams_in_round = 2 and m.is_third_place_match) as played_third_place_match,
           bool_or(m.teams_in_round = 2 and m.winner_id = ranked_team.team_id) as won_last_match
      from private.rank_teams_after_pools(p_tournament_id) as ranked_team
      left join public.tournament_matches m
        on m.tournament_id = p_tournament_id
       and m.stage = 'final_phase'
       and ranked_team.team_id in (m.team_a_id, m.team_b_id)
     group by ranked_team.team_id, ranked_team.overall_rank
  )
  select result.team_id,
         row_number() over (
           order by result.last_round_reached nulls last,
                    -- Sans effet hors du dernier tour : faux pour toutes.
                    result.played_third_place_match,
                    result.won_last_match desc,
                    result.rank_after_pools
         )::integer
    from final_phase_result result;
$$;

revoke all on function private.rank_pool_tournament(uuid) from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- Bloc 2 : private.materialize_tournament_results
-- Corps de 20260827120000 réémis en entier. Trois ajouts : le format du
-- tournoi, la table final_ranking, et le rang lu dans cette table. En-tête
-- identique, droits préservés par le replace.
-- ----------------------------------------------------------------------------

create or replace function private.materialize_tournament_results(
  p_tournament_id uuid,
  p_completed_at timestamptz
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_affected_user uuid;
  v_format public.tournament_format;
begin
  select t.format into v_format
    from public.tournaments t
   where t.id = p_tournament_id;

  -- Wipe propre des lignes existantes pour ce tournoi. Garantit
  -- l'idempotence d'un re-call.
  delete from public.user_tournament_results
   where tournament_id = p_tournament_id;

  -- Matérialisation : agrégats par équipe → ranking fidèle → 1 ligne
  -- par (team_player.user_id non-null) avec les stats de son équipe.
  insert into public.user_tournament_results (
    user_id, tournament_id, team_id,
    wins, losses, points_scored, points_conceded,
    final_rank, is_winner, is_podium,
    tournament_completed_at
  )
  with team_agg as (
    -- Agrégats par équipe : victoires, défaites, points marqués/encaissés.
    -- LEFT JOIN : une équipe sans match completed donne (0, 0, 0, 0).
    select
      tm.id as team_id,
      coalesce(count(*) filter (where mt.winner_id = tm.id), 0)::int as wins,
      coalesce(
        count(*) filter (
          where mt.winner_id is not null and mt.winner_id <> tm.id
        ), 0
      )::int as losses,
      coalesce(sum(case
        when mt.team_a_id = tm.id then mt.score_a
        when mt.team_b_id = tm.id then mt.score_b
        else 0
      end), 0)::int as points_for,
      coalesce(sum(case
        when mt.team_a_id = tm.id then mt.score_b
        when mt.team_b_id = tm.id then mt.score_a
        else 0
      end), 0)::int as points_against
    from public.teams tm
    left join public.tournament_matches mt
      on mt.tournament_id = tm.tournament_id
     and mt.status = 'completed'
     and (mt.team_a_id = tm.id or mt.team_b_id = tm.id)
    where tm.tournament_id = p_tournament_id
    group by tm.id
  ),
  scalar_grouped as (
    -- dense_rank sur les 3 scalaires : équipes ayant des scalaires
    -- strictement identiques partagent leur scalar_rank → groupe d'égalité.
    select
      team_id, wins, losses, points_for, points_against,
      (points_for - points_against) as point_diff,
      dense_rank() over (
        order by wins desc, (points_for - points_against) desc, points_for desc
      ) as scalar_rank
    from team_agg
  ),
  head_to_head as (
    -- Pour chaque équipe, compte ses victoires directes contre les
    -- équipes du MÊME groupe scalaire. Une équipe seule dans son groupe
    -- a forcément h2h_wins_in_group = 0 (pas d'autre dans le groupe).
    select
      sg.team_id,
      sg.scalar_rank,
      coalesce(
        count(*) filter (
          where mt.winner_id = sg.team_id
            and opp.scalar_rank = sg.scalar_rank
        ), 0
      )::int as h2h_wins_in_group
    from scalar_grouped sg
    left join public.tournament_matches mt
      on mt.tournament_id = p_tournament_id
     and mt.status = 'completed'
     and (mt.team_a_id = sg.team_id or mt.team_b_id = sg.team_id)
    left join scalar_grouped opp
      on opp.team_id = case
        when mt.team_a_id = sg.team_id then mt.team_b_id
        else mt.team_a_id
      end
    group by sg.team_id, sg.scalar_rank
  ),
  ranked as (
    -- row_number final : rang strictement séquentiel (1, 2, 3, ...) sans
    -- partage, garanti déterministe par le team_id en dernier critère.
    -- Aligné avec computeRanking TS qui attribue aussi des rangs séquentiels.
    select
      sg.team_id, sg.wins, sg.losses, sg.points_for, sg.points_against,
      row_number() over (
        order by sg.wins desc,
                 sg.point_diff desc,
                 sg.points_for desc,
                 hh.h2h_wins_in_group desc,
                 sg.team_id
      ) as final_rank
    from scalar_grouped sg
    join head_to_head hh on hh.team_id = sg.team_id
  ),
  final_ranking as (
    -- Championnat : le rang calculé ci-dessus. Poules : celui de la phase
    -- finale. Une seule des deux branches renvoie des lignes.
    select ranked.team_id, ranked.final_rank
      from ranked
     where v_format = 'round_robin'
    union all
    select pool_ranking.team_id, pool_ranking.final_rank
      from private.rank_pool_tournament(p_tournament_id) as pool_ranking
     where v_format = 'pools'
  )
  select
    tp.user_id,
    p_tournament_id,
    r.team_id,
    r.wins,
    r.losses,
    r.points_for,
    r.points_against,
    final_ranking.final_rank::int,
    (final_ranking.final_rank = 1),
    (final_ranking.final_rank <= 3),
    p_completed_at
  from ranked r
  join final_ranking
    on final_ranking.team_id = r.team_id
  join public.team_players tp
    on tp.team_id = r.team_id
   and tp.user_id is not null;

  -- Recompute des agrégats pour chaque user impacté (lignes qu'on vient
  -- d'insérer). Un user qui sort d'un tournoi (rematérialisation après
  -- édition rétroactive) verra ses agrégats recalculés ; un user qui
  -- arrive idem.
  for v_affected_user in
    select distinct user_id
      from public.user_tournament_results
     where tournament_id = p_tournament_id
  loop
    perform private.recompute_user_stats(v_affected_user);
  end loop;
end;
$$;
