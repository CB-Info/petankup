-- ============================================================================
-- 20261227210000_player_consent
-- Pétankup — protéger les joueurs (chantier 5, ticket 2) : accord et retrait.
--
-- Contenu :
--   Bloc 1 : les invitations en attente (tournois et matchs libres).
--   Bloc 2 : inviter à un tournoi, annuler une invitation.
--   Bloc 3 : composer une équipe avec un joueur qui n'a pas encore répondu.
--   Bloc 4 : enregistrer un match libre avec des joueurs à inviter.
--   Bloc 5 : lire, accepter, refuser ses invitations.
--   Bloc 6 : se retirer d'un tournoi ou d'un match libre.
--   Bloc 7 : plus aucune écriture directe qui relie un compte.
--   Bloc 8 : suivi en direct.
--   Bloc 9 : vérifications finales.
--
-- Règle (décision de Clément, 2026-12-27) : personne, même un ami, ne relie le
-- compte d'un autre à une partie sans son accord. L'accord se donne à chaque
-- tournoi et à chaque match libre.
--
-- En attendant la réponse, le nom du joueur est écrit comme celui d'un joueur
-- libre (user_id NULL). L'invitation retient à quelle ligne le relier. Elle
-- n'est lisible que de celui qui invite et, par une fonction, de l'invité :
-- les autres lecteurs ne savent pas qu'un compte est en attente.
--
-- tournament_members ne contient donc que des joueurs qui ont accepté. Les
-- joueurs déjà reliés à un tournoi ou à un match le restent ; ils peuvent se
-- retirer.
--
-- Exception au gel : accepter ou se retirer reste possible sur un tournoi
-- terminé. Seul le lien entre un nom et un compte change, avec les statistiques
-- de ce compte. Les noms, les scores et le classement restent gelés.
--
-- Verrous : les fonctions qui touchent aux joueurs d'un tournoi commencent
-- toutes par verrouiller sa ligne. Sinon, un accord donné pendant que le tournoi
-- se termine n'entrerait dans aucune statistique, et un accord croisé avec une
-- modification d'équipe pourrait bloquer les deux.
--
-- Ordre de mise en ligne : cette migration, puis l'application aussitôt après.
-- Entre les deux, une invitation en attente ne peut pas être acceptée.
--
-- Idempotence : if not exists, create or replace, drop if exists.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Bloc 1 : les invitations en attente
--
-- Une ligne = une réponse attendue. Accepter ou refuser la supprime.
-- ----------------------------------------------------------------------------

create table if not exists public.tournament_invitations (
  id             uuid primary key default extensions.gen_random_uuid(),
  tournament_id  uuid not null references public.tournaments(id) on delete cascade,
  user_id        uuid not null references auth.users(id) on delete cascade,
  -- Le nom écrit dans une équipe, à relier si le joueur accepte. NULL tant que
  -- l'organisateur ne l'a mis dans aucune équipe.
  team_player_id uuid references public.team_players(id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),

  constraint tournament_invitations_one_per_user unique (tournament_id, user_id),
  constraint tournament_invitations_one_per_team_player unique (team_player_id)
);

comment on table public.tournament_invitations is
  'Invitations à un tournoi qui attendent une réponse. Acceptée : le joueur '
  'entre dans tournament_members et son nom est relié à son compte. Lisible de '
  'l''organisateur ; l''invité passe par get_my_invitations.';

create index if not exists tournament_invitations_user_id_idx
  on public.tournament_invitations (user_id);

create table if not exists public.free_match_invitations (
  id          uuid primary key default extensions.gen_random_uuid(),
  match_id    uuid not null references public.free_matches(id) on delete cascade,
  user_id     uuid not null references auth.users(id) on delete cascade,
  player_id   uuid not null references public.free_match_players(id) on delete cascade,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),

  constraint free_match_invitations_one_per_user unique (match_id, user_id),
  constraint free_match_invitations_one_per_player unique (player_id)
);

comment on table public.free_match_invitations is
  'Invitations à relier son compte à un match libre, en attente de réponse. '
  'Lisible du créateur du match ; l''invité passe par get_my_invitations.';

create index if not exists free_match_invitations_user_id_idx
  on public.free_match_invitations (user_id);

drop trigger if exists tournament_invitations_set_updated_at on public.tournament_invitations;
create trigger tournament_invitations_set_updated_at
  before update on public.tournament_invitations
  for each row execute function public.set_updated_at();

