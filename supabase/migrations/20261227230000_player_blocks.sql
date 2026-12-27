-- ============================================================================
-- 20261227230000_player_blocks
-- Pétankup — bloquer un joueur, et ce qu'un profil montre à un inconnu.
--
--   Bloc 1 : les blocages (table fermée, écrite par RPC).
--   Bloc 2 : les règles partagées.
--   Bloc 3 : bloquer et débloquer.
--   Bloc 4 : demande d'ami, invitation et match libre refusés entre deux
--            joueurs dont l'un a bloqué l'autre.
--   Bloc 5 : contenu du profil fermé à la personne bloquée ; noms masqués dans
--            le journal pour un inconnu.
--   Bloc 6 : un nouveau profil est privé ; le joueur confirme une fois son
--            pseudo et ce réglage.
--
-- La personne bloquée n'est pas prévenue : son écran montre un profil privé.
-- Si elle insiste, elle reçoit player_unavailable. Un tournoi public et une
-- partie déjà commune lui restent lisibles.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Bloc 1 : les blocages
-- ----------------------------------------------------------------------------

create table if not exists public.player_blocks (
  blocker_id uuid not null references auth.users(id) on delete cascade,
  blocked_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  constraint player_blocks_two_players check (blocker_id <> blocked_id)
);

create index if not exists player_blocks_blocked_id_idx
  on public.player_blocks (blocked_id);

comment on table public.player_blocks is
  'Qui a bloqué qui. Fermée aux rôles de l''application : une lecture directe '
  'dirait à une personne qu''elle est bloquée. Lecture par get_friendships, '
  'écriture par block_player et unblock_player.';

alter table public.player_blocks enable row level security;
revoke all on table public.player_blocks from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- Bloc 2 : les règles partagées
-- ----------------------------------------------------------------------------

create or replace function private.players_are_friends(
  p_first_user_id uuid,
  p_second_user_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.friendships f
     where f.user_low_id = least(p_first_user_id, p_second_user_id)
       and f.user_high_id = greatest(p_first_user_id, p_second_user_id)
       and f.status = 'accepted'
  );
$$;

create or replace function private.current_user_is_blocked_by(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.player_blocks b
     where b.blocker_id = p_user_id
       and b.blocked_id = (select auth.uid())
  );
$$;

-- Bloquer et inviter la même personne passent l'un après l'autre : sans ce
-- verrou, une invitation partie au même instant survivrait au blocage.
create or replace function private.lock_player_pair(
  p_first_user_id uuid,
  p_second_user_id uuid
)
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  select pg_advisory_xact_lock(
    hashtextextended(
      'player_pair:' || least(p_first_user_id, p_second_user_id)
        || ':' || greatest(p_first_user_id, p_second_user_id),
      0
    )
  );
$$;

