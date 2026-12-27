-- ============================================================================
-- Supprimer son compte, et effacer un nom à la demande
--
-- Décisions de Clément, 2026-12-27 :
--   - les tournois terminés d'un organisateur restent, sans organisateur, tant
--     qu'un joueur y est relié à un compte ; ses brouillons et ses tournois en
--     cours sont supprimés ;
--   - le nom du joueur devient « Joueur supprimé » partout où son compte était
--     encore relié.
--
--   Bloc 1 : un tournoi terminé peut ne plus avoir d'organisateur.
--   Bloc 2 : un tournoi sans organisateur ni compte relié disparaît.
--   Bloc 3 : ce qui se passe quand un compte est supprimé.
--   Bloc 4 : delete_my_account.
--   Bloc 5 : effacer un nom à la demande (réservé à l'administrateur).
--   Bloc 6 : vérifications.
--
-- Contrôle manuel : supabase/tests/delete_account_check.sql
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Bloc 1 : un tournoi terminé peut ne plus avoir d'organisateur
-- ----------------------------------------------------------------------------

alter table public.tournaments alter column owner_id drop not null;

do $$
begin
  alter table public.tournaments
    add constraint tournaments_without_owner_are_completed
    check (owner_id is not null or status = 'completed');
exception
  when duplicate_object then null;
end;
$$;

comment on column public.tournaments.owner_id is
  'Organisateur. NULL quand il a supprimé son compte : seul un tournoi terminé '
  'peut rester sans organisateur.';

-- Reprise de 20261226210000, avec une exception de plus au gel : l'organisateur
-- peut disparaître d'un tournoi terminé. Le donner à un autre reste refusé.
create or replace function private.tournament_freeze_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  -- updated_at est écrasé par le trigger tournaments_set_updated_at.
  v_editable_columns text[] :=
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

  if new.owner_id is null then
    v_editable_columns := v_editable_columns || 'owner_id'::text;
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
-- Bloc 2 : un tournoi sans organisateur ni compte relié disparaît
--
-- Plus personne ne pourrait le supprimer. Même règle que pour un match libre.
-- Se déclenche quand le dernier joueur relié se retire ou supprime son compte.
-- ----------------------------------------------------------------------------

create or replace function private.tournament_has_linked_player(p_tournament_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.team_players player
     where player.tournament_id = p_tournament_id
       and player.user_id is not null
  );
$$;

create or replace function private.on_team_player_unlinked()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.tournaments t
   where t.id = new.tournament_id
     and t.owner_id is null
     and not private.tournament_has_linked_player(t.id);
  return null;
end;
$$;

revoke all on function private.tournament_has_linked_player(uuid) from public, anon, authenticated;
revoke all on function private.on_team_player_unlinked() from public, anon, authenticated;

drop trigger if exists team_players_drop_ownerless_tournament on public.team_players;
create trigger team_players_drop_ownerless_tournament
  after update of user_id on public.team_players
  for each row
  when (old.user_id is not null and new.user_id is null)
  execute function private.on_team_player_unlinked();

-- ----------------------------------------------------------------------------
-- Bloc 3 : ce qui se passe quand un compte est supprimé
--
-- Un trigger sur auth.users, pour que la règle soit la même depuis
-- l'application et depuis le tableau de bord Supabase. Il passe AVANT les
-- cascades : sinon celle de tournaments emporterait les tournois terminés, et
-- les noms ne seraient plus reliés à personne.
--
-- Les cascades font le reste : profil, amitiés, blocages, invitations reçues,
-- statistiques, sessions.
-- ----------------------------------------------------------------------------

create or replace function private.deleted_player_name()
returns text
language sql
immutable
set search_path = ''
as $$
  select 'Joueur supprimé';
$$;

create or replace function private.on_account_deleted()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Verrou dans un ordre fixe : attend une saisie, un retrait ou une réponse à
  -- une invitation en cours sur ces tournois.
  perform 1
     from public.tournaments t
    where t.owner_id = old.id
       or exists (
         select 1 from public.team_players player
          where player.tournament_id = t.id and player.user_id = old.id
       )
    order by t.id
      for update;

  -- Son nom : là où il est relié, et là où il n'avait pas encore répondu.
  update public.team_players player
     set user_id = null,
         display_name = private.deleted_player_name()
   where player.user_id = old.id
      or player.id in (
        select invitation.team_player_id
          from public.tournament_invitations invitation
         where invitation.user_id = old.id
      );
  update public.free_match_players player
     set user_id = null,
         display_name = private.deleted_player_name()
   where player.user_id = old.id
      or player.id in (
        select invitation.player_id
          from public.free_match_invitations invitation
         where invitation.user_id = old.id
      );

  -- Ses tournois.
  delete from public.tournaments t
   where t.owner_id = old.id
     and (t.status <> 'completed' or not private.tournament_has_linked_player(t.id));

  -- Les invitations qu'il avait envoyées n'ont plus d'auteur.
  delete from public.tournament_invitations invitation
   using public.tournaments t
   where t.id = invitation.tournament_id
     and t.owner_id = old.id;
  delete from public.free_match_invitations invitation
   using public.free_matches m
   where m.id = invitation.match_id
     and m.created_by = old.id;

  update public.tournaments set owner_id = null where owner_id = old.id;

  -- Le journal des connexions de Supabase garde l'adresse e-mail.
  delete from auth.audit_log_entries entry
   where entry.payload->>'actor_id' = old.id::text
      or entry.payload->'traits'->>'user_id' = old.id::text;

  return old;
end;
$$;

revoke all on function private.deleted_player_name() from public, anon, authenticated;
revoke all on function private.on_account_deleted() from public, anon, authenticated;

drop trigger if exists on_account_deleted on auth.users;
create trigger on_account_deleted
  before delete on auth.users
  for each row
  execute function private.on_account_deleted();

-- ----------------------------------------------------------------------------
-- Bloc 4 : supprimer son propre compte
--
-- Aucun paramètre : on ne supprime que le compte de l'appelant.
-- ----------------------------------------------------------------------------

create or replace function private.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_id uuid := (select auth.uid());
begin
  if v_caller_id is null then
    raise exception 'not_authenticated';
  end if;
  delete from auth.users where id = v_caller_id;
end;
$$;

create or replace function public.delete_my_account()
returns void
language sql
security invoker
set search_path = ''
as $$
  select private.delete_my_account();
$$;

revoke all on function private.delete_my_account() from public, anon;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function private.delete_my_account() to authenticated;
grant execute on function public.delete_my_account() to authenticated;

comment on function public.delete_my_account() is
  'Supprime définitivement le compte de l''appelant. Son nom devient « Joueur '
  'supprimé » ; ses tournois terminés restent sans organisateur si un joueur y '
  'est relié à un compte. Sans effet si le compte n''existe plus. Erreur '
  'typée : not_authenticated.';

-- ----------------------------------------------------------------------------
-- Bloc 5 : effacer un nom à la demande
--
-- Pour une personne sans compte, ou qui s'est retirée d'une partie : la base ne
-- sait plus à qui est ce nom. Se lance depuis le SQL Editor de Supabase, avec
-- l'identifiant qui figure dans le lien de la partie :
--
--   select private.erase_player_name('<identifiant>', 'Nom écrit');
--
-- Le nom d'une équipe peut aussi contenir celui d'un joueur : à vérifier à part.
-- ----------------------------------------------------------------------------

create or replace function private.erase_player_name(p_game_id uuid, p_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_written_name text := lower(trim(p_name));
  v_player_ids uuid[];
begin
  select array_agg(player.id) into v_player_ids
    from (
      select id, display_name from public.team_players
       where tournament_id = p_game_id and user_id is null
      union all
      select id, display_name from public.free_match_players
       where match_id = p_game_id and user_id is null
    ) as player
   where lower(trim(player.display_name)) = v_written_name;

  if v_player_ids is null then
    raise exception 'player_not_found'
      using hint = 'Aucun nom sans compte ne correspond. Un joueur relié à un compte supprime son compte.';
  end if;
  if cardinality(v_player_ids) > 1 then
    raise exception 'several_players_found'
      using hint = 'Deux joueurs portent ce nom dans cette partie : rien n''a été effacé.';
  end if;

  delete from public.tournament_invitations where team_player_id = any (v_player_ids);
  delete from public.free_match_invitations where player_id = any (v_player_ids);
  update public.team_players
     set display_name = private.deleted_player_name()
   where id = any (v_player_ids);
  update public.free_match_players
     set display_name = private.deleted_player_name()
   where id = any (v_player_ids);
end;
$$;

revoke all on function private.erase_player_name(uuid, text) from public, anon, authenticated;

comment on function private.erase_player_name(uuid, text) is
  'Administrateur seulement. Remplace par « Joueur supprimé » un nom sans compte, '
  'dans un tournoi (même terminé) ou un match libre. Erreurs : player_not_found, '
  'several_players_found.';

-- ----------------------------------------------------------------------------
-- Bloc 6 : vérifications
-- ----------------------------------------------------------------------------

do $$
begin
  if has_function_privilege('anon', 'public.delete_my_account()', 'EXECUTE')
     or has_function_privilege('anon', 'private.delete_my_account()', 'EXECUTE') then
    raise exception 'delete_account : anon ne doit pas exécuter delete_my_account';
  end if;
  if has_function_privilege('authenticated', 'private.erase_player_name(uuid, text)', 'EXECUTE')
     or has_function_privilege('anon', 'private.erase_player_name(uuid, text)', 'EXECUTE') then
    raise exception 'delete_account : erase_player_name est réservée à l''administrateur';
  end if;
  if not exists (
    select 1 from pg_trigger
     where tgrelid = 'auth.users'::regclass and tgname = 'on_account_deleted'
  ) then
    raise exception 'delete_account : le trigger de suppression manque';
  end if;
end;
$$;