drop trigger if exists free_match_invitations_set_updated_at on public.free_match_invitations;
create trigger free_match_invitations_set_updated_at
  before update on public.free_match_invitations
  for each row execute function public.set_updated_at();

alter table public.tournament_invitations enable row level security;
alter table public.free_match_invitations enable row level security;

revoke all on table public.tournament_invitations from public, anon, authenticated;
revoke all on table public.free_match_invitations from public, anon, authenticated;
grant select on table public.tournament_invitations to authenticated;
grant select on table public.free_match_invitations to authenticated;

drop policy if exists "tournament_invitations_select_owner" on public.tournament_invitations;
create policy "tournament_invitations_select_owner"
  on public.tournament_invitations
  for select
  to authenticated
  using (private.tournament_is_owned_by_current_user(tournament_id));

create or replace function private.free_match_is_created_by_current_user(p_match_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.free_matches m
     where m.id = p_match_id
       and m.created_by = (select auth.uid())
  );
$$;

revoke all on function private.free_match_is_created_by_current_user(uuid) from public, anon;
grant execute on function private.free_match_is_created_by_current_user(uuid) to authenticated;

drop policy if exists "free_match_invitations_select_creator" on public.free_match_invitations;
create policy "free_match_invitations_select_creator"
  on public.free_match_invitations
  for select
  to authenticated
  using (private.free_match_is_created_by_current_user(match_id));

-- ----------------------------------------------------------------------------
-- Bloc 2 : inviter, annuler
--
-- Même nom et mêmes refus qu'avant, plus already_invited. La fonction rend
-- l'invitation, plus une ligne de membre : le type change, d'où le drop.
-- ----------------------------------------------------------------------------

drop function if exists public.invite_tournament_member_by_display_name(uuid, text);
drop function if exists private.invite_tournament_member_by_display_name(uuid, text);

create function private.invite_tournament_member_by_display_name(
  p_tournament_id uuid,
  p_display_name text
)
returns public.tournament_invitations
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_id uuid := (select auth.uid());
  v_tournament_status public.tournament_status;
  v_invitee_id uuid;
  v_invitation public.tournament_invitations;
begin
  if v_caller_id is null then
    raise exception 'not_authenticated';
  end if;

  select t.status into v_tournament_status
    from public.tournaments t
   where t.id = p_tournament_id
     and t.owner_id = v_caller_id
     for no key update;
  if not found then
    raise exception 'not_owner';
  end if;

  if v_tournament_status = 'completed' then
    raise exception 'tournament_completed';
  end if;

  select account.user_id into v_invitee_id
    from private.find_account_by_display_name(p_display_name) as account;
  if v_invitee_id is null then
    raise exception 'display_name_not_found';
  end if;

  if v_invitee_id = v_caller_id then
    raise exception 'self_invite';
  end if;

  if exists (
    select 1 from public.tournament_members m
     where m.tournament_id = p_tournament_id and m.user_id = v_invitee_id
  ) then
    raise exception 'already_member';
  end if;

  insert into public.tournament_invitations (tournament_id, user_id)
  values (p_tournament_id, v_invitee_id)
  on conflict (tournament_id, user_id) do nothing
  returning * into v_invitation;
  if v_invitation.id is null then
    raise exception 'already_invited';
  end if;

  return v_invitation;
end;
$$;

revoke all on function private.invite_tournament_member_by_display_name(uuid, text) from public, anon;
grant execute on function private.invite_tournament_member_by_display_name(uuid, text) to authenticated;

create function public.invite_tournament_member_by_display_name(
  p_tournament_id uuid,
  p_display_name text
)
returns public.tournament_invitations
language sql
security invoker
set search_path = ''
as $$
  select private.invite_tournament_member_by_display_name(p_tournament_id, p_display_name);
$$;

revoke all on function public.invite_tournament_member_by_display_name(uuid, text) from public, anon;
grant execute on function public.invite_tournament_member_by_display_name(uuid, text) to authenticated;

comment on function public.invite_tournament_member_by_display_name(uuid, text) is
  'Invite un joueur par son pseudo exact. Il n''entre dans le tournoi qu''en '
  'acceptant. Erreurs typées : not_authenticated, not_owner, '
  'tournament_completed, display_name_not_found, self_invite, already_member, '
  'already_invited.';

