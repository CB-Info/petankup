-- ============================================================================
-- 20261226150000_final_phase
-- Pétankup — la phase finale d'un tournoi en poules (ticket 3 sur six).
--
-- Source : docs/spec_poules_phase_finale.md, §2.3 à §2.6 et §4 (points 4 à 7).
-- L'application propose les affiches du premier tour (app/utils/final-phase.ts)
-- et la base les vérifie ; la base crée elle-même les tours suivants.
--
-- Contenu :
--   Bloc 1 : la place d'un match dans le tableau (tour, position, petite
--            finale).
--   Bloc 2 : private.rank_teams_after_pools — classement à l'issue des poules,
--            même règle que rankTeamsAfterPools (app/utils/pools.ts).
--   Bloc 3 : private.start_final_phase — créer le premier tour.
--   Bloc 4 : private.cancel_final_phase — revenir aux poules.
--   Bloc 5 : verrous de correction des scores.
--   Bloc 6 : création des tours suivants.
--   Bloc 7 : un tournoi en poules ne se termine pas sans podium.
--   Bloc 8 : suppression directe des matchs fermée hors championnat.
--   Bloc 9 : enveloppes publiques + droits + commentaires.
--
-- Concurrence : lancer, annuler, saisir un score et terminer verrouillent
-- d'abord la ligne du tournoi, puis relisent les matchs. Deux scores saisis en
-- même temps passent donc l'un après l'autre : le second voit le premier, et
-- le tour suivant n'est ni oublié ni créé deux fois.
--
-- Ce que la base ne vérifie pas : l'ordre des affiches dans le tableau (la 1re
-- contre la moins bien classée). Elle vérifie qui est qualifié et que deux
-- équipes d'une même poule ne se rencontrent pas au premier tour.
--
-- Ce qui ne change pas : les championnats. Les gardes sortent aussitôt pour
-- un match de phase 'round_robin' ou un tournoi 'round_robin'.
--
-- Ce qui manque encore : le rang final et les statistiques (ticket 4). D'ici
-- là, un tournoi en poules terminé serait classé comme un championnat ; aucun
-- écran ne permet d'en créer.
--
-- Idempotence : if not exists, DO/EXCEPTION, drop if exists, create or
-- replace, grants rejouables. Rejouée deux fois sans erreur.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Bloc 1 : la place d'un match dans le tableau
-- teams_in_round : 8 pour un quart, 4 pour une demie, 2 pour la finale et la
-- petite finale. bracket_position : de 1 à teams_in_round / 2, de haut en bas ;
-- les vainqueurs des positions 1 et 2 se rencontrent au tour suivant, etc.
-- Les trois colonnes sont vides hors phase finale. Elles ne sont pas ouvertes
-- en écriture au client (droits par colonne, 20261226120100).
-- ----------------------------------------------------------------------------

alter table public.tournament_matches
  add column if not exists teams_in_round integer,
  add column if not exists bracket_position integer,
  add column if not exists is_third_place_match boolean;

do $$
begin
  alter table public.tournament_matches
    add constraint tournament_matches_bracket_place_consistency
    check (
      case
        when stage = 'final_phase' then
          teams_in_round is not null
          and bracket_position is not null
          and is_third_place_match is not null
          and teams_in_round >= 2
          and bracket_position between 1 and teams_in_round / 2
          and (teams_in_round = 2 or not is_third_place_match)
        else
          teams_in_round is null
          and bracket_position is null
          and is_third_place_match is null
      end
    );
exception
  when duplicate_object then null;
end $$;

-- Une place du tableau ne porte qu'un match (spec §4, point 5).
create unique index if not exists tournament_matches_unique_bracket_place
  on public.tournament_matches (
    tournament_id, teams_in_round, bracket_position, is_third_place_match
  )
  where stage = 'final_phase';

-- ----------------------------------------------------------------------------
-- Bloc 2 : classement à l'issue des poules (spec §2.3 et §2.4)
-- Miroir de rankTeamsAfterPools : toute modification se fait des deux côtés,
-- et les tournois de tests/fixtures/pool-tournament-vectors.ts, repris dans
-- supabase/tests/final_phase_check.sql, le vérifient.
--
-- 1. Dans une poule : victoires, différence, points marqués, victoires contre
--    les équipes à égalité, tirage.
-- 2. Entre poules : place dans la poule, puis moyennes par match, puis tirage.
--    Une équipe joue 1, 2 ou 3 matchs de poule : multiplier par 6 / matchs
--    joués compare les moyennes en nombres entiers, sans arrondi.
--
-- Aucun droit d'exécution pour le client : lit les tables sans contrôle de
-- visibilité quand une fonction SECURITY DEFINER l'appelle.
-- ----------------------------------------------------------------------------

