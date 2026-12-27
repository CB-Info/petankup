-- ============================================================================
-- 20261227190000_close_personal_data_leaks
-- Pétankup — protéger les joueurs (chantier 5, ticket 1).
--
-- Contenu :
--   Bloc 1 : l'adresse e-mail d'un invité n'est plus copiée dans son invitation.
--   Bloc 2 : les pseudos se lisent par identifiants, plus par liste entière.
--   Bloc 3 : vérifications finales.
--
-- Bloc 1. L'organisateur recevait l'e-mail de toute personne invitée par son
-- pseudo : la ligne d'invitation lui est lisible. La colonne est supprimée,
-- adresses déjà copiées comprises (perte voulue : l'adresse d'un compte reste
-- dans auth.users).
--
-- Bloc 2. La règle de lecture de profiles laissait un utilisateur connecté lire
-- toutes les lignes, donc la liste de tous les pseudos. Chacun ne lit plus que
-- la sienne en direct. Les autres passent par get_profiles_by_ids, qui demande
-- des identifiants déjà connus (reçus avec un tournoi, un match ou un ami). La
-- recherche par pseudo exact ne change pas.
--
-- Ordre de mise en ligne : cette migration d'abord, l'application ensuite.
-- Entre les deux, l'ancienne application affiche les noms enregistrés au lieu
-- des pseudos actuels ; rien ne se perd.
--
-- Idempotence : create or replace, if exists, droits rejouables.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Bloc 1 : l'invitation sans adresse e-mail
--
-- La fonction est reprise de 20260828180000, sans la lecture de l'adresse.
-- La suppression de la colonne emporte sa contrainte de longueur.
-- ----------------------------------------------------------------------------

create or replace function private.invite_tournament_member_by_display_name(
  p_tournament_id uuid,
  p_display_name text
)
returns public.tournament_members
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_caller_id uuid;
  v_invitee_id uuid;
  v_inserted public.tournament_members;
begin
  -- 1. Identité du caller
  v_caller_id := (select auth.uid());
  if v_caller_id is null then
    raise exception 'not_authenticated';
  end if;

  -- 2. Vérification owner du tournoi
  if not exists (
    select 1
      from public.tournaments t
     where t.id = p_tournament_id
       and t.owner_id = v_caller_id
  ) then
    raise exception 'not_owner';
  end if;

  -- 3. Tournoi non terminé. Position APRÈS le check owner pour ne pas
  -- leaker le status à un non-owner (qui doit recevoir 'not_owner').
  if exists (
    select 1
      from public.tournaments t
     where t.id = p_tournament_id
       and t.status = 'completed'
  ) then
    raise exception 'tournament_completed';
  end if;

  -- 4. Lookup de l'invité par pseudo : règle de recherche partagée
  -- (private.find_account_by_display_name, correspondance exacte).
  select account.user_id
    into v_invitee_id
    from private.find_account_by_display_name(p_display_name) as account;
  if v_invitee_id is null then
    raise exception 'display_name_not_found';
  end if;

  -- 5. Refus auto-invitation
  if v_invitee_id = v_caller_id then
    raise exception 'self_invite';
  end if;

  -- 6. INSERT, en interceptant la contrainte unique (tournament_id, user_id)
  begin
    insert into public.tournament_members (tournament_id, user_id)
    values (p_tournament_id, v_invitee_id)
    returning * into v_inserted;
  exception
    when unique_violation then
      raise exception 'already_member';
  end;

  return v_inserted;
end;
$$;

alter table public.tournament_members drop column if exists member_email;

-- ----------------------------------------------------------------------------
-- Bloc 2 : lire des profils par identifiants
--
-- Un identifiant inconnu est ignoré. Le réglage de confidentialité n'est pas
-- rendu : seul get_my_profile le donne, à son propriétaire.
-- ----------------------------------------------------------------------------

create or replace function private.get_profiles_by_ids(p_user_ids uuid[])
returns table (
  id uuid,
  display_name text,
  created_at timestamptz,
  updated_at timestamptz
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
    select profile.id, profile.display_name, profile.created_at, profile.updated_at
      from public.profiles profile
     where profile.id = any (p_user_ids);
end;
$$;

revoke all on function private.get_profiles_by_ids(uuid[]) from public, anon;
grant execute on function private.get_profiles_by_ids(uuid[]) to authenticated;

create or replace function public.get_profiles_by_ids(p_user_ids uuid[])
returns table (
  id uuid,
  display_name text,
  created_at timestamptz,
  updated_at timestamptz
)
language sql
stable
security invoker
set search_path = ''
as $$
  select found.id, found.display_name, found.created_at, found.updated_at
    from private.get_profiles_by_ids(p_user_ids) as found;
$$;

revoke all on function public.get_profiles_by_ids(uuid[]) from public, anon;
grant execute on function public.get_profiles_by_ids(uuid[]) to authenticated;

comment on function public.get_profiles_by_ids(uuid[]) is
  'Pseudo des comptes dont l''appelant connaît déjà l''identifiant. Remplace la '
  'lecture directe de profiles, qui permettait de lister tous les pseudos. '
  'Erreur typée : not_authenticated.';

drop policy if exists "profiles_select_authenticated" on public.profiles;
drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own"
  on public.profiles
  for select
  to authenticated
  using (id = (select auth.uid()));

-- ----------------------------------------------------------------------------
-- Bloc 3 : vérifications finales — toute anomalie annule la migration.
-- ----------------------------------------------------------------------------

do $$
begin
  if exists (
    select 1 from information_schema.columns
     where table_schema = 'public'
       and table_name = 'tournament_members'
       and column_name = 'member_email'
  ) then
    raise exception 'close_personal_data_leaks: member_email existe encore';
  end if;

  if (select array_agg(policy.polname::text)
        from pg_catalog.pg_policy policy
       where policy.polrelid = 'public.profiles'::regclass
         and policy.polcmd in ('r', '*'))
     is distinct from array['profiles_select_own'] then
    raise exception 'close_personal_data_leaks: une autre règle ouvre la lecture de profiles';
  end if;

  if has_function_privilege('anon', 'public.get_profiles_by_ids(uuid[])', 'EXECUTE') then
    raise exception 'close_personal_data_leaks: get_profiles_by_ids ouverte au visiteur';
  end if;
end;
$$;

notify pgrst, 'reload schema';
