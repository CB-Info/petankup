-- ============================================================================
-- 20261227150000_live_tournament
-- Pétankup — suivre un tournoi en direct (chantier 4, ticket 1).
--
-- Contenu :
--   Bloc 1 : à chaque changement d'un tournoi, un signal part vers les écrans
--            ouverts dessus.
--   Bloc 2 : qui peut écouter ce signal.
--   Bloc 3 : lecture d'un tournoi public sans compte.
--
-- Le signal ne porte aucune donnée : il dit « ce tournoi a changé », et chaque
-- écran relit la base avec ses propres droits. Une écoute ouverte avant qu'un
-- tournoi redevienne privé ne laisse donc rien fuiter.
--
-- Le visiteur sans compte (rôle anon) n'obtient aucun droit de table ni aucune
-- règle de lecture. Il passe par une fonction qui rend UN tournoi, d'après son
-- identifiant : il ne peut pas lister les tournois publics. Il y lit les noms des
-- joueurs (décision de Clément, 2026-12-27), jamais l'identifiant d'un compte, ni
-- l'organisateur.
--
-- Ce qui ne change pas : les droits des utilisateurs connectés. Aucune ligne
-- existante n'est relue ni modifiée.
--
-- Idempotence : create or replace, drop if exists, droits rejouables.
-- Rejouée deux fois sans erreur.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Bloc 1 : le signal
--
-- Canal « tournament:<id> », événement « tournament_changed », canal privé (les
-- règles du bloc 2 s'appliquent). realtime.send avale ses propres erreurs :
-- un signal perdu n'empêche jamais d'enregistrer un score.
--
-- Un seul signal par tournoi et par transaction : lancer un championnat de 12
-- équipes insère 66 matchs un par un, et l'offre gratuite de Supabase limite
-- les messages par seconde. Le signal ne part qu'à la validation de la
-- transaction, donc le premier annonce aussi les changements suivants. La liste
-- des tournois déjà annoncés est un réglage local à la transaction, que
-- Postgres oublie à la fin (ou défait avec une sous-transaction annulée).
-- ----------------------------------------------------------------------------

create or replace function private.announce_tournament_change(p_tournament_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_announced_tournaments text :=
    coalesce(current_setting('petankup.announced_tournaments', true), '');
begin
  if strpos(v_announced_tournaments, p_tournament_id::text) > 0 then
    return;
  end if;

  perform set_config(
    'petankup.announced_tournaments',
    v_announced_tournaments || ' ' || p_tournament_id::text,
    true
  );
  perform realtime.send(
    '{}'::jsonb,
    'tournament_changed',
    'tournament:' || p_tournament_id::text,
    true
  );
end;
$$;

revoke all on function private.announce_tournament_change(uuid) from public, anon, authenticated;

-- Le tournoi lui-même : infos, statut, visibilité, suppression.
create or replace function private.on_tournament_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.announce_tournament_change(old.id);
  return null;
end;
$$;

revoke all on function private.on_tournament_changed() from public, anon, authenticated;

drop trigger if exists tournaments_announce_change on public.tournaments;
create trigger tournaments_announce_change
  after update or delete on public.tournaments
  for each row execute function private.on_tournament_changed();

-- Ses équipes et ses matchs.
create or replace function private.on_tournament_row_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.announce_tournament_change(coalesce(new.tournament_id, old.tournament_id));
  return null;
end;
$$;

revoke all on function private.on_tournament_row_changed() from public, anon, authenticated;

-- Couvre aussi les joueurs : update_team_with_players met toujours à jour
-- l'équipe avant de remplacer ses joueurs, dans la même transaction.
drop trigger if exists teams_announce_change on public.teams;
create trigger teams_announce_change
  after insert or update or delete on public.teams
  for each row execute function private.on_tournament_row_changed();

drop trigger if exists tournament_matches_announce_change on public.tournament_matches;
create trigger tournament_matches_announce_change
  after insert or update or delete on public.tournament_matches
  for each row execute function private.on_tournament_row_changed();

-- ----------------------------------------------------------------------------
-- Bloc 2 : le droit d'écouter
--
-- Même règle que la lecture du tournoi (organisateur, invité, ou tournoi
-- public) ; sans compte, il ne reste que le tournoi public. Aucune règle
-- d'écriture sur realtime.messages : un client ne peut pas envoyer de faux
-- signal sur un canal privé.
--
-- Le rôle anon reçoit l'accès au schéma private, sans quoi il ne peut exécuter
-- aucune des deux fonctions qui lui sont ouvertes ici. Les autres lui restent
-- fermées, et l'API n'expose pas ce schéma.
-- ----------------------------------------------------------------------------

grant usage on schema private to anon;

-- Un canal inconnu ou mal formé est refusé, sans erreur de conversion.
create or replace function private.realtime_topic_is_visible_to_current_user(p_topic text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_tournament_id text := substring(
    p_topic from
    '^tournament:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$'
  );
begin
  if v_tournament_id is null then
    return false;
  end if;
  return private.tournament_is_visible_to_current_user(v_tournament_id::uuid);
end;
$$;

revoke all on function private.realtime_topic_is_visible_to_current_user(text) from public;
grant execute on function private.realtime_topic_is_visible_to_current_user(text)
  to anon, authenticated;

drop policy if exists tournament_changes_select_visible on realtime.messages;
create policy tournament_changes_select_visible
  on realtime.messages
  for select
  to anon, authenticated
  using (
    realtime.messages.extension = 'broadcast'
    and private.realtime_topic_is_visible_to_current_user((select realtime.topic()))
  );

-- ----------------------------------------------------------------------------
-- Bloc 3 : lire un tournoi public sans compte
--
-- null si le tournoi est privé ou n'existe pas : la réponse ne dit pas lequel.
-- Les colonnes sont nommées une à une : une colonne ajoutée plus tard n'est pas
-- rendue par défaut. Réservée au rôle anon ; un utilisateur connecté lit les
-- tables.
--
-- Nom d'un joueur : le pseudo actuel de son compte, sinon le nom enregistré dans
-- l'équipe (même règle que getPlayerDisplayName dans l'application). Rien
-- n'indique si le joueur a un compte.
-- ----------------------------------------------------------------------------

create or replace function private.get_public_tournament(p_tournament_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'tournament', jsonb_build_object(
      'id', t.id,
      'name', t.name,
      'date', t.date,
      'location', t.location,
      'description', t.description,
      'format', t.format,
      'final_bracket_size', t.final_bracket_size,
      'status', t.status,
      'visibility', t.visibility,
      'created_at', t.created_at,
      'updated_at', t.updated_at
    ),
    'teams', (
      select coalesce(jsonb_agg(
               jsonb_build_object(
                 'id', team.id,
                 'tournament_id', team.tournament_id,
                 'name', team.name,
                 'players', (
                   select coalesce(jsonb_agg(
                            jsonb_build_object(
                              'id', player.id,
                              'display_name',
                              coalesce(profile.display_name, player.display_name)
                            ) order by player.created_at, player.id
                          ), '[]'::jsonb)
                     from public.team_players player
                     left join public.profiles profile on profile.id = player.user_id
                    where player.team_id = team.id
                 ),
                 'created_at', team.created_at,
                 'updated_at', team.updated_at
               ) order by team.created_at, team.id
             ), '[]'::jsonb)
        from public.teams team
       where team.tournament_id = t.id
    ),
    'matches', (
      select coalesce(jsonb_agg(
               jsonb_build_object(
                 'id', m.id,
                 'tournament_id', m.tournament_id,
                 'team_a_id', m.team_a_id,
                 'team_b_id', m.team_b_id,
                 'score_a', m.score_a,
                 'score_b', m.score_b,
                 'winner_id', m.winner_id,
                 'status', m.status,
                 'round_number', m.round_number,
                 'stage', m.stage,
                 'pool_number', m.pool_number,
                 'teams_in_round', m.teams_in_round,
                 'bracket_position', m.bracket_position,
                 'is_third_place_match', m.is_third_place_match,
                 'created_at', m.created_at,
                 'updated_at', m.updated_at
               ) order by m.round_number, m.created_at, m.id
             ), '[]'::jsonb)
        from public.tournament_matches m
       where m.tournament_id = t.id
    ),
    'pool_teams', (
      select coalesce(jsonb_agg(
               jsonb_build_object(
                 'tournament_id', pool_team.tournament_id,
                 'team_id', pool_team.team_id,
                 'pool_number', pool_team.pool_number,
                 'draw_position', pool_team.draw_position
               ) order by pool_team.draw_position
             ), '[]'::jsonb)
        from public.tournament_pool_teams pool_team
       where pool_team.tournament_id = t.id
    )
  )
    from public.tournaments t
   where t.id = p_tournament_id
     and t.visibility = 'public';
$$;

revoke all on function private.get_public_tournament(uuid) from public, authenticated;
grant execute on function private.get_public_tournament(uuid) to anon;

create or replace function public.get_public_tournament(p_tournament_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select private.get_public_tournament(p_tournament_id);
$$;

revoke all on function public.get_public_tournament(uuid) from public, authenticated;
grant execute on function public.get_public_tournament(uuid) to anon;

comment on function public.get_public_tournament(uuid) is
  'Un tournoi public et ses équipes, matchs et poules, pour un visiteur sans '
  'compte. null si privé ou inexistant. Rend les noms des joueurs, sans '
  'identifiant de compte, et pas l''organisateur. Réservée au rôle anon.';
