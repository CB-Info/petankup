-- ============================================================================
-- 20261226120100_start_pool_tournament
-- Pétankup — enregistrer et lancer un tournoi en poules (ticket 2 sur six).
--
-- Source : docs/spec_poules_phase_finale.md, §2.1 à §2.3 et §4 (points 1, 2,
-- 3, 9 et 10). Les calculs (tailles, tirage, matchs) vivent dans
-- app/utils/pools.ts ; la base vérifie le résultat, elle ne tire pas au sort.
--
-- Contenu :
--   Bloc 1 : tournaments.final_bracket_size — taille du tableau final, fixée
--            au lancement.
--   Bloc 2 : tournament_pool_teams — le tirage : la poule et le rang de
--            tirage de chaque équipe.
--   Bloc 3 : tournament_matches.stage et pool_number — la phase et la poule
--            de chaque match, enregistrées et jamais déduites de la manche.
--   Bloc 4 : unicité des paires hors phase finale.
--   Bloc 5 : private.start_tournament refuse un tournoi en poules.
--   Bloc 6 : private.start_pool_tournament et ses deux sous-fonctions.
--   Bloc 7 : enveloppe publique + droits + commentaire.
--
-- Ce que le client ne peut pas contourner : les nouvelles colonnes ne lui
-- sont pas ouvertes en écriture (droits par colonne), et la table du tirage
-- ne lui est ouverte qu'en lecture. Un UPDATE direct du statut ne peut donc
-- pas lancer un tournoi en poules sans tirage : la CHECK du Bloc 1 exige une
-- taille de tableau que seule la RPC sait écrire.
--
-- ⚠ Droits par colonne : toute colonne ajoutée plus tard à tournaments ou à
-- tournament_matches est fermée en écriture à l'application tant qu'un GRANT
-- explicite ne l'ouvre pas.
--
-- Ce qui ne change pas : les championnats, existants ou à venir. Leurs matchs
-- reçoivent la phase 'round_robin' par défaut.
--
-- Ce qui manque encore : la phase finale et la fin d'un tournoi en poules
-- (ticket 3), le rang final et les statistiques (ticket 4). Aucun écran ne
-- propose ce format d'ici là.
--
-- Idempotence : if not exists, DO/EXCEPTION, drop if exists, create or
-- replace, grants rejouables. Rejouée deux fois sans erreur.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Bloc 1 : taille du tableau final (4, 8, 16… équipes)
-- Vide pour un championnat, et tant qu'un tournoi en poules est un brouillon ;
-- obligatoire ensuite. Immuable : seul le lancement l'écrit, et on ne lance
-- qu'une fois (jamais de retour en Brouillon).
--
-- Droits par colonne : un REVOKE de colonne n'a aucun effet tant que le
-- privilège de table existe. On retire donc INSERT et UPDATE sur la table,
-- puis on rend exactement les colonnes déjà ouvertes jusqu'ici.
-- ----------------------------------------------------------------------------

alter table public.tournaments
  add column if not exists final_bracket_size integer;

do $$
begin
  alter table public.tournaments
    add constraint tournaments_final_bracket_size_consistency
    check (
      case
        when format = 'pools' and status <> 'draft'
          then final_bracket_size is not null and final_bracket_size >= 4
        else final_bracket_size is null
      end
    );
exception
  when duplicate_object then null;
end $$;

revoke insert, update on table public.tournaments from public, anon, authenticated;

grant
  insert (id, owner_id, name, date, location, description, format, status,
          visibility, completed_at, created_at, updated_at),
  update (id, owner_id, name, date, location, description, format, status,
          visibility, completed_at, created_at, updated_at)
  on table public.tournaments to authenticated;

-- ----------------------------------------------------------------------------
-- Bloc 2 : le tirage au sort
-- Une ligne par équipe : la clé primaire garantit une seule poule par équipe.
-- draw_position est le rang de tirage dans tout le tournoi (1, 2, 3…) ; il
-- départage les égalités parfaites. Écriture par la RPC seule.
-- ----------------------------------------------------------------------------

create table if not exists public.tournament_pool_teams (
  team_id       uuid primary key,
  tournament_id uuid not null,
  pool_number   integer not null,
  draw_position integer not null,

  constraint tournament_pool_teams_team_same_tournament_fkey
    foreign key (team_id, tournament_id)
    references public.teams (id, tournament_id)
    on delete cascade,
  constraint tournament_pool_teams_pool_number_positive
    check (pool_number >= 1),
  constraint tournament_pool_teams_draw_position_positive
    check (draw_position >= 1),
  constraint tournament_pool_teams_draw_position_unique
    unique (tournament_id, draw_position),
  -- Cible des clés étrangères des matchs de poule (Bloc 3).
  constraint tournament_pool_teams_pool_team_unique
    unique (tournament_id, pool_number, team_id)
);