create or replace function private.rank_teams_after_pools(p_tournament_id uuid)
returns table (team_id uuid, pool_number integer, pool_rank integer, overall_rank integer)
language sql
stable
set search_path = ''
as $$
  with completed_match as (
    select m.team_a_id, m.team_b_id, m.score_a, m.score_b, m.winner_id
      from public.tournament_matches m
     where m.tournament_id = p_tournament_id
       and m.stage = 'pool'
       and m.status = 'completed'
  ),
  team_match as (
    select team_a_id as team_id, winner_id, score_a as points_for, score_b as points_against
      from completed_match
    union all
    select team_b_id, winner_id, score_b, score_a
      from completed_match
  ),
  team_result as (
    select pool_team.team_id,
           pool_team.pool_number,
           pool_team.draw_position,
           count(*) filter (where team_match.winner_id = pool_team.team_id) as wins,
           coalesce(sum(points_for - points_against), 0) as point_difference,
           coalesce(sum(points_for), 0) as points_for,
           6 / greatest(count(team_match.team_id), 1) as average_factor
      from public.tournament_pool_teams pool_team
      left join team_match on team_match.team_id = pool_team.team_id
     where pool_team.tournament_id = p_tournament_id
     group by pool_team.team_id, pool_team.pool_number, pool_team.draw_position
  ),
  result_with_tied_wins as (
    select result.*,
           (select count(*)
              from completed_match
              join team_result opponent
                on opponent.team_id in (completed_match.team_a_id, completed_match.team_b_id)
               and opponent.team_id <> result.team_id
             where completed_match.winner_id = result.team_id
               and opponent.wins = result.wins
               and opponent.point_difference = result.point_difference
               and opponent.points_for = result.points_for) as wins_against_tied_teams
      from team_result result
  ),
  pool_standing as (
    select result.*,
           row_number() over (
             partition by result.pool_number
             order by wins desc, point_difference desc, points_for desc,
                      wins_against_tied_teams desc, draw_position
           ) as pool_rank
      from result_with_tied_wins result
  )
  select standing.team_id,
         standing.pool_number,
         standing.pool_rank::integer,
         row_number() over (
           order by pool_rank,
                    wins * average_factor desc,
                    point_difference * average_factor desc,
                    points_for * average_factor desc,
                    draw_position
         )::integer
    from pool_standing standing;
$$;

revoke all on function private.rank_teams_after_pools(uuid) from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- Bloc 3 : lancer la phase finale
-- p_matches : [{id, team_a_id, team_b_id, bracket_position}], les affiches du
-- premier tour. Les manches repartent à 1, comme dans chaque poule.
-- ----------------------------------------------------------------------------

create or replace function private.final_phase_exists(p_tournament_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1 from public.tournament_matches m
     where m.tournament_id = p_tournament_id and m.stage = 'final_phase'
  );
$$;

revoke all on function private.final_phase_exists(uuid) from public, anon, authenticated;

