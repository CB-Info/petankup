-- ============================================================================
-- player_consent_check.sql — vérification manuelle de l'accord et du retrait
-- d'un joueur (migration 20261227210000_player_consent).
--
-- HORS CI, comme les autres contrôles de ce dossier : à exécuter dans le SQL
-- Editor de Supabase Studio, ou avec psql sur une base locale. Encadré par
-- begin/rollback : aucune ligne ne reste en base. Une assertion fausse
-- interrompt le script.
--
-- Couvre :
--   cas 1 : inviter n'inscrit pas ; l'invitation ne se voit que des deux côtés
--   cas 2 : composer une équipe avec un joueur en attente
--   cas 3 : personne ne contourne l'accord, ni en direct ni par une fonction
--   cas 4 : accepter et refuser pendant le tournoi
--   cas 5 : accepter puis se retirer d'un tournoi terminé
--   cas 6 : match libre, de l'invitation au retrait du dernier joueur relié
--   cas 7 : visiteur sans compte
--
-- Décor : Olga organise. Marc, Julie et Paul sont invités. Zoé est étrangère.
-- ============================================================================

begin;

create function pg_temp.assert_equal(p_actual text, p_expected text, p_label text)
returns void language plpgsql as $$
begin
  if p_actual is distinct from p_expected then
    raise exception '[%] attendu « % », obtenu « % »', p_label, p_expected, p_actual;
  end if;
end;
$$;

create function pg_temp.assert_blocked(p_sql text, p_expected text, p_label text)
returns void language plpgsql as $$
declare
  v_state text;
  v_message text;
begin
  begin
    execute p_sql;
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_message = message_text;
    if p_expected not in (v_state, v_message) then
      raise exception '[%] attendu « % », obtenu % « % »', p_label, p_expected, v_state, v_message;
    end if;
    return;
  end;
  raise exception '[%] PAS bloqué : la requête a réussi', p_label;
end;
$$;

create temp table person (name text primary key, id uuid not null);
insert into pg_temp.person values
  ('Olga',  'a7000000-0000-4000-8000-000000000001'),
  ('Marc',  'a7000000-0000-4000-8000-000000000002'),
  ('Julie', 'a7000000-0000-4000-8000-000000000003'),
  ('Paul',  'a7000000-0000-4000-8000-000000000004'),
  ('Zoé',   'a7000000-0000-4000-8000-000000000005');
grant select on pg_temp.person to authenticated;

create function pg_temp.person_id(p_name text)
returns uuid language sql as $$
  select id from pg_temp.person where name = p_name;
$$;

create function pg_temp.act_as(p_name text)
returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', pg_temp.person_id(p_name), 'role', 'authenticated')::text, true);
  set local role authenticated;
end;
$$;

-- Lectures de contrôle, sans les règles d'accès.
create function pg_temp.invitation_of(p_name text)
returns uuid language sql security definer as $$
  select id from public.tournament_invitations where user_id = pg_temp.person_id(p_name)
  union all
  select id from public.free_match_invitations where user_id = pg_temp.person_id(p_name);
$$;

-- « nom:compte relié » de chaque joueur du tournoi, équipe par équipe.
create function pg_temp.written_players()
returns text language sql security definer as $$
  select string_agg(
           player.display_name || ':' || coalesce(person.name, '-'), ' '
           order by team.name, player.display_name)
    from public.team_players player
    join public.teams team on team.id = player.team_id
    left join pg_temp.person on person.id = player.user_id
   where player.tournament_id = 'b7000000-0000-4000-8000-000000000001';
$$;

create function pg_temp.results()
returns text language sql security definer as $$
  select string_agg(
           person.name || ' ' || result.wins || 'V ' || result.points_scored || '-'
             || result.points_conceded || ' rang ' || result.final_rank,
           ', ' order by person.name)
    from public.user_tournament_results result
    join pg_temp.person on person.id = result.user_id;
$$;

