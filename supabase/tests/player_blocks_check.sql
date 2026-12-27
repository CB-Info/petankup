-- ============================================================================
-- player_blocks_check.sql — vérification manuelle du blocage d'un joueur, des
-- noms masqués dans un journal et du premier réglage du profil
-- (migration 20261227230000_player_blocks).
--
-- HORS CI, comme les autres contrôles de ce dossier : à exécuter dans le SQL
-- Editor de Supabase Studio, ou avec psql sur une base locale. Encadré par
-- begin/rollback : aucune ligne ne reste en base. Une assertion fausse
-- interrompt le script.
--
-- Couvre :
--   cas 1 : bloquer retire l'amitié et les invitations sans réponse
--   cas 2 : la personne bloquée ne demande plus, n'invite plus, ne lit plus
--   cas 3 : celui qui a bloqué doit débloquer avant de demander ou d'inviter
--   cas 4 : rien ne dit à une personne qu'elle est bloquée
--   cas 5 : débloquer rouvre tout, sans rendre l'amitié
--   cas 6 : noms du journal lus par un inconnu, un ami et le propriétaire
--   cas 7 : premier réglage du profil
--
-- Décor : Alice bloque Bruno. Chloé et David n'ont bloqué personne.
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
  ('Alice', 'a8000000-0000-4000-8000-000000000001'),
  ('Bruno', 'a8000000-0000-4000-8000-000000000002'),
  ('Chloé', 'a8000000-0000-4000-8000-000000000003'),
  ('David', 'a8000000-0000-4000-8000-000000000004');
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

create function pg_temp.invitation_count()
returns text language sql security definer as $$
  select ((select count(*) from public.tournament_invitations)
        + (select count(*) from public.free_match_invitations))::text;
$$;

create function pg_temp.names(p_list json)
returns text language sql as $$
  select coalesce(string_agg(entry->>'display_name', ', '), '') from json_array_elements(p_list) as entry;
$$;

create function pg_temp.player(p_name text, p_side text)
returns jsonb language sql as $$
  select jsonb_build_object('side', p_side, 'user_id', pg_temp.person_id(p_name), 'display_name', p_name);
$$;

create function pg_temp.record_match(variadic p_players jsonb[])
returns uuid language sql as $$
  select public.create_free_match(current_date - 1, 'private', 13, 7, to_jsonb(p_players));
$$;

insert into auth.users (id, email, aud, role, created_at, updated_at)
select id, 'blocks-' || row_number() over (order by id) || '@petankup.test',
       'authenticated', 'authenticated', now(), now()
  from pg_temp.person;

select pg_temp.assert_equal(
  (select string_agg(distinct visibility::text, ',')
     from public.profiles join pg_temp.person using (id)),
  'private', 'décor : un nouveau profil est privé');

update public.profiles
   set display_name = person.name || ' blocks',
       visibility = 'public'
  from pg_temp.person
 where person.id = profiles.id;

insert into public.tournaments (id, owner_id, name, date) values
  ('b8000000-0000-4000-8000-000000000001', pg_temp.person_id('Bruno'), 'Coupe de Bruno', current_date),
  ('b8000000-0000-4000-8000-000000000002', pg_temp.person_id('Alice'), 'Coupe d''Alice', current_date);

-- ----------------------------------------------------------------------------
-- Cas 1 : bloquer
-- ----------------------------------------------------------------------------

select pg_temp.act_as('Bruno');
select public.request_friendship('Alice blocks');
select public.invite_tournament_member_by_display_name('b8000000-0000-4000-8000-000000000001', 'Alice blocks');
select public.invite_tournament_member_by_display_name('b8000000-0000-4000-8000-000000000001', 'Chloé blocks');
select public.create_team_with_players('b8000000-0000-4000-8000-000000000001', 'Équipe 1',
  jsonb_build_array(pg_temp.player('Alice', 'A')));
select pg_temp.record_match(pg_temp.player('Bruno', 'A'), pg_temp.player('Alice', 'B'));

select pg_temp.act_as('Alice');
select public.accept_friendship(pg_temp.person_id('Bruno'));
select public.invite_tournament_member_by_display_name('b8000000-0000-4000-8000-000000000002', 'Bruno blocks');
select pg_temp.assert_equal(pg_temp.invitation_count(), '4', 'cas 1 : invitations avant le blocage');

select pg_temp.assert_blocked(
  format('select public.block_player(%L)', pg_temp.person_id('Alice')), 'self_block', 'cas 1 : soi-même');
select pg_temp.assert_blocked(
  format('select public.block_player(%L)', gen_random_uuid()), 'player_not_found', 'cas 1 : inconnu');
select pg_temp.assert_blocked('select public.block_player(null)', 'player_not_found', 'cas 1 : null');