create or replace function private.insert_first_final_round(
  p_tournament_id uuid,
  p_bracket_size integer,
  p_matches jsonb
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_match jsonb;
begin
  if p_matches is null or jsonb_typeof(p_matches) <> 'array' then
    raise exception 'invalid_matches';
  end if;

  if jsonb_array_length(p_matches) <> p_bracket_size / 2 then
    raise exception 'invalid_matches';
  end if;

  for v_match in select value from jsonb_array_elements(p_matches)
  loop
    -- Une clé absente du lot donne null, refusé par la colonne ou la CHECK.
    insert into public.tournament_matches
      (id, tournament_id, team_a_id, team_b_id, status, round_number, stage,
       teams_in_round, bracket_position, is_third_place_match)
    values (
      (v_match->>'id')::uuid,
      p_tournament_id,
      (v_match->>'team_a_id')::uuid,
      (v_match->>'team_b_id')::uuid,
      'pending',
      1,
      'final_phase',
      p_bracket_size,
      (v_match->>'bracket_position')::integer,
      false
    );
  end loop;
exception
  when unique_violation or foreign_key_violation or check_violation
    or not_null_violation or invalid_text_representation
    or numeric_value_out_of_range then
    raise exception 'invalid_matches';
end;
$$;

revoke all on function private.insert_first_final_round(uuid, integer, jsonb)
  from public, anon, authenticated;

-- Le tableau compte autant de places que de qualifiées : si chaque qualifiée
-- a au moins un match, chacune en a exactement un et personne d'autre ne joue.
create or replace function private.check_first_final_round(
  p_tournament_id uuid,
  p_bracket_size integer
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_qualified_team_with_match_count integer;
begin
  select count(*) into v_qualified_team_with_match_count
    from private.rank_teams_after_pools(p_tournament_id) as ranked_team
   where ranked_team.overall_rank <= p_bracket_size
     and exists (
       select 1 from public.tournament_matches m
        where m.tournament_id = p_tournament_id
          and m.stage = 'final_phase'
          and ranked_team.team_id in (m.team_a_id, m.team_b_id)
     );
  -- Le plus souvent : un score corrigé ailleurs après l'affichage de l'écran.
  if v_qualified_team_with_match_count <> p_bracket_size then
    raise exception 'wrong_qualified_teams';
  end if;

  if exists (
    select 1
      from public.tournament_matches m
      join public.tournament_pool_teams pool_team_a on pool_team_a.team_id = m.team_a_id
      join public.tournament_pool_teams pool_team_b on pool_team_b.team_id = m.team_b_id
     where m.tournament_id = p_tournament_id
       and m.stage = 'final_phase'
       and pool_team_a.pool_number = pool_team_b.pool_number
  ) then
    raise exception 'same_pool_pairing';
  end if;
end;
$$;

revoke all on function private.check_first_final_round(uuid, integer)
  from public, anon, authenticated;

create or replace function private.start_final_phase(
  p_tournament_id uuid,
  p_matches jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_id uuid;
  v_status public.tournament_status;
  v_format public.tournament_format;
  v_bracket_size integer;
begin
  v_caller_id := (select auth.uid());
  if v_caller_id is null then
    raise exception 'not_authenticated';
  end if;

  select t.status, t.format, t.final_bracket_size
    into v_status, v_format, v_bracket_size
    from public.tournaments t
   where t.id = p_tournament_id and t.owner_id = v_caller_id
     for update;
  if not found then
    raise exception 'not_owner';
  end if;

  if v_format <> 'pools' then
    raise exception 'wrong_tournament_format';
  end if;

  if v_status <> 'in_progress' then
    raise exception 'tournament_not_in_progress';
  end if;

  if private.final_phase_exists(p_tournament_id) then
    raise exception 'final_phase_already_started';
  end if;

  if exists (
    select 1 from public.tournament_matches m
     where m.tournament_id = p_tournament_id
       and m.stage = 'pool'
       and m.status <> 'completed'
  ) then
    raise exception 'pool_matches_not_completed';
  end if;

  perform private.insert_first_final_round(p_tournament_id, v_bracket_size, p_matches);
  perform private.check_first_final_round(p_tournament_id, v_bracket_size);
end;
$$;

revoke all on function private.start_final_phase(uuid, jsonb) from public;
grant execute on function private.start_final_phase(uuid, jsonb) to authenticated;

-- ----------------------------------------------------------------------------
-- Bloc 4 : annuler la phase finale, tant qu'aucun de ses matchs n'a de score.
-- Les scores de poule redeviennent alors modifiables (Bloc 5).
-- ----------------------------------------------------------------------------

create or replace function private.cancel_final_phase(p_tournament_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_id uuid;
  v_status public.tournament_status;
begin
  v_caller_id := (select auth.uid());
  if v_caller_id is null then
    raise exception 'not_authenticated';
  end if;

  select t.status into v_status
    from public.tournaments t
   where t.id = p_tournament_id and t.owner_id = v_caller_id
     for update;
  if not found then
    raise exception 'not_owner';
  end if;

  if v_status <> 'in_progress' then
    raise exception 'tournament_not_in_progress';
  end if;

  if not private.final_phase_exists(p_tournament_id) then
    raise exception 'final_phase_not_started';
  end if;

  if exists (
    select 1 from public.tournament_matches m
     where m.tournament_id = p_tournament_id
       and m.stage = 'final_phase'
       and m.status = 'completed'
  ) then
    raise exception 'final_phase_has_scores';
  end if;

  delete from public.tournament_matches m
   where m.tournament_id = p_tournament_id and m.stage = 'final_phase';
end;
$$;

revoke all on function private.cancel_final_phase(uuid) from public;
grant execute on function private.cancel_final_phase(uuid) to authenticated;

-- ----------------------------------------------------------------------------
-- Bloc 5 : verrous de correction (spec §2.6)
-- Un score de poule ne bouge plus dès que la phase finale existe ; un score de
-- phase finale, dès qu'un match qui en dépend a un score. Hors championnat,
-- les équipes et la manche d'un match ne changent jamais : le client a encore
-- le droit d'écrire ces colonnes.
--
-- SECURITY DEFINER : la garde doit voir tous les matchs et verrouiller le
-- tournoi, quels que soient les droits de l'appelant.
--
-- Le statut est relu après le verrou : un score envoyé pendant que le tournoi
-- se termine est refusé.
-- ----------------------------------------------------------------------------

create or replace function private.final_phase_score_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tournament_status public.tournament_status;
begin
  if (new.id, new.tournament_id, new.team_a_id, new.team_b_id, new.round_number)
     is distinct from
     (old.id, old.tournament_id, old.team_a_id, old.team_b_id, old.round_number) then
    raise exception 'match_pairing_locked';
  end if;

  if (new.score_a, new.score_b, new.winner_id, new.status)
     is not distinct from
     (old.score_a, old.score_b, old.winner_id, old.status) then
    return new;
  end if;

  select t.status into v_tournament_status
    from public.tournaments t
   where t.id = old.tournament_id
     for update;
  if v_tournament_status = 'completed' then
    raise exception 'tournament_completed';
  end if;

  if old.stage = 'pool' and private.final_phase_exists(old.tournament_id) then
    raise exception 'final_phase_already_started';
  end if;

  if old.stage = 'final_phase' and exists (
    select 1 from public.tournament_matches next_match
     where next_match.tournament_id = old.tournament_id
       and next_match.stage = 'final_phase'
       and next_match.teams_in_round = old.teams_in_round / 2
       and next_match.bracket_position = (old.bracket_position + 1) / 2
       and next_match.status = 'completed'
  ) then
    raise exception 'next_match_has_score';
  end if;

  return new;
end;
$$;

revoke all on function private.final_phase_score_guard() from public, anon, authenticated;

drop trigger if exists tournament_matches_final_phase_score_guard on public.tournament_matches;
create trigger tournament_matches_final_phase_score_guard
  before update on public.tournament_matches
  for each row
  when (old.stage <> 'round_robin')
  execute function private.final_phase_score_guard();

-- ----------------------------------------------------------------------------
-- Bloc 6 : créer les tours suivants
-- Miroir de listNewPairings : quand deux matchs voisins (positions 1 et 2, 3
-- et 4…) ont un vainqueur, ces vainqueurs se rencontrent ; les demies donnent
-- aussi la petite finale, entre leurs perdantes.
--
-- Quand le vainqueur change, les matchs qui en dépendaient sont supprimés puis
-- recréés avec les bonnes équipes. Le Bloc 5 garantit qu'ils n'ont pas de
-- score, et garde le verrou du tournoi jusqu'à la fin de la transaction.
-- ----------------------------------------------------------------------------

create or replace function private.refresh_next_final_round()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_next_teams_in_round integer := new.teams_in_round / 2;
  v_next_position integer := (new.bracket_position + 1) / 2;
  v_upper_match public.tournament_matches;
  v_lower_match public.tournament_matches;
  v_upper_loser_id uuid;
  v_lower_loser_id uuid;
begin
  delete from public.tournament_matches m
   where m.tournament_id = new.tournament_id
     and m.stage = 'final_phase'
     and m.teams_in_round = v_next_teams_in_round
     and m.bracket_position = v_next_position;

  select * into v_upper_match
    from public.tournament_matches m
   where m.tournament_id = new.tournament_id
     and m.stage = 'final_phase'
     and m.teams_in_round = new.teams_in_round
     and m.bracket_position = v_next_position * 2 - 1;
  select * into v_lower_match
    from public.tournament_matches m
   where m.tournament_id = new.tournament_id
     and m.stage = 'final_phase'
     and m.teams_in_round = new.teams_in_round
     and m.bracket_position = v_next_position * 2;
  if v_upper_match.winner_id is null or v_lower_match.winner_id is null then
    return null;
  end if;

  insert into public.tournament_matches
    (tournament_id, team_a_id, team_b_id, status, round_number, stage,
     teams_in_round, bracket_position, is_third_place_match)
  values
    (new.tournament_id, v_upper_match.winner_id, v_lower_match.winner_id, 'pending',
     new.round_number + 1, 'final_phase', v_next_teams_in_round, v_next_position, false);

  if v_next_teams_in_round = 2 then
    v_upper_loser_id := case when v_upper_match.winner_id = v_upper_match.team_a_id
      then v_upper_match.team_b_id else v_upper_match.team_a_id end;
    v_lower_loser_id := case when v_lower_match.winner_id = v_lower_match.team_a_id
      then v_lower_match.team_b_id else v_lower_match.team_a_id end;
    insert into public.tournament_matches
      (tournament_id, team_a_id, team_b_id, status, round_number, stage,
       teams_in_round, bracket_position, is_third_place_match)
    values
      (new.tournament_id, v_upper_loser_id, v_lower_loser_id, 'pending',
       new.round_number + 1, 'final_phase', v_next_teams_in_round, v_next_position, true);
  end if;

  return null;
end;
$$;

revoke all on function private.refresh_next_final_round() from public, anon, authenticated;

drop trigger if exists tournament_matches_refresh_next_final_round on public.tournament_matches;
create trigger tournament_matches_refresh_next_final_round
  after update on public.tournament_matches
  for each row
  when (
    old.stage = 'final_phase'
    and old.teams_in_round > 2
    and old.winner_id is distinct from new.winner_id
  )
  execute function private.refresh_next_final_round();

-- ----------------------------------------------------------------------------
-- Bloc 7 : terminer un tournoi en poules demande un score en finale et en
-- petite finale. Les tours précédents en ont alors forcément un (Bloc 5).
--
-- Ordre des BEFORE UPDATE (alphabétique) : ce trigger passe après
-- tournaments_freeze_guard et tournaments_lifecycle_guard. Il ne fait que
-- lever, il n'assigne jamais new.status (invariant du gel, 20260819190000).
-- ----------------------------------------------------------------------------

create or replace function private.pool_tournament_completion_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_completed_last_match_count integer;
begin
  select count(*) into v_completed_last_match_count
    from public.tournament_matches m
   where m.tournament_id = new.id
     and m.stage = 'final_phase'
     and m.teams_in_round = 2
     and m.status = 'completed';
  if v_completed_last_match_count < 2 then
    raise exception 'final_phase_not_completed';
  end if;
  return new;
end;
$$;

revoke all on function private.pool_tournament_completion_guard() from public, anon, authenticated;

drop trigger if exists tournaments_pool_completion_guard on public.tournaments;
create trigger tournaments_pool_completion_guard
  before update on public.tournaments
  for each row
  when (
    new.format = 'pools'
    and new.status = 'completed'
    and old.status is distinct from 'completed'
  )
  execute function private.pool_tournament_completion_guard();

-- ----------------------------------------------------------------------------
-- Bloc 8 : pas de suppression directe d'un match de poule ou de phase finale
-- Elle contournerait les verrous du Bloc 5 et la règle d'annulation du Bloc 4.
-- Politique de 20260819190000 réémise avec une condition de plus ; les
-- suppressions en cascade (tournoi, équipe) ne passent pas par la RLS.
-- ----------------------------------------------------------------------------

drop policy if exists tournament_matches_delete_own on public.tournament_matches;
create policy tournament_matches_delete_own
  on public.tournament_matches
  for delete
  to authenticated
  using (
    stage = 'round_robin'
    and private.tournament_is_owned_by_current_user(tournament_matches.tournament_id)
    and not private.tournament_is_frozen(tournament_matches.tournament_id)
  );

-- ----------------------------------------------------------------------------
-- Bloc 9 : enveloppes publiques
-- ----------------------------------------------------------------------------

create or replace function public.start_final_phase(p_tournament_id uuid, p_matches jsonb)
returns void
language sql
security invoker
set search_path = ''
as $$
  select private.start_final_phase(p_tournament_id, p_matches);
$$;

revoke all on function public.start_final_phase(uuid, jsonb) from public, anon;
grant execute on function public.start_final_phase(uuid, jsonb) to authenticated;

comment on function public.start_final_phase(uuid, jsonb) is
  'Creates the first round of the final phase of a pools tournament, once every pool match has a score. Owner only. p_matches is [{id, team_a_id, team_b_id, bracket_position}], one per place; the teams must be exactly the qualified ones and no pairing may oppose two teams of the same pool. Later rounds are created by the database as scores come in. Raises typed errors: not_authenticated, not_owner, wrong_tournament_format, tournament_not_in_progress, final_phase_already_started, pool_matches_not_completed, invalid_matches, wrong_qualified_teams, same_pool_pairing. Any error rolls back everything.';

create or replace function public.cancel_final_phase(p_tournament_id uuid)
returns void
language sql
security invoker
set search_path = ''
as $$
  select private.cancel_final_phase(p_tournament_id);
$$;

revoke all on function public.cancel_final_phase(uuid) from public, anon;
grant execute on function public.cancel_final_phase(uuid) to authenticated;

comment on function public.cancel_final_phase(uuid) is
  'Deletes the final phase matches of a pools tournament while none has a score; pool scores become editable again. Owner only. Raises typed errors: not_authenticated, not_owner, tournament_not_in_progress, final_phase_not_started, final_phase_has_scores.';