alter table public.tournament_pool_teams enable row level security;

revoke all on table public.tournament_pool_teams from public, anon, authenticated;
grant select on table public.tournament_pool_teams to authenticated;

-- Même visibilité que les équipes et les matchs du tournoi.
drop policy if exists tournament_pool_teams_select_visible on public.tournament_pool_teams;
create policy tournament_pool_teams_select_visible
  on public.tournament_pool_teams
  for select
  to authenticated
  using (
    private.tournament_is_visible_to_current_user(tournament_pool_teams.tournament_id)
  );

-- ----------------------------------------------------------------------------
-- Bloc 3 : la phase et la poule d'un match
-- 'final_phase' est déclarée dès maintenant pour l'index du Bloc 4 ; rien ne
-- crée encore de match de cette phase.
--
-- Les deux clés étrangères imposent que les deux équipes d'un match de poule
-- appartiennent à CETTE poule. pool_number vide (championnat, phase finale) :
-- elles ne s'appliquent pas.
-- ----------------------------------------------------------------------------

do $$
begin
  create type public.tournament_match_stage as enum ('round_robin', 'pool', 'final_phase');
exception
  when duplicate_object then null;
end $$;

alter table public.tournament_matches
  add column if not exists stage public.tournament_match_stage not null default 'round_robin',
  add column if not exists pool_number integer;

do $$
begin
  alter table public.tournament_matches
    add constraint tournament_matches_pool_number_consistency
    check ((stage = 'pool') = (pool_number is not null));
exception
  when duplicate_object then null;
end $$;

do $$
begin
  alter table public.tournament_matches
    add constraint tournament_matches_team_a_same_pool_fkey
    foreign key (tournament_id, pool_number, team_a_id)
    references public.tournament_pool_teams (tournament_id, pool_number, team_id)
    on delete cascade;
exception
  when duplicate_object then null;
end $$;

do $$
begin
  alter table public.tournament_matches
    add constraint tournament_matches_team_b_same_pool_fkey
    foreign key (tournament_id, pool_number, team_b_id)
    references public.tournament_pool_teams (tournament_id, pool_number, team_id)
    on delete cascade;
exception
  when duplicate_object then null;
end $$;

-- INSERT est déjà révoqué (20260925120000). UPDATE : mêmes colonnes
-- qu'aujourd'hui, sans les deux nouvelles.
revoke update on table public.tournament_matches from public, anon, authenticated;

grant
  update (id, tournament_id, team_a_id, team_b_id, score_a, score_b, winner_id,
          status, round_number, created_at, updated_at)
  on table public.tournament_matches to authenticated;