insert into auth.users (id, email, aud, role, created_at, updated_at)
select id, 'consent-' || row_number() over (order by id) || '@petankup.test',
       'authenticated', 'authenticated', now(), now()
  from pg_temp.person;
update public.profiles
   set display_name = person.name || ' consent'
  from pg_temp.person
 where person.id = profiles.id;

insert into public.tournaments (id, owner_id, name, date) values
  ('b7000000-0000-4000-8000-000000000001', pg_temp.person_id('Olga'), 'Coupe', current_date);

create function pg_temp.player(p_name text)
returns jsonb language sql as $$
  select jsonb_build_object('user_id', pg_temp.person_id(p_name), 'display_name', 'ignoré');
$$;

-- ----------------------------------------------------------------------------
-- Cas 1 : inviter
-- ----------------------------------------------------------------------------

select pg_temp.act_as('Olga');
select public.invite_tournament_member_by_display_name(
  'b7000000-0000-4000-8000-000000000001', name || ' consent')
  from pg_temp.person where name in ('Marc', 'Julie', 'Paul');
select pg_temp.assert_equal(
  (select count(*) from public.tournament_members)::text, '0', 'cas 1 : aucun membre');
select pg_temp.assert_equal(
  (select count(*) from public.tournament_invitations)::text, '3',
  'cas 1 : l''organisateur voit ses invitations');
select pg_temp.assert_blocked($sql$
  select public.invite_tournament_member_by_display_name(
    'b7000000-0000-4000-8000-000000000001', 'Marc consent') $sql$,
  'already_invited', 'cas 1 : inviter deux fois');

select pg_temp.act_as('Marc');
select pg_temp.assert_equal(
  (select count(*) from public.tournaments)::text, '0',
  'cas 1 : le tournoi privé reste fermé avant l''accord');
select pg_temp.assert_equal(
  (select count(*) from public.tournament_invitations)::text, '0',
  'cas 1 : l''invité ne lit pas la table');
select pg_temp.assert_equal(
  public.get_my_invitations()->'tournaments'->0->>'tournament_name'
    || ' / ' || (public.get_my_invitations()->'tournaments'->0->>'organizer_name'),
  'Coupe / Olga consent', 'cas 1 : l''invité sait qui l''invite, et à quoi');

select pg_temp.act_as('Zoé');
select pg_temp.assert_equal(
  public.get_my_invitations()::text, '{"tournaments": [], "free_matches": []}',
  'cas 1 : un tiers n''a aucune invitation');
select pg_temp.assert_blocked(
  format('select public.accept_tournament_invitation(%L)', pg_temp.invitation_of('Marc')),
  'invitation_not_found', 'cas 1 : accepter à la place d''un autre');
select public.refuse_tournament_invitation(pg_temp.invitation_of('Marc'));
select pg_temp.assert_blocked(
  format('select public.cancel_tournament_invitation(%L)', pg_temp.invitation_of('Marc')),
  'not_owner', 'cas 1 : annuler l''invitation d''un autre organisateur');
select pg_temp.assert_equal(
  (pg_temp.invitation_of('Marc') is not null)::text, 'true',
  'cas 1 : refuser à la place d''un autre est sans effet');

-- ----------------------------------------------------------------------------
-- Cas 2 : composer les équipes
-- ----------------------------------------------------------------------------

select pg_temp.act_as('Olga');
select public.create_team_with_players('b7000000-0000-4000-8000-000000000001', 'Rouge',
  jsonb_build_array(pg_temp.player('Olga'), pg_temp.player('Marc')));
select public.create_team_with_players('b7000000-0000-4000-8000-000000000001', 'Verte',
  jsonb_build_array(pg_temp.player('Julie'), pg_temp.player('Paul')));
select pg_temp.assert_equal(pg_temp.written_players(),
  'Marc consent:- Olga consent:Olga Julie consent:- Paul consent:-',
  'cas 2 : les noms sont écrits, seule l''organisatrice est reliée');