select public.block_player(pg_temp.person_id('Bruno'));
select public.block_player(pg_temp.person_id('Bruno'));
select pg_temp.assert_equal(
  pg_temp.names(public.get_friendships()->'friends') || '/' || pg_temp.names(public.get_friendships()->'blocked'),
  '/Bruno blocks', 'cas 1 : l''ami devient un joueur bloqué');
select pg_temp.assert_equal(pg_temp.invitation_count(), '1',
  'cas 1 : seule l''invitation de Chloé reste');

reset role;
select pg_temp.assert_equal(
  (select display_name || ':' || coalesce(user_id::text, '-') from public.team_players
    where tournament_id = 'b8000000-0000-4000-8000-000000000001'),
  'Alice blocks:-', 'cas 1 : le nom écrit dans l''équipe reste, sans compte');

-- ----------------------------------------------------------------------------
-- Cas 2 : la personne bloquée
-- ----------------------------------------------------------------------------

select pg_temp.act_as('Bruno');
select pg_temp.assert_blocked($sql$ select public.request_friendship('Alice blocks') $sql$,
  'player_unavailable', 'cas 2 : demande d''ami');
select pg_temp.assert_blocked($sql$
  select public.invite_tournament_member_by_display_name('b8000000-0000-4000-8000-000000000001', 'Alice blocks') $sql$,
  'player_unavailable', 'cas 2 : invitation à un tournoi');
select pg_temp.assert_blocked($sql$
  select pg_temp.record_match(pg_temp.player('Bruno', 'A'), pg_temp.player('Alice', 'B')) $sql$,
  'player_unavailable', 'cas 2 : invitation à un match libre');
select pg_temp.assert_equal(
  (select string_agg(key, ',') from json_object_keys(public.get_user_profile(pg_temp.person_id('Alice'))) as key),
  'profile,restricted', 'cas 2 : un profil public se montre comme un profil privé');

-- Un nom sans compte reste permis : le match compte pour Bruno seul.
select pg_temp.record_match(pg_temp.player('Bruno', 'A'),
  jsonb_build_object('side', 'B', 'user_id', null, 'display_name', 'Alice'));

-- ----------------------------------------------------------------------------
-- Cas 3 : celui qui a bloqué
-- ----------------------------------------------------------------------------

select pg_temp.act_as('Alice');
select pg_temp.assert_blocked($sql$ select public.request_friendship('Bruno blocks') $sql$,
  'player_blocked', 'cas 3 : demande d''ami');
select pg_temp.assert_blocked($sql$
  select public.invite_tournament_member_by_display_name('b8000000-0000-4000-8000-000000000002', 'Bruno blocks') $sql$,
  'player_blocked', 'cas 3 : invitation à un tournoi');
select pg_temp.assert_blocked($sql$
  select pg_temp.record_match(pg_temp.player('Alice', 'A'), pg_temp.player('Bruno', 'B')) $sql$,
  'player_blocked', 'cas 3 : invitation à un match libre');
select pg_temp.assert_equal(
  (public.get_user_profile(pg_temp.person_id('Bruno'))->'restricted')::text, null,
  'cas 3 : le profil public de Bruno lui reste ouvert');

-- ----------------------------------------------------------------------------
-- Cas 4 : le blocage reste secret
-- ----------------------------------------------------------------------------

select pg_temp.act_as('Bruno');
select pg_temp.assert_equal(
  (public.get_friendships()->'blocked')::text, '[]', 'cas 4 : la liste ne montre pas qui me bloque');
select pg_temp.assert_blocked('select 1 from public.player_blocks', '42501', 'cas 4 : lecture directe');
select pg_temp.assert_blocked(
  format('insert into public.player_blocks values (%L, %L)', pg_temp.person_id('Bruno'), pg_temp.person_id('Alice')),
  '42501', 'cas 4 : écriture directe');
select pg_temp.assert_blocked('delete from public.player_blocks', '42501', 'cas 4 : effacement direct');
select pg_temp.assert_blocked(
  format('select private.current_user_is_blocked_by(%L)', pg_temp.person_id('Alice')),
  '42501', 'cas 4 : la règle ne s''interroge pas');
-- Débloquer ne lève que son propre blocage.
select public.unblock_player(pg_temp.person_id('Alice'));
select pg_temp.assert_blocked($sql$ select public.request_friendship('Alice blocks') $sql$,
  'player_unavailable', 'cas 4 : Bruno ne se débloque pas lui-même');

-- ----------------------------------------------------------------------------
-- Cas 5 : débloquer
-- ----------------------------------------------------------------------------

select pg_temp.act_as('Alice');
select public.unblock_player(pg_temp.person_id('Bruno'));
select public.unblock_player(pg_temp.person_id('Bruno'));
select pg_temp.assert_equal(
  public.get_friendships()::jsonb::text,
  '{"sent": [], "blocked": [], "friends": [], "received": []}', 'cas 5 : ni ami, ni bloqué');

select pg_temp.act_as('Bruno');
select pg_temp.assert_equal(
  public.request_friendship('Alice blocks')::text, 'pending', 'cas 5 : la demande repart');

