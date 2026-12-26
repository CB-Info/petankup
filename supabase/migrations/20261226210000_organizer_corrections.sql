-- ============================================================================
-- 20261226210000_organizer_corrections
-- Pétankup — rattraper les erreurs d'un organisateur (chantier 3, ticket 1).
--
-- Contenu :
--   Bloc 1 : nom, date, lieu et description modifiables sur un tournoi
--            terminé, sans le rouvrir.
--   Bloc 2 : un championnat ne se termine pas tant qu'un match n'a pas de
--            score.
--   Bloc 3 : un score de championnat ne change pas pendant que le tournoi se
--            termine.
--
-- Pourquoi les blocs 2 et 3 : l'application va permettre d'effacer un score.
-- Jusqu'ici un match terminé le restait, et seul l'écran empêchait de terminer
-- trop tôt. Un écran périmé, où tous les scores s'affichent encore, pourrait
-- désormais terminer un tournoi avec un match vide. Les tournois en poules ont
-- déjà ces deux gardes (20261226150000, blocs 5 et 7).
--
-- Ce qui ne change pas : les scores, les équipes, les joueurs, le format, le
-- statut et la date de fin d'un tournoi terminé restent gelés. Aucune ligne
-- existante n'est relue ni modifiée.
--
-- Idempotence : create or replace, drop trigger if exists, droits rejouables.
-- Rejouée deux fois sans erreur.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Bloc 1 : private.tournament_freeze_guard
-- Corps de 20260819190000 réémis en entier ; seule la liste des colonnes libres
-- s'allonge. Toute autre colonne, actuelle ou future, reste gelée par défaut.
-- Aucune statistique ne dépend de ces quatre colonnes : le journal d'un profil
-- lit le nom et la date dans le tournoi.
-- ----------------------------------------------------------------------------

create or replace function private.tournament_freeze_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  -- updated_at est écrasé par le trigger tournaments_set_updated_at.
  v_editable_columns constant text[] :=
    array['name', 'date', 'location', 'description', 'visibility', 'updated_at'];
begin
  if old.status is distinct from 'completed' then
    return new;
  end if;

  if new.status is distinct from 'completed' then
    -- Sortie de gel : seule la réouverture vers in_progress est permise.
    if new.status is distinct from 'in_progress' then
      raise exception 'tournament_completed';
    end if;
    return new;
  end if;

  if (to_jsonb(old) - v_editable_columns)
     is distinct from (to_jsonb(new) - v_editable_columns) then
    raise exception 'tournament_completed';
  end if;

  return new;
end;
$$;

revoke all on function private.tournament_freeze_guard() from public;

-- ----------------------------------------------------------------------------
-- Bloc 2 : terminer un championnat demande un score à chaque match
--
-- Le trigger passe après tournaments_freeze_guard et
-- tournaments_lifecycle_guard (ordre alphabétique). Il ne fait que lever, il
-- n'assigne jamais new.status (invariant du gel, 20260819190000).
-- SECURITY DEFINER : la garde doit voir tous les matchs.
-- ----------------------------------------------------------------------------

create or replace function private.round_robin_completion_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.tournament_matches m
     where m.tournament_id = new.id and m.status <> 'completed'
  ) then
    raise exception 'matches_not_completed';
  end if;
  return new;
end;
$$;

revoke all on function private.round_robin_completion_guard() from public, anon, authenticated;

drop trigger if exists tournaments_round_robin_completion_guard on public.tournaments;
create trigger tournaments_round_robin_completion_guard
  before update on public.tournaments
  for each row
  when (
    new.format = 'round_robin'
    and new.status = 'completed'
    and old.status is distinct from 'completed'
  )
  execute function private.round_robin_completion_guard();

-- ----------------------------------------------------------------------------
-- Bloc 3 : un score et la fin du tournoi passent l'un après l'autre
--
-- FOR SHARE bloque le changement de statut du tournoi, pas les autres scores :
-- deux scores de championnat ne dépendent pas l'un de l'autre. Le statut est
-- relu après l'attente :
--   - le score d'abord : la fin attend, puis voit le match vide (bloc 2) ;
--   - la fin d'abord : le score attend, puis est refusé ici.
--
-- SECURITY DEFINER : verrouiller le tournoi quels que soient les droits de
-- l'appelant.
-- ----------------------------------------------------------------------------

create or replace function private.round_robin_score_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_tournament_status public.tournament_status;
begin
  select t.status into v_tournament_status
    from public.tournaments t
   where t.id = old.tournament_id
     for share;
  if v_tournament_status = 'completed' then
    raise exception 'tournament_completed';
  end if;
  return new;
end;
$$;

revoke all on function private.round_robin_score_guard() from public, anon, authenticated;

drop trigger if exists tournament_matches_round_robin_score_guard on public.tournament_matches;
create trigger tournament_matches_round_robin_score_guard
  before update on public.tournament_matches
  for each row
  when (
    old.stage = 'round_robin'
    and (old.score_a, old.score_b, old.winner_id, old.status)
        is distinct from
        (new.score_a, new.score_b, new.winner_id, new.status)
  )
  execute function private.round_robin_score_guard();