select pg_temp.assert_blocked(format($sql$
  select public.create_team_with_players('b7000000-0000-4000-8000-000000000001', 'Bleue', %L) $sql$,
  jsonb_build_array(pg_temp.player('Marc'))),
  'player_already_in_team', 'cas 2 : un joueur en attente dans deux équipes');
select pg_temp.assert_blocked(format($sql$
  select public.create_team_with_players('b7000000-0000-4000-8000-000000000001', 'Bleue', %L) $sql$,
  jsonb_build_array(pg_temp.player('Zoé'))),
  'player_not_in_tournament', 'cas 2 : un compte jamais invité');

-- Modifier l'équipe remplace ses lignes : l'invitation doit suivre la nouvelle.
select public.update_team_with_players(
  (select id from public.teams where name = 'Rouge'), 'Rouge',
  jsonb_build_array(pg_temp.player('Marc'), pg_temp.player('Olga')));
select pg_temp.assert_equal(
  (select team.name || ' ' || player.display_name
     from public.tournament_invitations invitation
     join public.team_players player on player.id = invitation.team_player_id
     join public.teams team on team.id = player.team_id
    where invitation.user_id = pg_temp.person_id('Marc')),
  'Rouge Marc consent', 'cas 2 : l''invitation suit l''équipe modifiée');

-- ----------------------------------------------------------------------------
-- Cas 3 : contourner l'accord
-- ----------------------------------------------------------------------------

select pg_temp.assert_blocked($sql$
  insert into public.tournament_members (tournament_id, user_id)
  values ('b7000000-0000-4000-8000-000000000001', pg_temp.person_id('Zoé')) $sql$,
  '42501', 'cas 3 : ajouter un membre en direct');
select pg_temp.assert_blocked($sql$
  update public.team_players set user_id = pg_temp.person_id('Zoé') $sql$,
  '42501', 'cas 3 : relier un compte en direct');
select pg_temp.assert_blocked($sql$
  insert into public.team_players (team_id, tournament_id, user_id, display_name)
  select id, tournament_id, pg_temp.person_id('Zoé'), 'Zoé' from public.teams limit 1 $sql$,
  '42501', 'cas 3 : écrire un joueur relié en direct');
select pg_temp.assert_blocked($sql$
  update public.tournament_invitations set user_id = pg_temp.person_id('Olga') $sql$,
  '42501', 'cas 3 : détourner une invitation');
select pg_temp.assert_blocked(format('select public.accept_tournament_invitation(%L)',
  pg_temp.invitation_of('Marc')),
  'invitation_not_found', 'cas 3 : l''organisatrice accepte pour l''invité');
select pg_temp.assert_blocked($sql$
  select private.insert_team_players(null, null, '[]') $sql$,
  '42501', 'cas 3 : la fonction interne est fermée');

-- ----------------------------------------------------------------------------
-- Cas 4 : répondre pendant le tournoi
-- ----------------------------------------------------------------------------

select public.start_tournament('b7000000-0000-4000-8000-000000000001', jsonb_build_array(
  jsonb_build_object('id', 'd7000000-0000-4000-8000-000000000001',
    'team_a_id', (select id from public.teams where name = 'Rouge'),
    'team_b_id', (select id from public.teams where name = 'Verte'),
    'round_number', 1)));

select pg_temp.act_as('Marc');
select public.accept_tournament_invitation(pg_temp.invitation_of('Marc'));
select pg_temp.assert_equal(
  (select count(*) from public.tournaments)::text, '1', 'cas 4 : accepter ouvre le tournoi');
select pg_temp.act_as('Paul');
select public.refuse_tournament_invitation(pg_temp.invitation_of('Paul'));
select pg_temp.assert_equal(pg_temp.written_players(),
  'Marc consent:Marc Olga consent:Olga Julie consent:- Paul consent:-',
  'cas 4 : Marc est relié, Paul reste un nom écrit');
select pg_temp.assert_equal(
  (select count(*) from public.tournaments)::text, '0', 'cas 4 : refuser n''ouvre rien');