-- ----------------------------------------------------------------------------
-- Bloc 4 : deux équipes ne se rencontrent qu'une fois… hors phase finale
-- En championnat et en poule, la règle garde toute sa force (les deux RPC de
-- lancement s'appuient dessus). Deux équipes d'une même poule peuvent en
-- revanche se retrouver en phase finale.
-- ----------------------------------------------------------------------------

drop index if exists public.tournament_matches_unique_pair_per_tournament;
create unique index tournament_matches_unique_pair_per_tournament
  on public.tournament_matches (
    tournament_id,
    least(team_a_id, team_b_id),
    greatest(team_a_id, team_b_id)
  )
  where stage <> 'final_phase';

-- ----------------------------------------------------------------------------
-- Bloc 5 : private.start_tournament refuse un tournoi en poules
-- Corps de 20260925120000 réémis en entier ; un seul ajout, le refus
-- 'wrong_tournament_format' après le contrôle du statut.
-- ----------------------------------------------------------------------------

create or replace function private.start_tournament(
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
  v_team_count integer;
  v_expected_match_count integer;
  v_match jsonb;
  v_match_id uuid;
  v_team_a_id uuid;
  v_team_b_id uuid;
  v_round_number integer;
begin
  v_caller_id := (select auth.uid());
  if v_caller_id is null then
    raise exception 'not_authenticated';
  end if;

  -- Inexistant ou d'un autre propriétaire : même refus (anti-fuite). La
  -- ligne est verrouillée (FOR UPDATE) : deux lancements concurrents du
  -- même brouillon (double appui, deux onglets) se sérialisent, et le second
  -- relit un statut déjà passé en cours — tournament_not_draft, pas un refus
  -- de lot sur l'index unique.
  perform 1
    from public.tournaments t
   where t.id = p_tournament_id and t.owner_id = v_caller_id
     for update;
  if not found then
    raise exception 'not_owner';
  end if;

  -- Lancé ailleurs (in_progress) ou terminé : ce n'est plus un brouillon.
  if not exists (
    select 1 from public.tournaments t
     where t.id = p_tournament_id and t.status = 'draft'
  ) then
    raise exception 'tournament_not_draft';
  end if;

  -- Un tournoi en poules se lance par private.start_pool_tournament.
  if exists (
    select 1 from public.tournaments t
     where t.id = p_tournament_id and t.format = 'pools'
  ) then
    raise exception 'wrong_tournament_format';
  end if;

  select count(*) into v_team_count
    from public.teams te
   where te.tournament_id = p_tournament_id;
  if v_team_count < 2 then
    raise exception 'not_enough_teams';
  end if;

  -- Défense en profondeur : depuis DB-2, un brouillon n'a jamais de match
  -- (trigger tournament_matches_lifecycle_guard). Conservée : refus typé si
  -- la garde était un jour retirée.
  if exists (
    select 1 from public.tournament_matches m
     where m.tournament_id = p_tournament_id
  ) then
    raise exception 'matches_already_generated';
  end if;

  if p_matches is null
     or jsonb_typeof(p_matches) <> 'array'
     or jsonb_array_length(p_matches) < 1 then
    raise exception 'invalid_matches';
  end if;

  -- Lot complet : toutes les paires d'équipes (cf. bannière du Bloc 4). Le
  -- lot vient de l'application ; la base vérifie, elle ne recalcule pas.
  v_expected_match_count := v_team_count * (v_team_count - 1) / 2;
  if jsonb_array_length(p_matches) < v_expected_match_count then
    raise exception 'incomplete_matches';
  end if;

  -- Écriture 1 : le statut d'abord — la garde du Bloc 1 refuse tout match
  -- sur un brouillon. updated_at est horodaté par le trigger
  -- tournaments_set_updated_at.
  update public.tournaments
     set status = 'in_progress'
   where id = p_tournament_id;

  -- Écriture 2 : les matchs, chacun vérifié avant insertion.
  for v_match in select value from jsonb_array_elements(p_matches)
  loop
    if jsonb_typeof(v_match) <> 'object' then
      raise exception 'invalid_matches';
    end if;

    -- Conversions : une valeur mal formée (22P02, 22003) est un lot invalide,
    -- jamais un message technique. Une valeur absente donne null, refusé
    -- juste après. Conversions PostgreSQL ordinaires : une manche « 1 » en
    -- texte ou un uuid en majuscules passent — le lot vient de l'application.
    begin
      v_match_id := (v_match->>'id')::uuid;
      v_team_a_id := (v_match->>'team_a_id')::uuid;
      v_team_b_id := (v_match->>'team_b_id')::uuid;
      v_round_number := (v_match->>'round_number')::integer;
    exception when others then
      raise exception 'invalid_matches';
    end;

    if v_match_id is null
       or v_team_a_id is null
       or v_team_b_id is null
       or v_round_number is null
       or v_round_number < 1
       or v_team_a_id = v_team_b_id then
      raise exception 'invalid_matches';
    end if;

    -- Les deux équipes appartiennent à CE tournoi (les clés composites le
    -- garantissent aussi ; vérifié ici pour un refus typé, pas un 23503).
    if not exists (
      select 1 from public.teams te
       where te.id = v_team_a_id and te.tournament_id = p_tournament_id
    ) or not exists (
      select 1 from public.teams te
       where te.id = v_team_b_id and te.tournament_id = p_tournament_id
    ) then
      raise exception 'invalid_matches';
    end if;

    insert into public.tournament_matches
      (id, tournament_id, team_a_id, team_b_id, status, round_number)
    values
      (v_match_id, p_tournament_id, v_team_a_id, v_team_b_id, 'pending', v_round_number);
  end loop;
exception
  -- Filet : paire ou id en double dans le lot (index unique, clé primaire),
  -- clé étrangère, CHECK — même refus typé. Les raise ci-dessus (P0001) ne
  -- sont pas concernés et remontent tels quels. Toute exception annule les
  -- deux écritures : le tournoi reste en brouillon, sans match.
  when unique_violation or foreign_key_violation or check_violation then
    raise exception 'invalid_matches';
end;
$$;

revoke all on function private.start_tournament(uuid, jsonb) from public;
grant execute on function private.start_tournament(uuid, jsonb) to authenticated;

comment on function public.start_tournament(uuid, jsonb) is
  'Starts a draft round-robin tournament in a single transaction: moves it to in_progress, then inserts the given matches — generated by the application as [{id, team_a_id, team_b_id, round_number}], stored as pending without scores. Owner only. The batch must cover every pair of teams of the tournament (checked, not recomputed). Raises typed errors: not_authenticated, not_owner, tournament_not_draft, wrong_tournament_format, not_enough_teams, matches_already_generated, invalid_matches, incomplete_matches. Any error rolls back both writes.';

-- ----------------------------------------------------------------------------
-- Bloc 6 : lancer un tournoi en poules
-- Trois fonctions : le lancement (gardes et enchaînement), l'écriture du
-- tirage, l'écriture des matchs. Les deux dernières ne sont exécutables que
-- par la première (aucun GRANT).
--
-- p_pools : [["<équipe>", "<équipe>", …], …] — les poules dans l'ordre, et
-- dans chacune les équipes dans l'ordre du tirage.
-- p_matches : même forme que pour start_tournament. La poule d'un match n'est
-- pas transmise : elle se déduit de ses équipes.
-- ----------------------------------------------------------------------------

create or replace function private.insert_tournament_pools(
  p_tournament_id uuid,
  p_pools jsonb,
  p_team_count integer
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_expected_pool_count integer := ceil(p_team_count / 4.0);
  v_draw_position integer := 0;
  v_pool record;
  v_team_id text;
begin
  if p_pools is null or jsonb_typeof(p_pools) <> 'array' then
    raise exception 'invalid_pools';
  end if;

  for v_pool in
    select value as team_ids, ordinality as pool_number
      from jsonb_array_elements(p_pools) with ordinality
     order by ordinality
  loop
    if jsonb_typeof(v_pool.team_ids) <> 'array' then
      raise exception 'invalid_pools';
    end if;

    for v_team_id in
      select value
        from jsonb_array_elements_text(v_pool.team_ids) with ordinality
       order by ordinality
    loop
      v_draw_position := v_draw_position + 1;
      insert into public.tournament_pool_teams
        (team_id, tournament_id, pool_number, draw_position)
      values
        (v_team_id::uuid, p_tournament_id, v_pool.pool_number, v_draw_position);
    end loop;
  end loop;

  -- Chaque ligne écrite est une équipe distincte de CE tournoi (clé primaire
  -- et clé étrangère) : le compte suffit à prouver que toutes y sont. Une
  -- équipe ajoutée ailleurs entre l'affichage et le lancement arrive ici.
  -- Contrôlé avant les tailles : c'est la vraie cause, et l'écran doit alors
  -- recharger le tournoi.
  if v_draw_position < p_team_count then
    raise exception 'incomplete_pools';
  end if;

  if jsonb_array_length(p_pools) <> v_expected_pool_count
     or exists (
       select 1 from jsonb_array_elements(p_pools) as pool(team_ids)
        where jsonb_array_length(pool.team_ids) not between 3 and 4
     ) then
    raise exception 'invalid_pools';
  end if;
exception
  -- Équipe en double, d'un autre tournoi, absente, ou identifiant mal formé.
  when unique_violation or foreign_key_violation or not_null_violation
    or invalid_text_representation then
    raise exception 'invalid_pools';
end;
$$;

revoke all on function private.insert_tournament_pools(uuid, jsonb, integer)
  from public, anon, authenticated;

-- Pourquoi compter suffit à prouver que le lot est complet : chaque match
-- inséré oppose deux équipes distinctes d'une même poule (clés étrangères du
-- Bloc 3), et aucune paire ne se répète (index du Bloc 4). Un lot qui compte
-- autant de matchs que de paires les couvre donc toutes ; un lot plus long
-- contient forcément un doublon ou une rencontre entre poules, déjà refusés.
create or replace function private.insert_pool_matches(
  p_tournament_id uuid,
  p_matches jsonb
)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_expected_match_count integer;
  v_match jsonb;
begin
  if p_matches is null or jsonb_typeof(p_matches) <> 'array' then
    raise exception 'invalid_matches';
  end if;

  select sum(pool_size.team_count * (pool_size.team_count - 1) / 2)
    into v_expected_match_count
    from (
      select count(*) as team_count
        from public.tournament_pool_teams pool_team
       where pool_team.tournament_id = p_tournament_id
       group by pool_team.pool_number
    ) as pool_size;
  if jsonb_array_length(p_matches) < v_expected_match_count then
    raise exception 'incomplete_matches';
  end if;

  for v_match in select value from jsonb_array_elements(p_matches)
  loop
    -- Une clé absente du lot donne null, refusé par la colonne. Une équipe
    -- hors tirage donne une poule vide, refusée par la CHECK du Bloc 3.
    insert into public.tournament_matches
      (id, tournament_id, team_a_id, team_b_id, status, round_number, stage, pool_number)
    values (
      (v_match->>'id')::uuid,
      p_tournament_id,
      (v_match->>'team_a_id')::uuid,
      (v_match->>'team_b_id')::uuid,
      'pending',
      (v_match->>'round_number')::integer,
      'pool',
      (select pool_team.pool_number
         from public.tournament_pool_teams pool_team
        where pool_team.team_id = (v_match->>'team_a_id')::uuid
          and pool_team.tournament_id = p_tournament_id)
    );
  end loop;
exception
  when unique_violation or foreign_key_violation or check_violation
    or not_null_violation or invalid_text_representation
    or numeric_value_out_of_range then
    raise exception 'invalid_matches';
end;
$$;

revoke all on function private.insert_pool_matches(uuid, jsonb)
  from public, anon, authenticated;

-- Même moule que private.start_tournament : SECURITY DEFINER, refus typés,
-- not_owner avant le statut (anti-fuite), ligne du tournoi verrouillée, statut
-- écrit avant les matchs. Toute exception annule tout.
create or replace function private.start_pool_tournament(
  p_tournament_id uuid,
  p_pools jsonb,
  p_final_bracket_size integer,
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
  v_team_count integer;
  v_pool_count integer;
  v_bracket_size_is_power_of_two boolean;
begin
  v_caller_id := (select auth.uid());
  if v_caller_id is null then
    raise exception 'not_authenticated';
  end if;

  select t.status, t.format into v_status, v_format
    from public.tournaments t
   where t.id = p_tournament_id and t.owner_id = v_caller_id
     for update;
  if not found then
    raise exception 'not_owner';
  end if;

  if v_status <> 'draft' then
    raise exception 'tournament_not_draft';
  end if;

  if v_format <> 'pools' then
    raise exception 'wrong_tournament_format';
  end if;

  select count(*) into v_team_count
    from public.teams te
   where te.tournament_id = p_tournament_id;
  if v_team_count < 6 then
    raise exception 'not_enough_teams';
  end if;

  -- Taille du tableau (spec §2.3) : 4, 8, 16…, au plus deux tiers des
  -- équipes, au moins une place par poule. Une puissance de deux n'a qu'un
  -- seul bit à 1 : « et » binaire nul avec le nombre qui la précède.
  v_pool_count := ceil(v_team_count / 4.0);
  v_bracket_size_is_power_of_two :=
    (p_final_bracket_size & (p_final_bracket_size - 1)) = 0;
  if p_final_bracket_size is null
     or p_final_bracket_size < 4
     or not v_bracket_size_is_power_of_two
     or p_final_bracket_size < v_pool_count
     or p_final_bracket_size > v_team_count * 2 / 3 then
    raise exception 'invalid_bracket_size';
  end if;

  update public.tournaments
     set status = 'in_progress',
         final_bracket_size = p_final_bracket_size
   where id = p_tournament_id;

  perform private.insert_tournament_pools(p_tournament_id, p_pools, v_team_count);
  perform private.insert_pool_matches(p_tournament_id, p_matches);
end;
$$;

revoke all on function private.start_pool_tournament(uuid, jsonb, integer, jsonb) from public;
grant execute on function private.start_pool_tournament(uuid, jsonb, integer, jsonb) to authenticated;

-- ----------------------------------------------------------------------------
-- Bloc 7 : enveloppe publique
-- ----------------------------------------------------------------------------

create or replace function public.start_pool_tournament(
  p_tournament_id uuid,
  p_pools jsonb,
  p_final_bracket_size integer,
  p_matches jsonb
)
returns void
language sql
security invoker
set search_path = ''
as $$
  select private.start_pool_tournament(
    p_tournament_id, p_pools, p_final_bracket_size, p_matches);
$$;

revoke all on function public.start_pool_tournament(uuid, jsonb, integer, jsonb) from public, anon;
grant execute on function public.start_pool_tournament(uuid, jsonb, integer, jsonb) to authenticated;

comment on function public.start_pool_tournament(uuid, jsonb, integer, jsonb) is
  'Starts a draft pools tournament in a single transaction: moves it to in_progress with its final bracket size, stores the draw, then inserts the pool matches as pending. Owner only. p_pools is an array of arrays of team ids, in draw order; p_matches is [{id, team_a_id, team_b_id, round_number}] and must cover every pair of each pool (checked, not recomputed). Raises typed errors: not_authenticated, not_owner, tournament_not_draft, wrong_tournament_format, not_enough_teams, invalid_bracket_size, invalid_pools, incomplete_pools, invalid_matches, incomplete_matches. Any error rolls back everything.';