-- Le nom déjà écrit dans une équipe y reste, comme joueur libre. Invitation
-- introuvable (réponse arrivée entre-temps) : rien à faire.
create or replace function private.cancel_tournament_invitation(p_invitation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_id uuid := (select auth.uid());
  v_tournament_id uuid;
begin
  if v_caller_id is null then
    raise exception 'not_authenticated';
  end if;

  select invitation.tournament_id into v_tournament_id
    from public.tournament_invitations invitation
   where invitation.id = p_invitation_id;
  if not found then
    return;
  end if;

  perform 1 from public.tournaments t
    where t.id = v_tournament_id and t.owner_id = v_caller_id
      for no key update;
  if not found then
    raise exception 'not_owner';
  end if;

  delete from public.tournament_invitations where id = p_invitation_id;
end;
$$;

revoke all on function private.cancel_tournament_invitation(uuid) from public, anon;
grant execute on function private.cancel_tournament_invitation(uuid) to authenticated;

create or replace function public.cancel_tournament_invitation(p_invitation_id uuid)
returns void
language sql
security invoker
set search_path = ''
as $$
  select private.cancel_tournament_invitation(p_invitation_id);
$$;

revoke all on function public.cancel_tournament_invitation(uuid) from public, anon;
grant execute on function public.cancel_tournament_invitation(uuid) to authenticated;

comment on function public.cancel_tournament_invitation(uuid) is
  'L''organisateur annule une invitation sans réponse. Sans effet si elle '
  'n''existe plus. Erreurs typées : not_authenticated, not_owner.';

-- ----------------------------------------------------------------------------
-- Bloc 3 : les joueurs d'une équipe
--
-- Le lot de joueurs était écrit deux fois, à la création et à la modification ;
-- il l'est maintenant ici. Un joueur désigné par son compte est :
--   - l'organisateur ou un joueur qui a accepté : relié tout de suite ;
--   - un invité sans réponse : son nom seul est écrit, et son invitation
--     retient la ligne à relier ;
--   - quelqu'un d'autre : refusé.
-- ----------------------------------------------------------------------------

create or replace function private.insert_team_players(
  p_team_id uuid,
  p_tournament_id uuid,
  p_players jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_player jsonb;
  v_user_id uuid;
  v_display_name text;
  v_account_is_in_tournament boolean;
  v_invitation public.tournament_invitations;
  v_team_player_id uuid;
begin
  for v_player in select value from jsonb_array_elements(p_players)
  loop
    v_user_id := nullif(v_player->>'user_id', '')::uuid;

    if v_user_id is null then
      insert into public.team_players (team_id, tournament_id, user_id, display_name)
      values (p_team_id, p_tournament_id, null, left(trim(v_player->>'display_name'), 50));
      continue;
    end if;

    v_account_is_in_tournament :=
      exists (
        select 1 from public.tournaments t
         where t.id = p_tournament_id and t.owner_id = v_user_id
      )
      or exists (
        select 1 from public.tournament_members m
         where m.tournament_id = p_tournament_id and m.user_id = v_user_id
      );

    select * into v_invitation
      from public.tournament_invitations invitation
     where invitation.tournament_id = p_tournament_id
       and invitation.user_id = v_user_id;

    if not v_account_is_in_tournament and v_invitation.id is null then
      raise exception 'player_not_in_tournament';
    end if;

    select p.display_name into v_display_name
      from public.profiles p
     where p.id = v_user_id;
    if v_display_name is null then
      raise exception 'player_user_not_found';
    end if;

    if v_account_is_in_tournament then
      insert into public.team_players (team_id, tournament_id, user_id, display_name)
      values (p_team_id, p_tournament_id, v_user_id, v_display_name);
      continue;
    end if;

    -- L'index unique des joueurs reliés ne voit pas un joueur en attente.
    if v_invitation.team_player_id is not null then
      raise exception 'player_already_in_team';
    end if;

    insert into public.team_players (team_id, tournament_id, user_id, display_name)
    values (p_team_id, p_tournament_id, null, v_display_name)
    returning id into v_team_player_id;

    update public.tournament_invitations
       set team_player_id = v_team_player_id
     where id = v_invitation.id;
  end loop;
end;
$$;

revoke all on function private.insert_team_players(uuid, uuid, jsonb) from public, anon, authenticated;

create or replace function private.create_team_with_players(
  p_tournament_id uuid,
  p_name text,
  p_players jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_id uuid := (select auth.uid());
  v_team_id uuid;
begin
  if v_caller_id is null then
    raise exception 'not_authenticated';
  end if;

  perform 1 from public.tournaments t
    where t.id = p_tournament_id and t.owner_id = v_caller_id
      for no key update;
  if not found then
    raise exception 'not_owner';
  end if;

  if private.tournament_is_frozen(p_tournament_id) then
    raise exception 'tournament_completed';
  end if;

  if p_players is null
     or jsonb_typeof(p_players) <> 'array'
     or jsonb_array_length(p_players) < 1
     or jsonb_array_length(p_players) > 3 then
    raise exception 'invalid_player_count';
  end if;

  insert into public.teams (tournament_id, name)
  values (p_tournament_id, p_name)
  returning id into v_team_id;

  perform private.insert_team_players(v_team_id, p_tournament_id, p_players);

  return v_team_id;
end;
$$;

create or replace function private.update_team_with_players(
  p_team_id uuid,
  p_name text,
  p_players jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_id uuid := (select auth.uid());
  v_tournament_id uuid;
begin
  if v_caller_id is null then
    raise exception 'not_authenticated';
  end if;

  select t.tournament_id into v_tournament_id
    from public.teams t
   where t.id = p_team_id;
  if v_tournament_id is null then
    raise exception 'team_not_found';
  end if;

  perform 1 from public.tournaments t
    where t.id = v_tournament_id and t.owner_id = v_caller_id
      for no key update;
  if not found then
    raise exception 'not_owner';
  end if;

  if private.tournament_is_frozen(v_tournament_id) then
    raise exception 'tournament_completed';
  end if;

  if p_players is null
     or jsonb_typeof(p_players) <> 'array'
     or jsonb_array_length(p_players) < 1
     or jsonb_array_length(p_players) > 3 then
    raise exception 'invalid_player_count';
  end if;

  update public.teams set name = p_name where id = p_team_id;

  -- Détache aussi les invitations des lignes remplacées (on delete set null).
  delete from public.team_players where team_id = p_team_id;

  perform private.insert_team_players(p_team_id, v_tournament_id, p_players);

  return p_team_id;
end;
$$;

-- ----------------------------------------------------------------------------
-- Bloc 4 : le match libre
--
-- Reprise de 20260828150000. Seule la dernière boucle change : le créateur est
-- relié tout de suite, les autres comptes reçoivent une invitation.
-- ----------------------------------------------------------------------------

create or replace function private.create_free_match(
  p_played_on date,
  p_visibility public.free_match_visibility,
  p_score_a integer,
  p_score_b integer,
  p_players jsonb
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_id uuid;
  v_match_id uuid;
  v_player jsonb;
  v_side text;
  v_user_id uuid;
  v_display_name text;
  v_player_is_caller boolean;
  v_player_id uuid;
  v_side_a_count integer := 0;
  v_side_b_count integer := 0;
  v_linked_account_ids uuid[] := '{}';
  v_distinct_linked_account_count integer;
  v_today_in_paris date := (timezone('Europe/Paris', now()))::date;
begin
  v_caller_id := (select auth.uid());
  if v_caller_id is null then
    raise exception 'not_authenticated';
  end if;

  if p_players is null
     or jsonb_typeof(p_players) <> 'array'
     or jsonb_array_length(p_players) < 1 then
    raise exception 'invalid_players';
  end if;

  -- Première passe : forme du payload (camp, nom des joueurs libres), comptes
  -- par camp, comptes désignés.
  for v_player in select value from jsonb_array_elements(p_players)
  loop
    v_side := v_player->>'side';
    if v_side is null or v_side not in ('A', 'B') then
      raise exception 'invalid_side';
    end if;

    if v_side = 'A' then
      v_side_a_count := v_side_a_count + 1;
    else
      v_side_b_count := v_side_b_count + 1;
    end if;

    v_user_id := nullif(v_player->>'user_id', '')::uuid;
    if v_user_id is not null then
      v_linked_account_ids := array_append(v_linked_account_ids, v_user_id);
    elsif coalesce(trim(v_player->>'display_name'), '') = '' then
      raise exception 'invalid_display_name';
    end if;
  end loop;

  -- Le créateur doit être un participant à compte (D6).
  if not (v_caller_id = any(v_linked_account_ids)) then
    raise exception 'not_participant';
  end if;

  -- 1 à 3 participants par camp, indépendamment (S9).
  if v_side_a_count not between 1 and 3
     or v_side_b_count not between 1 and 3 then
    raise exception 'invalid_side_count';
  end if;

  -- Camps équilibrés (S9 révisée le 2026-08-28) : un match libre se joue en
  -- tête-à-tête, doublette ou triplette — même effectif des deux côtés. La
  -- règle 1..3 ci-dessus se vérifie d'abord : un 4c4 échoue pour effectif.
  if v_side_a_count <> v_side_b_count then
    raise exception 'unbalanced_sides';
  end if;

  -- Un compte une seule fois par match, tous camps confondus (§3.2).
  select count(distinct linked_account_id)
    into v_distinct_linked_account_count
    from unnest(v_linked_account_ids) as linked_account_id;
  if v_distinct_linked_account_count <> array_length(v_linked_account_ids, 1) then
    raise exception 'duplicate_player';
  end if;

  -- Règle de score stricte : vainqueur à 13 exactement, perdant entre 0 et 12.
  if p_score_a is null or p_score_b is null
     or greatest(p_score_a, p_score_b) <> 13
     or least(p_score_a, p_score_b) not between 0 and 12 then
    raise exception 'invalid_score';
  end if;

  -- Date de jeu jamais future (S11), en date de Paris.
  if p_played_on > v_today_in_paris then
    raise exception 'invalid_played_on';
  end if;

  insert into public.free_matches (created_by, played_on, score_a, score_b, visibility)
  values (
    v_caller_id,
    coalesce(p_played_on, v_today_in_paris),
    p_score_a,
    p_score_b,
    coalesce(p_visibility, 'private')
  )
  returning id into v_match_id;

  for v_player in select value from jsonb_array_elements(p_players)
  loop
    v_user_id := nullif(v_player->>'user_id', '')::uuid;
    v_player_is_caller := v_user_id is not distinct from v_caller_id;

    if v_user_id is not null then
      select p.display_name into v_display_name
        from public.profiles p
       where p.id = v_user_id;
      if v_display_name is null then
        raise exception 'player_user_not_found';
      end if;
    else
      v_display_name := left(trim(v_player->>'display_name'), 50);
    end if;

    insert into public.free_match_players (match_id, side, user_id, display_name)
    values (
      v_match_id,
      (v_player->>'side')::public.free_match_side,
      case when v_player_is_caller then v_caller_id end,
      v_display_name
    )
    returning id into v_player_id;

    if v_user_id is not null and not v_player_is_caller then
      insert into public.free_match_invitations (match_id, user_id, player_id)
      values (v_match_id, v_user_id, v_player_id);
    end if;
  end loop;

  return v_match_id;
end;
$$;

comment on function public.create_free_match(date, public.free_match_visibility, integer, integer, jsonb) is
  'Crée un match libre et ses joueurs, tout ou rien. L''appelant y joue, relié '
  'à son compte ; les autres comptes désignés sont écrits par leur pseudo et '
  'reçoivent une invitation. Erreurs typées : not_authenticated, '
  'invalid_players, invalid_side, invalid_display_name, not_participant, '
  'invalid_side_count, unbalanced_sides, duplicate_player, invalid_score, '
  'invalid_played_on, player_user_not_found.';

-- Un compte relié après coup entre dans ses statistiques. Le chemin inverse
-- existe déjà (free_match_players_drop_orphan_on_unlink).
drop trigger if exists free_match_players_materialize_on_link on public.free_match_players;
create trigger free_match_players_materialize_on_link
  after update of user_id on public.free_match_players
  for each row
  when (old.user_id is null and new.user_id is not null)
  execute function private.on_free_match_player_inserted();

-- Le créateur qui s'est retiré de son match privé doit encore le voir pour
-- pouvoir le supprimer.
create or replace function private.free_match_is_visible_to_current_user(p_match_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.free_matches m
     where m.id = p_match_id
       and (
         m.visibility = 'public'
         or m.created_by = (select auth.uid())
         or exists (
           select 1
             from public.free_match_players p
            where p.match_id = m.id
              and p.user_id = (select auth.uid())
         )
       )
  );
$$;

-- ----------------------------------------------------------------------------
-- Bloc 5 : lire, accepter, refuser
--
-- L'invité ne peut pas encore lire un tournoi ou un match privé : la fonction
-- lui rend de quoi décider, et rien de plus.
-- ----------------------------------------------------------------------------

create or replace function private.get_my_invitations()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_caller_id uuid := (select auth.uid());
begin
  if v_caller_id is null then
    raise exception 'not_authenticated';
  end if;

  return jsonb_build_object(
    'tournaments', (
      select coalesce(jsonb_agg(
               jsonb_build_object(
                 'id', invitation.id,
                 'tournament_id', t.id,
                 'tournament_name', t.name,
                 'date', t.date,
                 'location', t.location,
                 'status', t.status,
                 'visibility', t.visibility,
                 'organizer_name', organizer.display_name,
                 'team_name', team.name
               ) order by invitation.created_at desc, invitation.id
             ), '[]'::jsonb)
        from public.tournament_invitations invitation
        join public.tournaments t on t.id = invitation.tournament_id
        left join public.profiles organizer on organizer.id = t.owner_id
        left join public.team_players player on player.id = invitation.team_player_id
        left join public.teams team on team.id = player.team_id
       where invitation.user_id = v_caller_id
    ),
    'free_matches', (
      select coalesce(jsonb_agg(
               jsonb_build_object(
                 'id', invitation.id,
                 'match_id', m.id,
                 'played_on', m.played_on,
                 'score_a', m.score_a,
                 'score_b', m.score_b,
                 'visibility', m.visibility,
                 'creator_name', creator.display_name,
                 'players', (
                   select jsonb_agg(
                            jsonb_build_object(
                              'side', player.side,
                              'display_name',
                              coalesce(profile.display_name, player.display_name)
                            ) order by player.side, player.created_at, player.id
                          )
                     from public.free_match_players player
                     left join public.profiles profile on profile.id = player.user_id
                    where player.match_id = m.id
                 )
               ) order by invitation.created_at desc, invitation.id
             ), '[]'::jsonb)
        from public.free_match_invitations invitation
        join public.free_matches m on m.id = invitation.match_id
        left join public.profiles creator on creator.id = m.created_by
       where invitation.user_id = v_caller_id
    )
  );
end;
$$;

-- Le nom écrit est relié au compte. Tournoi terminé : le résultat entre dans
-- les statistiques du joueur ; ceux des autres sont recalculés à l'identique.
create or replace function private.accept_tournament_invitation(p_invitation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_id uuid := (select auth.uid());
  v_tournament public.tournaments;
  v_invitation public.tournament_invitations;
begin
  if v_caller_id is null then
    raise exception 'not_authenticated';
  end if;

  select t.* into v_tournament
    from public.tournaments t
    join public.tournament_invitations invitation on invitation.tournament_id = t.id
   where invitation.id = p_invitation_id
     and invitation.user_id = v_caller_id
     for no key update of t;

  delete from public.tournament_invitations
   where id = p_invitation_id
     and user_id = v_caller_id
  returning * into v_invitation;
  if v_tournament.id is null or v_invitation.id is null then
    raise exception 'invitation_not_found';
  end if;

  insert into public.tournament_members (tournament_id, user_id)
  values (v_invitation.tournament_id, v_caller_id)
  on conflict (tournament_id, user_id) do nothing;

  if v_invitation.team_player_id is null then
    return;
  end if;

  update public.team_players
     set user_id = v_caller_id
   where id = v_invitation.team_player_id;

  if v_tournament.status = 'completed' then
    perform private.materialize_tournament_results(v_tournament.id, v_tournament.completed_at);
  end if;
end;
$$;

-- Le nom écrit dans une équipe y reste, comme joueur libre.
create or replace function private.refuse_tournament_invitation(p_invitation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'not_authenticated';
  end if;

  delete from public.tournament_invitations
   where id = p_invitation_id
     and user_id = (select auth.uid());
end;
$$;

create or replace function private.accept_free_match_invitation(p_invitation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_id uuid := (select auth.uid());
  v_player_id uuid;
begin
  if v_caller_id is null then
    raise exception 'not_authenticated';
  end if;

  -- Le retrait du dernier joueur relié supprime le match : même verrou que
  -- on_free_match_player_unlinked, pour ne pas s'y relier au même moment.
  perform 1
     from public.free_matches m
     join public.free_match_invitations invitation on invitation.match_id = m.id
    where invitation.id = p_invitation_id
      and invitation.user_id = v_caller_id
      for update of m;

  delete from public.free_match_invitations
   where id = p_invitation_id
     and user_id = v_caller_id
  returning player_id into v_player_id;
  if v_player_id is null then
    raise exception 'invitation_not_found';
  end if;

  update public.free_match_players
     set user_id = v_caller_id
   where id = v_player_id;
end;
$$;

create or replace function private.refuse_free_match_invitation(p_invitation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'not_authenticated';
  end if;

  delete from public.free_match_invitations
   where id = p_invitation_id
     and user_id = (select auth.uid());
end;
$$;

-- ----------------------------------------------------------------------------
-- Bloc 6 : se retirer
--
-- Le pseudo reste écrit (décision de Clément, 2026-12-27), sans lien vers le
-- compte. On écrit le pseudo actuel : c'est celui que tout le monde lisait, et
-- le nom enregistré au départ peut être un vrai nom, abandonné depuis.
-- Sans effet si le compte n'est relié à rien.
-- ----------------------------------------------------------------------------

create or replace function private.leave_tournament(p_tournament_id uuid)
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

  perform 1 from public.tournaments t
    where t.id = p_tournament_id
      for no key update;

  update public.team_players player
     set user_id = null,
         display_name = coalesce(
           (select profile.display_name from public.profiles profile
             where profile.id = v_caller_id),
           player.display_name
         )
   where player.tournament_id = p_tournament_id
     and player.user_id = v_caller_id;

  delete from public.tournament_members
   where tournament_id = p_tournament_id
     and user_id = v_caller_id;

  delete from public.user_tournament_results
   where tournament_id = p_tournament_id
     and user_id = v_caller_id;
  if found then
    perform private.recompute_user_stats(v_caller_id);
  end if;
end;
$$;

-- Les statistiques, et la suppression d'un match sans plus aucun compte relié,
-- sont l'affaire du trigger free_match_players_drop_orphan_on_unlink.
create or replace function private.leave_free_match(p_match_id uuid)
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

  perform 1 from public.free_matches m
    where m.id = p_match_id
      for update;

  update public.free_match_players player
     set user_id = null,
         display_name = coalesce(
           (select profile.display_name from public.profiles profile
             where profile.id = v_caller_id),
           player.display_name
         )
   where player.match_id = p_match_id
     and player.user_id = v_caller_id;
end;
$$;

revoke all on function private.get_my_invitations() from public, anon;
revoke all on function private.accept_tournament_invitation(uuid) from public, anon;
revoke all on function private.refuse_tournament_invitation(uuid) from public, anon;
revoke all on function private.accept_free_match_invitation(uuid) from public, anon;
revoke all on function private.refuse_free_match_invitation(uuid) from public, anon;
revoke all on function private.leave_tournament(uuid) from public, anon;
revoke all on function private.leave_free_match(uuid) from public, anon;
grant execute on function private.get_my_invitations() to authenticated;
grant execute on function private.accept_tournament_invitation(uuid) to authenticated;
grant execute on function private.refuse_tournament_invitation(uuid) to authenticated;
grant execute on function private.accept_free_match_invitation(uuid) to authenticated;
grant execute on function private.refuse_free_match_invitation(uuid) to authenticated;
grant execute on function private.leave_tournament(uuid) to authenticated;
grant execute on function private.leave_free_match(uuid) to authenticated;

create or replace function public.get_my_invitations()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select private.get_my_invitations();
$$;

create or replace function public.accept_tournament_invitation(p_invitation_id uuid)
returns void
language sql
security invoker
set search_path = ''
as $$
  select private.accept_tournament_invitation(p_invitation_id);
$$;

create or replace function public.refuse_tournament_invitation(p_invitation_id uuid)
returns void
language sql
security invoker
set search_path = ''
as $$
  select private.refuse_tournament_invitation(p_invitation_id);
$$;

create or replace function public.accept_free_match_invitation(p_invitation_id uuid)
returns void
language sql
security invoker
set search_path = ''
as $$
  select private.accept_free_match_invitation(p_invitation_id);
$$;

create or replace function public.refuse_free_match_invitation(p_invitation_id uuid)
returns void
language sql
security invoker
set search_path = ''
as $$
  select private.refuse_free_match_invitation(p_invitation_id);
$$;

create or replace function public.leave_tournament(p_tournament_id uuid)
returns void
language sql
security invoker
set search_path = ''
as $$
  select private.leave_tournament(p_tournament_id);
$$;

create or replace function public.leave_free_match(p_match_id uuid)
returns void
language sql
security invoker
set search_path = ''
as $$
  select private.leave_free_match(p_match_id);
$$;

revoke all on function public.get_my_invitations() from public, anon;
revoke all on function public.accept_tournament_invitation(uuid) from public, anon;
revoke all on function public.refuse_tournament_invitation(uuid) from public, anon;
revoke all on function public.accept_free_match_invitation(uuid) from public, anon;
revoke all on function public.refuse_free_match_invitation(uuid) from public, anon;
revoke all on function public.leave_tournament(uuid) from public, anon;
revoke all on function public.leave_free_match(uuid) from public, anon;
grant execute on function public.get_my_invitations() to authenticated;
grant execute on function public.accept_tournament_invitation(uuid) to authenticated;
grant execute on function public.refuse_tournament_invitation(uuid) to authenticated;
grant execute on function public.accept_free_match_invitation(uuid) to authenticated;
grant execute on function public.refuse_free_match_invitation(uuid) to authenticated;
grant execute on function public.leave_tournament(uuid) to authenticated;
grant execute on function public.leave_free_match(uuid) to authenticated;

comment on function public.get_my_invitations() is
  'Les invitations de l''appelant qui attendent sa réponse, aux tournois et aux '
  'matchs libres, avec de quoi décider. Erreur typée : not_authenticated.';
comment on function public.accept_tournament_invitation(uuid) is
  'Entre dans le tournoi et relie le nom écrit dans une équipe, même tournoi '
  'terminé. Erreurs typées : not_authenticated, invitation_not_found.';
comment on function public.refuse_tournament_invitation(uuid) is
  'Refuse une invitation. Sans effet si elle n''existe plus.';
comment on function public.accept_free_match_invitation(uuid) is
  'Relie son compte à un match libre. Erreurs typées : not_authenticated, '
  'invitation_not_found.';
comment on function public.refuse_free_match_invitation(uuid) is
  'Refuse une invitation. Sans effet si elle n''existe plus.';
comment on function public.leave_tournament(uuid) is
  'Retire son compte d''un tournoi, même terminé. Le pseudo reste écrit ; les '
  'scores, le classement et les statistiques des autres ne changent pas.';
comment on function public.leave_free_match(uuid) is
  'Retire son compte d''un match libre. Le pseudo reste écrit. Le match est '
  'supprimé s''il n''a plus aucun joueur relié à un compte.';

-- ----------------------------------------------------------------------------
-- Bloc 7 : plus d'écriture directe
--
-- L'organisateur pouvait ajouter un membre, ou relier n'importe quel compte à
-- une équipe, sans passer par les fonctions ci-dessus. L'application ne s'en
-- sert pas.
-- ----------------------------------------------------------------------------

drop policy if exists "tournament_members_insert_owner" on public.tournament_members;
drop policy if exists "team_players_modify_owner" on public.team_players;

revoke all on table public.tournament_members from public, anon, authenticated;
revoke all on table public.team_players from public, anon, authenticated;
grant select on table public.tournament_members to authenticated;
grant select on table public.team_players to authenticated;

-- ----------------------------------------------------------------------------
-- Bloc 8 : suivi en direct
--
-- Accepter, refuser ou se retirer change une équipe ou la liste des invités
-- sans toucher à la table teams.
-- ----------------------------------------------------------------------------

drop trigger if exists team_players_announce_link_change on public.team_players;
create trigger team_players_announce_link_change
  after update of user_id on public.team_players
  for each row execute function private.on_tournament_row_changed();

drop trigger if exists tournament_members_announce_change on public.tournament_members;
create trigger tournament_members_announce_change
  after insert or delete on public.tournament_members
  for each row execute function private.on_tournament_row_changed();

drop trigger if exists tournament_invitations_announce_change on public.tournament_invitations;
create trigger tournament_invitations_announce_change
  after insert or delete on public.tournament_invitations
  for each row execute function private.on_tournament_row_changed();

-- ----------------------------------------------------------------------------
-- Bloc 9 : vérifications finales — toute anomalie annule la migration.
-- ----------------------------------------------------------------------------

do $$
declare
  v_guarded_table text;
begin
  foreach v_guarded_table in array array[
    'public.tournament_members',
    'public.team_players',
    'public.free_match_players',
    'public.tournament_invitations',
    'public.free_match_invitations'
  ]
  loop
    if has_table_privilege('authenticated', v_guarded_table, 'INSERT, UPDATE, DELETE, TRUNCATE')
       or has_any_column_privilege('authenticated', v_guarded_table, 'INSERT, UPDATE')
       or has_table_privilege('anon', v_guarded_table, 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE') then
      raise exception 'player_consent: écriture directe encore possible sur %', v_guarded_table;
    end if;
  end loop;

  if has_function_privilege('authenticated', 'private.insert_team_players(uuid, uuid, jsonb)', 'EXECUTE') then
    raise exception 'player_consent: insert_team_players ouverte à l''application';
  end if;
end;
$$;

notify pgrst, 'reload schema';