-- Un joueur qui a accepté n'est pas réinvité ; un joueur qui a refusé peut l'être.
select pg_temp.act_as('Olga');
select pg_temp.assert_blocked($sql$
  select public.invite_tournament_member_by_display_name(
    'b7000000-0000-4000-8000-000000000001', 'Marc consent') $sql$,
  'already_member', 'cas 4 : inviter un membre');

-- ----------------------------------------------------------------------------
-- Cas 5 : tournoi terminé
-- ----------------------------------------------------------------------------

update public.tournament_matches
   set score_a = 13, score_b = 5, status = 'completed', winner_id = team_a_id;
update public.tournaments set status = 'completed';
select pg_temp.assert_equal(pg_temp.results(),
  'Marc 1V 13-5 rang 1, Olga 1V 13-5 rang 1', 'cas 5 : Julie, sans réponse, n''a aucun résultat');

select pg_temp.act_as('Julie');
select pg_temp.assert_equal(
  public.get_my_invitations()->'tournaments'->0->>'team_name', 'Verte',
  'cas 5 : l''invitation nomme l''équipe');
select public.accept_tournament_invitation(pg_temp.invitation_of('Julie'));
select pg_temp.assert_equal(pg_temp.results(),
  'Julie 0V 5-13 rang 2, Marc 1V 13-5 rang 1, Olga 1V 13-5 rang 1',
  'cas 5 : accepter après la fin ajoute le résultat');

-- Marc a changé de pseudo depuis : c'est l'actuel qui reste écrit.
select pg_temp.act_as('Marc');
update public.profiles set display_name = 'Marco consent' where id = pg_temp.person_id('Marc');
select public.leave_tournament('b7000000-0000-4000-8000-000000000001');
select pg_temp.assert_equal(pg_temp.written_players(),
  'Marco consent:- Olga consent:Olga Julie consent:Julie Paul consent:-',
  'cas 5 : le pseudo actuel reste écrit, sans compte');
select pg_temp.assert_equal(pg_temp.results(),
  'Julie 0V 5-13 rang 2, Olga 1V 13-5 rang 1',
  'cas 5 : le tournoi quitte ses statistiques, pas celles des autres');
select pg_temp.assert_equal(
  json_array_length(public.get_user_profile(pg_temp.person_id('Marc'), false)->'results')::text,
  '0', 'cas 5 : le tournoi quitte son journal');
select pg_temp.assert_equal(
  (select count(*) from public.tournaments)::text, '0', 'cas 5 : le tournoi privé se referme');
select public.leave_tournament('b7000000-0000-4000-8000-000000000001');

-- L'organisatrice se retire de son équipe ; le tournoi reste à elle.
select pg_temp.act_as('Olga');
select public.leave_tournament('b7000000-0000-4000-8000-000000000001');
select pg_temp.assert_equal(pg_temp.results(), 'Julie 0V 5-13 rang 2', 'cas 5 : retrait de l''organisatrice');
select pg_temp.assert_equal(
  (select status::text from public.tournaments), 'completed', 'cas 5 : elle garde son tournoi');

-- Rouvrir puis terminer ne relie personne à nouveau.
update public.tournaments set status = 'in_progress';
update public.tournaments set status = 'completed';
select pg_temp.assert_equal(pg_temp.results(), 'Julie 0V 5-13 rang 2',
  'cas 5 : un retrait survit à une réouverture');

-- ----------------------------------------------------------------------------
-- Cas 6 : match libre
-- ----------------------------------------------------------------------------

reset role;
create temp table free_match (id uuid);
grant select, insert on pg_temp.free_match to authenticated;
create function pg_temp.free_match_state()
returns text language sql security definer as $$
  select string_agg(player.display_name || ':' || coalesce(person.name, '-'), ' ' order by player.side)
    from public.free_match_players player
    left join pg_temp.person on person.id = player.user_id
   where player.match_id = (select id from pg_temp.free_match);