-- ----------------------------------------------------------------------------
-- Cas 6 : les noms du journal d'Alice
--
-- Alice et Chloé contre David et « Papi », un nom sans compte. David est privé.
-- ----------------------------------------------------------------------------

select pg_temp.act_as('Alice');
select pg_temp.record_match(
  pg_temp.player('Alice', 'A'), pg_temp.player('Chloé', 'A'), pg_temp.player('David', 'B'),
  jsonb_build_object('side', 'B', 'user_id', null, 'display_name', 'Papi'));
reset role;
update public.free_matches set visibility = 'public' where created_by = pg_temp.person_id('Alice');
update public.profiles set visibility = 'private' where id = pg_temp.person_id('David');

create function pg_temp.accept_everything(p_name text)
returns void language plpgsql as $$
declare
  v_invitation_id uuid;
begin
  perform pg_temp.act_as(p_name);
  for v_invitation_id in
    select (entry->>'id')::uuid
      from jsonb_array_elements(public.get_my_invitations()->'free_matches') as entry
  loop
    perform public.accept_free_match_invitation(v_invitation_id);
  end loop;
end;
$$;
select pg_temp.accept_everything('Chloé');
select pg_temp.accept_everything('David');

create function pg_temp.names_in_journal_of_alice(p_as_stranger boolean default false)
returns text language sql as $$
  select pg_temp.names(entry->'teammates') || ' / ' || pg_temp.names(entry->'opponents')
    from json_array_elements(
           public.get_user_profile(pg_temp.person_id('Alice'), p_as_stranger)->'free_matches') as entry;
$$;

select pg_temp.act_as('Bruno');
select pg_temp.assert_equal(pg_temp.names_in_journal_of_alice(),
  'Chloé blocks / Un joueur, Un joueur', 'cas 6 : un inconnu ne lit que les profils publics');
select pg_temp.assert_equal(
  (select entry->'opponents' from json_array_elements(
     public.get_user_profile(pg_temp.person_id('Alice'))->'free_matches') as entry)::jsonb->0->>'user_id',
  null, 'cas 6 : un nom masqué ne porte pas d''identifiant');

select pg_temp.act_as('David');
select pg_temp.assert_equal(pg_temp.names_in_journal_of_alice(),
  'Chloé blocks / David blocks, Un joueur', 'cas 6 : chacun reconnaît son propre nom');

select pg_temp.act_as('Alice');
select pg_temp.assert_equal(pg_temp.names_in_journal_of_alice(),
  'Chloé blocks / David blocks, Papi', 'cas 6 : Alice lit tout son journal');
select pg_temp.assert_equal(pg_temp.names_in_journal_of_alice(true),
  'Chloé blocks / Un joueur, Un joueur', 'cas 6 : l''aperçu montre ce que lit un inconnu');

select public.accept_friendship(pg_temp.person_id('Bruno'));
select pg_temp.act_as('Bruno');
select pg_temp.assert_equal(pg_temp.names_in_journal_of_alice(),
  'Chloé blocks / David blocks, Papi', 'cas 6 : un ami lit tout');

-- ----------------------------------------------------------------------------
-- Cas 7 : premier réglage du profil
-- ----------------------------------------------------------------------------

select pg_temp.act_as('Chloé');
select pg_temp.assert_equal(
  (select confirmed_at from public.get_my_profile())::text, null, 'cas 7 : rien de confirmé au départ');
select pg_temp.assert_blocked($sql$ select public.confirm_my_profile('  ', 'private') $sql$,
  'invalid_display_name', 'cas 7 : pseudo vide');
select pg_temp.assert_blocked($sql$ select public.confirm_my_profile(repeat('a', 51), 'private') $sql$,
  'invalid_display_name', 'cas 7 : pseudo trop long');
select pg_temp.assert_blocked($sql$ select public.confirm_my_profile('Chloé', null) $sql$,
  'invalid_visibility', 'cas 7 : sans visibilité');
select pg_temp.assert_blocked($sql$ select public.confirm_my_profile(' ALICE blocks', 'private') $sql$,
  'display_name_taken', 'cas 7 : pseudo déjà pris');
select public.confirm_my_profile('  Chloé la pointeuse ', 'private');
select pg_temp.assert_equal(
  (select display_name || ' ' || visibility || ' ' || (confirmed_at is not null)
     from public.get_my_profile()),
  'Chloé la pointeuse private true', 'cas 7 : pseudo et réglage confirmés ensemble');
select pg_temp.assert_blocked('select confirmed_at from public.profiles', '42501',
  'cas 7 : la date ne se lit pas en direct');

reset role;
set local role anon;
select pg_temp.assert_blocked(
  $sql$ select public.block_player('a8000000-0000-4000-8000-000000000001') $sql$,
  '42501', 'cas 7 : un visiteur sans compte ne bloque personne');

reset role;
rollback;

select 'player_blocks_check : tous les cas passent' as resultat;