create or replace function private.refuse_if_players_are_blocked(
  p_caller_id uuid,
  p_target_id uuid
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform private.lock_player_pair(p_caller_id, p_target_id);

  -- Son propre blocage d'abord : il se dit sans rien révéler de l'autre.
  if exists (
    select 1 from public.player_blocks b
     where b.blocker_id = p_caller_id and b.blocked_id = p_target_id
  ) then
    raise exception 'player_blocked';
  end if;

  if exists (
    select 1 from public.player_blocks b
     where b.blocker_id = p_target_id and b.blocked_id = p_caller_id
  ) then
    raise exception 'player_unavailable';
  end if;
end;
$$;

revoke all on function private.players_are_friends(uuid, uuid) from public, anon, authenticated;
revoke all on function private.current_user_is_blocked_by(uuid) from public, anon, authenticated;
revoke all on function private.lock_player_pair(uuid, uuid) from public, anon, authenticated;
revoke all on function private.refuse_if_players_are_blocked(uuid, uuid) from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- Bloc 3 : bloquer et débloquer
--
-- L'amitié, la demande et les invitations sans réponse entre les deux joueurs
-- disparaissent. Débloquer ne les rend pas. Le nom déjà écrit dans une équipe
-- ou un match y reste, comme après un refus.
-- ----------------------------------------------------------------------------

create or replace function private.block_player(p_user_id uuid)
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
  if p_user_id = v_caller_id then
    raise exception 'self_block';
  end if;
  if not exists (select 1 from public.profiles p where p.id = p_user_id) then
    raise exception 'player_not_found';
  end if;

  perform private.lock_player_pair(v_caller_id, p_user_id);

  insert into public.player_blocks (blocker_id, blocked_id)
  values (v_caller_id, p_user_id)
  on conflict (blocker_id, blocked_id) do nothing;

  delete from public.friendships f
   where f.user_low_id = least(v_caller_id, p_user_id)
     and f.user_high_id = greatest(v_caller_id, p_user_id);

  delete from public.tournament_invitations invitation
   using public.tournaments t
   where t.id = invitation.tournament_id
     and (
       (t.owner_id = p_user_id and invitation.user_id = v_caller_id)
       or (t.owner_id = v_caller_id and invitation.user_id = p_user_id)
     );

  delete from public.free_match_invitations invitation
   using public.free_matches m
   where m.id = invitation.match_id
     and (
       (m.created_by = p_user_id and invitation.user_id = v_caller_id)
       or (m.created_by = v_caller_id and invitation.user_id = p_user_id)
     );
end;
$$;

create or replace function private.unblock_player(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'not_authenticated';
  end if;

  delete from public.player_blocks b
   where b.blocker_id = (select auth.uid())
     and b.blocked_id = p_user_id;
end;
$$;

create or replace function public.block_player(p_user_id uuid)
returns void
language sql
security invoker
set search_path = ''
as $$
  select private.block_player(p_user_id);
$$;

create or replace function public.unblock_player(p_user_id uuid)
returns void
language sql
security invoker
set search_path = ''
as $$
  select private.unblock_player(p_user_id);
$$;

revoke all on function private.block_player(uuid) from public, anon;
revoke all on function private.unblock_player(uuid) from public, anon;
revoke all on function public.block_player(uuid) from public, anon;
revoke all on function public.unblock_player(uuid) from public, anon;
grant execute on function private.block_player(uuid) to authenticated;
grant execute on function private.unblock_player(uuid) to authenticated;
grant execute on function public.block_player(uuid) to authenticated;
grant execute on function public.unblock_player(uuid) to authenticated;

comment on function public.block_player(uuid) is
  'Bloque un joueur : plus de demande d''ami, d''invitation ni d''accès au '
  'contenu du profil. Retire l''amitié, la demande et les invitations sans '
  'réponse entre les deux. Sans effet si déjà bloqué. Erreurs typées : '
  'not_authenticated, self_block, player_not_found.';
comment on function public.unblock_player(uuid) is
  'Lève son propre blocage. Sans effet s''il n''existe pas. Erreur typée : '
  'not_authenticated.';

-- ----------------------------------------------------------------------------
-- Bloc 4 : les refus entre deux joueurs
--
-- Reprise de 20260901180000 (request_friendship, get_friendships) et de
-- 20261227210000 (invitation, match libre). Seuls l'appel à
-- refuse_if_players_are_blocked et la liste « blocked » sont ajoutés.
-- ----------------------------------------------------------------------------

create or replace function private.request_friendship(p_display_name text)
returns public.friendship_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_id uuid;
  v_target_id uuid;
  v_low_id uuid;
  v_high_id uuid;
  v_status public.friendship_status;
  v_requester_id uuid;
begin
  -- 1. Identité du caller.
  v_caller_id := (select auth.uid());
  if v_caller_id is null then
    raise exception 'not_authenticated';
  end if;

  -- 2. Lookup de l'autre par pseudo : règle de recherche partagée (même
  -- mécanisme que le sélecteur — normalisation de l'unicité D.1).
  select account.user_id
    into v_target_id
    from private.find_account_by_display_name(p_display_name) as account;
  if v_target_id is null then
    raise exception 'display_name_not_found';
  end if;

  -- 3. Refus auto-demande (F6 — la contrainte ordered_pair est le filet).
  if v_target_id = v_caller_id then
    raise exception 'self_request';
  end if;

  perform private.refuse_if_players_are_blocked(v_caller_id, v_target_id);

  -- 4. La ligne du duo, verrouillée : l'ordre déterministe (F1) fait que
  -- les deux sens de demande retombent sur la même ligne.
  v_low_id := least(v_caller_id, v_target_id);
  v_high_id := greatest(v_caller_id, v_target_id);

  select f.status, f.requester_id
    into v_status, v_requester_id
    from public.friendships f
   where f.user_low_id = v_low_id
     and f.user_high_id = v_high_id
     for update;

  if v_status = 'accepted' then
    raise exception 'already_friends';
  end if;

  if v_status = 'pending' and v_requester_id = v_caller_id then
    raise exception 'already_requested';
  end if;

  -- 5. Demandes croisées (F5/A7) : l'autre avait déjà demandé — la seconde
  -- demande ACCEPTE la ligne existante, elle ne crée pas de doublon.
  if v_status = 'pending' then
    update public.friendships
       set status = 'accepted'
     where user_low_id = v_low_id
       and user_high_id = v_high_id;
    return 'accepted';
  end if;

  -- 6. Première demande du duo : INSERT pending, en interceptant la
  -- contrainte unique (course concurrente entre le SELECT et l'INSERT —
  -- cf. en-tête ; auto-réparant au rappel).
  begin
    insert into public.friendships (user_low_id, user_high_id, requester_id)
    values (v_low_id, v_high_id, v_caller_id);
  exception
    when unique_violation then
      raise exception 'already_requested';
  end;

  return 'pending';
end;
$$;

comment on function public.request_friendship(text) is
  'Envoie une demande d''ami au compte qui porte exactement ce pseudo. Si '
  'l''autre avait déjà demandé, l''appel accepte sa demande. Rend le statut '
  'obtenu : pending ou accepted. Erreurs typées : not_authenticated, '
  'display_name_not_found, self_request, player_blocked, player_unavailable, '
  'already_requested, already_friends.';

create or replace function private.get_friendships()
returns json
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

  return json_build_object(
    'friends', coalesce(
      (
        select json_agg(
          json_build_object(
            'user_id', friend_profile.id,
            'display_name', friend_profile.display_name
          )
          -- Tri TOTAL : alphabétique insensible à la casse (normalisation
          -- de l'unicité D.1), id en dernier.
          order by lower(friend_profile.display_name), friend_profile.id
        )
        from public.friendships f
        join public.profiles friend_profile
          on friend_profile.id = case
               when f.user_low_id = v_caller_id then f.user_high_id
               else f.user_low_id
             end
        where v_caller_id in (f.user_low_id, f.user_high_id)
          and f.status = 'accepted'
      ),
      '[]'::json
    ),
    'received', coalesce(
      (
        select json_agg(
          json_build_object(
            'user_id', requester_profile.id,
            'display_name', requester_profile.display_name
          )
          -- La plus récente d'abord ; id en dernier pour un ordre total.
          order by f.created_at desc, f.id desc
        )
        from public.friendships f
        join public.profiles requester_profile
          on requester_profile.id = f.requester_id
        where v_caller_id in (f.user_low_id, f.user_high_id)
          and f.status = 'pending'
          and f.requester_id <> v_caller_id
      ),
      '[]'::json
    ),
    'sent', coalesce(
      (
        select json_agg(
          json_build_object(
            'user_id', addressee_profile.id,
            'display_name', addressee_profile.display_name
          )
          order by f.created_at desc, f.id desc
        )
        from public.friendships f
        join public.profiles addressee_profile
          on addressee_profile.id = case
               when f.user_low_id = v_caller_id then f.user_high_id
               else f.user_low_id
             end
        -- Le prédicat de paire est redondant (requester ∈ duo par CHECK)
        -- mais sert les index low/high.
        where v_caller_id in (f.user_low_id, f.user_high_id)
          and f.status = 'pending'
          and f.requester_id = v_caller_id
      ),
      '[]'::json
    ),
    'blocked', coalesce(
      (
        select json_agg(
          json_build_object(
            'user_id', blocked_profile.id,
            'display_name', blocked_profile.display_name
          )
          order by lower(blocked_profile.display_name), blocked_profile.id
        )
        from public.player_blocks b
        join public.profiles blocked_profile on blocked_profile.id = b.blocked_id
        where b.blocker_id = v_caller_id
      ),
      '[]'::json
    )
  );
end;
$$;

comment on function public.get_friendships() is
  'Les relations de l''appelant : { friends, received, sent, blocked }. Chaque '
  'entrée ne montre que l''autre personne ({ user_id, display_name }). Seuls ses '
  'propres blocages sont rendus, jamais ceux qui le visent. Listes vides : []. '
  'Erreur typée : not_authenticated.';

create or replace function private.invite_tournament_member_by_display_name(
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

  perform private.refuse_if_players_are_blocked(v_caller_id, v_invitee_id);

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

comment on function public.invite_tournament_member_by_display_name(uuid, text) is
  'Invite un joueur par son pseudo exact. Il n''entre dans le tournoi qu''en '
  'acceptant. Erreurs typées : not_authenticated, not_owner, '
  'tournament_completed, display_name_not_found, self_invite, already_member, '
  'player_blocked, player_unavailable, already_invited.';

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
      if not v_player_is_caller then
        perform private.refuse_if_players_are_blocked(v_caller_id, v_user_id);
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
  'invalid_played_on, player_user_not_found, player_blocked, '
  'player_unavailable.';

-- ----------------------------------------------------------------------------
-- Bloc 5 : ce qu'un profil montre
-- ----------------------------------------------------------------------------

-- Propriétaire, ou ami, ou profil public, sauf pour une personne bloquée.
-- Jamais NULL : l'appelant peut nier le résultat sans ouvrir l'accès.
create or replace function private.profile_content_is_visible_to_current_user(profile_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 where profile_id = (select auth.uid())
  )
  or (
    not private.current_user_is_blocked_by(profile_id)
    and (
      exists (
        select 1
          from public.profiles p
         where p.id = profile_id
           and p.visibility = 'public'
      )
      or private.players_are_friends(profile_id, (select auth.uid()))
    )
  );
$$;

comment on function private.profile_content_is_visible_to_current_user(uuid) is
  'La règle du contenu d''un profil : son propriétaire, un ami accepté, ou tout '
  'utilisateur connecté si le profil est public. Une personne bloquée par le '
  'propriétaire ne le voit jamais. Jamais NULL ; faux pour un identifiant '
  'inconnu.';

-- Un partenaire n'a pas choisi de paraître dans le journal d'un autre : un
-- inconnu ne lit son nom que s'il a lui-même accès à son profil. Un nom sans
-- compte est masqué aussi : c'est peut-être celui d'un joueur invité ou retiré.
create or replace function private.journal_player(
  p_user_id uuid,
  p_display_name text,
  p_viewer_reads_every_name boolean,
  p_as_stranger boolean
)
returns table (user_id uuid, display_name text)
language sql
stable
security definer
set search_path = ''
as $$
  select case when name_is_shown then p_user_id end,
         case when name_is_shown then p_display_name else 'Un joueur' end
    from (
      select case
        when p_viewer_reads_every_name then true
        when p_user_id is null then false
        when p_as_stranger then private.profile_content_is_visible_to_strangers(p_user_id)
        else private.profile_content_is_visible_to_current_user(p_user_id)
      end as name_is_shown
    ) as decision;
$$;

revoke all on function private.journal_player(uuid, text, boolean, boolean) from public, anon, authenticated;

-- Reprise de 20260904120000 : seuls les noms des joueurs du journal changent.
create or replace function private.get_user_profile(
  p_user_id uuid,
  p_as_stranger boolean default false
)
returns json
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller uuid := (select auth.uid());
  v_content_is_visible boolean;
  v_viewer_reads_every_name boolean;
begin
  if v_caller is null then
    raise exception 'not_authenticated';
  end if;

  -- L'aperçu extérieur est réservé au propriétaire : la
  -- FORME de la réponse (restreinte ou non) révélerait le réglage d'autrui.
  if p_as_stranger and p_user_id is distinct from v_caller then
    raise exception 'not_owner';
  end if;

  -- Le droit de l'appelant, calculé UNE fois, AVANT tout accès aux tables de
  -- stats et de journal. FAIL-CLOSED : le chemin complet n'est atteignable
  -- que le droit acquis. En aperçu, c'est la règle « tiers » qui répond.
  if p_as_stranger then
    v_content_is_visible := private.profile_content_is_visible_to_strangers(p_user_id);
  else
    v_content_is_visible := private.profile_content_is_visible_to_current_user(p_user_id);
  end if;

  if not v_content_is_visible then
    -- Réponse restreinte (C4) : le pseudo seul + le marqueur. Les clés
    -- stats / results / free_matches / free_match_stats sont ABSENTES ;
    -- 'restricted' n'existe QUE dans cette réponse. La sous-requête profile
    -- est reprise VERBATIM de la réponse complète (pseudo À JOUR — on lit
    -- profiles, jamais un snapshot ; visibility n'y figure pas).
    if exists (select 1 from public.profiles where id = p_user_id) then
      return json_build_object(
        'profile', (
          select row_to_json(p) from (
            select id, display_name, created_at, updated_at
              from public.profiles
             where id = p_user_id
          ) p
        ),
        'restricted', true
      );
    end if;

    -- Id inexistant : forme vide HISTORIQUE en littéral, byte-identique à
    -- l'ancienne forme calculée (sous-requêtes vides), SANS marqueur —
    -- introuvable et masqué restent distinguables.
    return json_build_object(
      'profile', null,
      'stats', null,
      'results', '[]'::json,
      'free_matches', '[]'::json,
      'free_match_stats', null
    );
  end if;

  -- Le propriétaire et ses amis lisent tous les noms du journal.
  v_viewer_reads_every_name := not p_as_stranger
    and (p_user_id = v_caller or private.players_are_friends(p_user_id, v_caller));

  return json_build_object(
    'profile', (
      select row_to_json(p) from (
        select id, display_name, created_at, updated_at
          from public.profiles
         where id = p_user_id
      ) p
    ),
    'stats', (
      select row_to_json(s) from (
        select
          matches_played, wins, losses,
          points_scored, points_conceded,
          tournaments_played, tournaments_won, podiums,
          last_tournament_at
        from public.user_stats
        where user_id = p_user_id
      ) s
    ),
    'results', coalesce(
      (
        select json_agg(card order by card.tournament_completed_at desc)
        from (
          select
            r.tournament_id,
            t.name as tournament_name,
            t.date as tournament_date,
            r.tournament_completed_at,
            r.team_id,
            tm.name as team_name,
            r.wins,
            r.losses,
            r.points_scored,
            r.points_conceded,
            r.final_rank,
            r.is_winner,
            r.is_podium,
            -- En aperçu, un tiers n'ouvre que les tournois PUBLICS
            -- (ni owner, ni membre) ; sinon le helper partagé, comme avant.
            case
              when p_as_stranger then t.visibility = 'public'
              else private.tournament_is_visible_to_current_user(r.tournament_id)
            end as viewer_can_open,
            (
              select coalesce(
                json_agg(
                  json_build_object(
                    'user_id', shown.user_id,
                    'display_name', shown.display_name
                  )
                  order by shown.display_name
                ),
                '[]'::json
              )
              from public.team_players mate
              cross join lateral private.journal_player(
                mate.user_id, mate.display_name, v_viewer_reads_every_name, p_as_stranger
              ) shown
              where mate.team_id = r.team_id
                and (mate.user_id is distinct from p_user_id)
            ) as teammates
          from public.user_tournament_results r
          join public.tournaments t on t.id = r.tournament_id
          join public.teams tm on tm.id = r.team_id
          where r.user_id = p_user_id
        ) card
      ),
      '[]'::json
    ),
    'free_matches', coalesce(
      (
        select json_agg(
          json_build_object(
            'match_id', fm.id,
            'played_on', fm.played_on,
            'created_at', fm.created_at,
            'score_a', fm.score_a,
            'score_b', fm.score_b,
            'side', me.side,
            'viewer_can_open', viewer_access.viewer_can_open,
            'teammates', case when viewer_access.viewer_can_open then (
              select coalesce(
                json_agg(
                  json_build_object(
                    'user_id', shown.user_id,
                    'display_name', shown.display_name
                  )
                  order by shown.display_name
                ),
                '[]'::json
              )
              from public.free_match_players mate
              cross join lateral private.journal_player(
                mate.user_id, mate.display_name, v_viewer_reads_every_name, p_as_stranger
              ) shown
              where mate.match_id = fm.id
                and mate.side = me.side
                and (mate.user_id is distinct from p_user_id)
            ) else '[]'::json end,
            'opponents', case when viewer_access.viewer_can_open then (
              select coalesce(
                json_agg(
                  json_build_object(
                    'user_id', shown.user_id,
                    'display_name', shown.display_name
                  )
                  order by shown.display_name
                ),
                '[]'::json
              )
              from public.free_match_players opponent
              cross join lateral private.journal_player(
                opponent.user_id, opponent.display_name, v_viewer_reads_every_name, p_as_stranger
              ) shown
              where opponent.match_id = fm.id
                and opponent.side <> me.side
            ) else '[]'::json end
          )
          order by fm.played_on desc, fm.created_at desc, fm.id desc
        )
        from public.free_match_players me
        join public.free_matches fm on fm.id = me.match_id
        -- Une seule évaluation du helper par match : elle décide le drapeau
        -- ET le contenu des deux listes (décision « divulgation »).
        -- En aperçu, un tiers n'ouvre que les matchs PUBLICS (il
        -- n'est participant de rien) ; sinon le helper partagé, comme avant.
        cross join lateral (
          select case
            when p_as_stranger then fm.visibility = 'public'
            else private.free_match_is_visible_to_current_user(fm.id)
          end as viewer_can_open
        ) viewer_access
        where me.user_id = p_user_id
      ),
      '[]'::json
    ),
    'free_match_stats', (
      select row_to_json(s) from (
        select
          matches_played, wins, losses,
          points_scored, points_conceded
        from public.user_free_match_stats
        where user_id = p_user_id
      ) s
    )
  );
end;
$$;

comment on function private.get_user_profile(uuid, boolean) is
  'Compose la page d''un profil. Le droit de lire le contenu est calculé une '
  'fois : celui de l''appelant, ou celui d''un inconnu quand p_as_stranger est '
  'vrai (réservé au propriétaire, sinon not_owner). Pour qui n''est ni le '
  'propriétaire ni un ami, les joueurs du journal passent par '
  'private.journal_player.';

-- ----------------------------------------------------------------------------
-- Bloc 6 : premier réglage du profil
--
-- Les comptes existants gardent leur réglage. confirmed_at reste vide pour
-- tous : chacun verra l'écran une fois.
-- ----------------------------------------------------------------------------

alter table public.profiles alter column visibility set default 'private';
alter table public.profiles add column if not exists confirmed_at timestamptz;

comment on column public.profiles.confirmed_at is
  'Quand le joueur a confirmé son pseudo et la visibilité de son profil. Vide : '
  'pas encore. Lu par get_my_profile, écrit par confirm_my_profile.';

drop function if exists public.get_my_profile();
drop function if exists private.get_my_profile();

create function private.get_my_profile()
returns table (
  id uuid,
  display_name text,
  created_at timestamptz,
  updated_at timestamptz,
  visibility public.profile_visibility,
  confirmed_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'not_authenticated';
  end if;

  return query
    select p.id, p.display_name, p.created_at, p.updated_at, p.visibility, p.confirmed_at
      from public.profiles p
     where p.id = (select auth.uid());
end;
$$;

create function public.get_my_profile()
returns table (
  id uuid,
  display_name text,
  created_at timestamptz,
  updated_at timestamptz,
  visibility public.profile_visibility,
  confirmed_at timestamptz
)
language sql
security invoker
set search_path = ''
as $$
  select mine.id, mine.display_name, mine.created_at, mine.updated_at,
         mine.visibility, mine.confirmed_at
    from private.get_my_profile() as mine;
$$;

create or replace function private.confirm_my_profile(
  p_display_name text,
  p_visibility public.profile_visibility
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_id uuid := (select auth.uid());
  v_display_name text := trim(p_display_name);
begin
  if v_caller_id is null then
    raise exception 'not_authenticated';
  end if;
  if v_display_name is null or char_length(v_display_name) not between 1 and 50 then
    raise exception 'invalid_display_name';
  end if;
  if p_visibility is null then
    raise exception 'invalid_visibility';
  end if;

  begin
    update public.profiles
       set display_name = v_display_name,
           visibility = p_visibility,
           confirmed_at = now()
     where id = v_caller_id;
  exception
    when unique_violation then
      raise exception 'display_name_taken';
  end;
  if not found then
    raise exception 'profile_not_found';
  end if;
end;
$$;

create or replace function public.confirm_my_profile(
  p_display_name text,
  p_visibility public.profile_visibility
)
returns void
language sql
security invoker
set search_path = ''
as $$
  select private.confirm_my_profile(p_display_name, p_visibility);
$$;

revoke all on function private.get_my_profile() from public, anon;
revoke all on function public.get_my_profile() from public, anon;
revoke all on function private.confirm_my_profile(text, public.profile_visibility) from public, anon;
revoke all on function public.confirm_my_profile(text, public.profile_visibility) from public, anon;
grant execute on function private.get_my_profile() to authenticated;
grant execute on function public.get_my_profile() to authenticated;
grant execute on function private.confirm_my_profile(text, public.profile_visibility) to authenticated;
grant execute on function public.confirm_my_profile(text, public.profile_visibility) to authenticated;

comment on function public.get_my_profile() is
  'Le profil de l''appelant, avec son réglage de visibilité et la date de sa '
  'confirmation. Seul moyen de lire ces deux colonnes. Aucune ligne si le '
  'profil manque. Erreur typée : not_authenticated.';
comment on function public.confirm_my_profile(text, public.profile_visibility) is
  'Enregistre en une fois le pseudo et la visibilité choisis par le joueur, et '
  'note qu''il les a confirmés. Erreurs typées : not_authenticated, '
  'invalid_display_name, invalid_visibility, display_name_taken, '
  'profile_not_found.';

-- ----------------------------------------------------------------------------
-- Vérifications : une anomalie annule la migration.
-- ----------------------------------------------------------------------------

do $$
begin
  if has_table_privilege('authenticated', 'public.player_blocks', 'SELECT')
     or has_table_privilege('authenticated', 'public.player_blocks', 'INSERT')
     or has_table_privilege('authenticated', 'public.player_blocks', 'DELETE')
     or has_table_privilege('anon', 'public.player_blocks', 'SELECT') then
    raise exception 'player_blocks : la table doit rester fermée à l''application';
  end if;
  if has_column_privilege('authenticated', 'public.profiles', 'confirmed_at', 'SELECT')
     or has_column_privilege('authenticated', 'public.profiles', 'confirmed_at', 'UPDATE') then
    raise exception 'player_blocks : profiles.confirmed_at doit rester masquée';
  end if;
  if has_function_privilege('anon', 'public.block_player(uuid)', 'EXECUTE')
     or has_function_privilege('anon', 'public.unblock_player(uuid)', 'EXECUTE')
     or has_function_privilege('anon', 'public.get_my_profile()', 'EXECUTE')
     or has_function_privilege('anon', 'public.confirm_my_profile(text, public.profile_visibility)', 'EXECUTE') then
    raise exception 'player_blocks : anon ne doit exécuter aucune de ces fonctions';
  end if;
end;
$$;