$$;
create function pg_temp.free_match_wins_and_losses(p_name text)
returns text language sql security definer as $$
  select wins || '/' || losses from public.user_free_match_stats
   where user_id = pg_temp.person_id(p_name);
$$;

select pg_temp.act_as('Olga');
insert into pg_temp.free_match
select public.create_free_match(null, 'private', 13, 8, jsonb_build_array(
  pg_temp.player('Olga') || '{"side": "A"}', pg_temp.player('Paul') || '{"side": "B"}'));

select pg_temp.assert_equal(pg_temp.free_match_state(), 'Olga consent:Olga Paul consent:-',
  'cas 6 : l''adversaire n''est pas relié');
select pg_temp.assert_equal(pg_temp.free_match_wins_and_losses('Paul'), null,
  'cas 6 : rien ne compte sans son accord');
select pg_temp.assert_equal(
  (select count(*) from public.free_match_invitations)::text, '1',
  'cas 6 : la créatrice voit qui n''a pas répondu');

select pg_temp.act_as('Paul');
select pg_temp.assert_equal(
  (select count(*) from public.free_matches)::text, '0', 'cas 6 : match privé fermé avant l''accord');
select pg_temp.assert_equal(
  (select (invitation->>'score_a') || '-' || (invitation->>'score_b') || ' '
            || (invitation->>'creator_name') || ' ' || jsonb_array_length(invitation->'players')
     from (select public.get_my_invitations()->'free_matches'->0 as invitation) as mine),
  '13-8 Olga consent 2', 'cas 6 : l''invité voit le score avant d''accepter');
select public.accept_free_match_invitation(pg_temp.invitation_of('Paul'));
select pg_temp.assert_equal(pg_temp.free_match_state(), 'Olga consent:Olga Paul consent:Paul',
  'cas 6 : relié après accord');
select pg_temp.assert_equal(pg_temp.free_match_wins_and_losses('Paul'), '0/1',
  'cas 6 : le match compte après accord');

select pg_temp.act_as('Olga');
select public.leave_free_match((select id from pg_temp.free_match));
select pg_temp.assert_equal(pg_temp.free_match_state(), 'Olga consent:- Paul consent:Paul',
  'cas 6 : la créatrice se retire');
select pg_temp.assert_equal(pg_temp.free_match_wins_and_losses('Olga'), null,
  'cas 6 : ses statistiques l''oublient');
select pg_temp.assert_equal(pg_temp.free_match_wins_and_losses('Paul'), '0/1',
  'cas 6 : celles de Paul ne bougent pas');
select pg_temp.assert_equal(
  (select count(*) from public.free_matches)::text, '1',
  'cas 6 : elle voit encore son match, pour pouvoir le supprimer');

select pg_temp.act_as('Paul');
select public.leave_free_match((select id from pg_temp.free_match));
select pg_temp.assert_equal(pg_temp.free_match_state(), null,
  'cas 6 : sans plus aucun compte, le match disparaît');

-- ----------------------------------------------------------------------------
-- Cas 7 : visiteur sans compte
-- ----------------------------------------------------------------------------

reset role;
select pg_temp.assert_equal(
  (select string_agg(function_name, ', ')
     from unnest(array[
       'get_my_invitations()', 'accept_tournament_invitation(uuid)',
       'refuse_tournament_invitation(uuid)', 'cancel_tournament_invitation(uuid)',
       'accept_free_match_invitation(uuid)', 'refuse_free_match_invitation(uuid)',
       'leave_tournament(uuid)', 'leave_free_match(uuid)',
       'invite_tournament_member_by_display_name(uuid, text)']) as function_name
    where has_function_privilege('anon', 'public.' || function_name, 'EXECUTE')
       or has_function_privilege('anon', 'private.' || function_name, 'EXECUTE')),
  null, 'cas 7 : aucune fonction ouverte au visiteur');

rollback;

select 'player_consent_check : tous les cas passent' as result;
