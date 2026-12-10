-- Trip feed visibility: friends (default) vs anyone on Trips tab.
-- Join policy remains trips.open_to_join. Invite links still work for anyone with the token.
-- Free-plan safe: one-time DDL + RPC replace; partial index; no cron.

alter table public.trips
  add column if not exists feed_visibility text not null default 'friends';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'trips_feed_visibility_check'
  ) then
    alter table public.trips
      add constraint trips_feed_visibility_check
      check (feed_visibility in ('friends', 'anyone'));
  end if;
end $$;

create index if not exists trips_feed_visibility_anyone_idx
  on public.trips (created_at desc)
  where feed_visibility = 'anyone' and status <> 'tentative';

-- ---------------------------------------------------------------------------
-- Host can change feed visibility after create
-- ---------------------------------------------------------------------------
create or replace function public.set_trip_feed_visibility(
  p_trip_id uuid,
  p_visibility text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  t public.trips%rowtype;
  vis text := lower(trim(coalesce(p_visibility, 'friends')));
begin
  if me is null then raise exception 'Not authenticated'; end if;
  if vis not in ('friends', 'anyone') then
    raise exception 'Invalid feed visibility';
  end if;

  select * into t from public.trips where id = p_trip_id;
  if not found then raise exception 'Trip not found'; end if;
  if t.owner_id <> me then raise exception 'Only the host can change visibility'; end if;

  update public.trips
  set feed_visibility = vis
  where id = p_trip_id
    and feed_visibility is distinct from vis;
end;
$$;

revoke all on function public.set_trip_feed_visibility(uuid, text) from public;
grant execute on function public.set_trip_feed_visibility(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- create_trip: accept feed visibility (default friends)
-- ---------------------------------------------------------------------------
create or replace function public.create_trip(
  p_destination_city text,
  p_destination_country text,
  p_latitude double precision default null,
  p_longitude double precision default null,
  p_date_start date default null,
  p_date_end date default null,
  p_date_label text default null,
  p_description text default null,
  p_open_to_join boolean default true,
  p_max_members integer default null,
  p_invitee_ids uuid[] default '{}'::uuid[],
  p_notify_friends boolean default false,
  p_feed_visibility text default 'friends'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  tid uuid;
  token text;
  album_id uuid;
  channel_id uuid;
  invitee uuid;
  invite_id uuid;
  friend record;
  my_name text;
  vis text := lower(trim(coalesce(p_feed_visibility, 'friends')));
begin
  if me is null then raise exception 'Not authenticated'; end if;
  if coalesce(trim(p_destination_city), '') = '' then
    raise exception 'Destination city required';
  end if;
  if vis not in ('friends', 'anyone') then
    vis := 'friends';
  end if;

  select full_name into my_name from public.profiles where id = me;

  insert into public.trips (
    owner_id, status, open_to_join, feed_visibility,
    destination_city, destination_country,
    date_label, date_start, date_end,
    latitude, longitude, description, max_members
  ) values (
    me, 'planning', coalesce(p_open_to_join, true), vis,
    trim(p_destination_city), coalesce(nullif(trim(p_destination_country), ''), ''),
    p_date_label, p_date_start, p_date_end,
    p_latitude, p_longitude, nullif(trim(coalesce(p_description, '')), ''),
    p_max_members
  )
  returning id, invite_token into tid, token;

  insert into public.trip_members(trip_id, user_id, role)
  values (tid, me, 'owner');

  album_id := public.ensure_trip_album(tid);
  channel_id := public.ensure_trip_channel(tid);

  perform public.passport_apply_trip_unlock(
    me, tid, trim(p_destination_city),
    coalesce(nullif(trim(p_destination_country), ''), ''),
    p_latitude, p_longitude
  );

  if p_invitee_ids is not null then
    foreach invitee in array p_invitee_ids
    loop
      if invitee is null or invitee = me then
        continue;
      end if;
      insert into public.trip_invites(trip_id, inviter_id, invitee_id, status)
      values (tid, me, invitee, 'pending')
      on conflict (trip_id, invitee_id) do update
        set status = 'pending', inviter_id = me
      returning id into invite_id;

      insert into public.notifications(user_id, kind, title, body, data)
      values (
        invitee,
        'trip_invite',
        'Trip invite',
        coalesce(my_name, 'Someone') || ' invited you to ' || trim(p_destination_city),
        jsonb_build_object(
          'trip_id', tid,
          'invite_id', invite_id,
          'invitee_id', invitee,
          'inviter_id', me
        )
      );
    end loop;
  end if;

  if coalesce(p_notify_friends, false) then
    for friend in
      select f.user_id as recipient_id
      from public.friendships f
      where f.friend_id = me
    loop
      if friend.recipient_id = me then continue; end if;
      if p_invitee_ids is not null and friend.recipient_id = any (p_invitee_ids) then
        continue;
      end if;
      insert into public.notifications(user_id, kind, title, body, data)
      values (
        friend.recipient_id,
        'trip_created',
        'New trip',
        coalesce(my_name, 'A friend') || ' is planning a trip to ' || trim(p_destination_city),
        jsonb_build_object('trip_id', tid, 'owner_id', me)
      );
    end loop;
  end if;

  return jsonb_build_object(
    'trip_id', tid,
    'invite_token', token,
    'channel_id', channel_id,
    'album_id', album_id
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- publish_tentative_trip: set feed visibility on publish
-- ---------------------------------------------------------------------------
create or replace function public.publish_tentative_trip(
  p_trip_id uuid,
  p_open_to_join boolean default true,
  p_max_members integer default null,
  p_notify_friends boolean default false,
  p_invitee_ids uuid[] default '{}'::uuid[],
  p_feed_visibility text default 'friends'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  t public.trips%rowtype;
  invitee uuid;
  invite_id uuid;
  friend record;
  my_name text;
  vis text := lower(trim(coalesce(p_feed_visibility, 'friends')));
begin
  if me is null then raise exception 'Not authenticated'; end if;
  if p_trip_id is null then raise exception 'Trip required'; end if;
  if vis not in ('friends', 'anyone') then
    vis := 'friends';
  end if;

  select * into t from public.trips where id = p_trip_id;
  if not found then raise exception 'Trip not found'; end if;
  if t.owner_id <> me then raise exception 'Only the owner can publish this draft'; end if;
  if t.status <> 'tentative' then raise exception 'Not a draft trip'; end if;

  select full_name into my_name from public.profiles where id = me;

  update public.trips set
    status = 'planning',
    open_to_join = coalesce(p_open_to_join, false),
    max_members = p_max_members,
    feed_visibility = vis
  where id = p_trip_id;

  perform public.passport_apply_trip_unlock(
    me, p_trip_id, t.destination_city,
    coalesce(nullif(trim(t.destination_country), ''), ''),
    t.latitude, t.longitude
  );

  if p_invitee_ids is not null then
    foreach invitee in array p_invitee_ids
    loop
      if invitee is null or invitee = me then
        continue;
      end if;
      if exists (
        select 1 from public.trip_members tm
        where tm.trip_id = p_trip_id and tm.user_id = invitee
      ) then
        continue;
      end if;
      insert into public.trip_invites(trip_id, inviter_id, invitee_id, status)
      values (p_trip_id, me, invitee, 'pending')
      on conflict (trip_id, invitee_id) do update
        set status = 'pending', inviter_id = me
      returning id into invite_id;

      insert into public.notifications(user_id, kind, title, body, data)
      values (
        invitee,
        'trip_invite',
        'Trip invite',
        coalesce(my_name, 'Someone') || ' invited you to ' || t.destination_city,
        jsonb_build_object(
          'trip_id', p_trip_id,
          'invite_id', invite_id,
          'invitee_id', invitee,
          'inviter_id', me
        )
      );
    end loop;
  end if;

  if coalesce(p_notify_friends, false) then
    for friend in
      select f.user_id as recipient_id
      from public.friendships f
      where f.friend_id = me
    loop
      if friend.recipient_id = me then continue; end if;
      if p_invitee_ids is not null and friend.recipient_id = any (p_invitee_ids) then
        continue;
      end if;
      insert into public.notifications(user_id, kind, title, body, data)
      values (
        friend.recipient_id,
        'trip_created',
        'New trip',
        coalesce(my_name, 'A friend') || ' is planning a trip to ' || t.destination_city,
        jsonb_build_object('trip_id', p_trip_id, 'owner_id', me)
      );
    end loop;
  end if;

  return jsonb_build_object('trip_id', p_trip_id, 'status', 'planning');
end;
$$;

-- ---------------------------------------------------------------------------
-- list_trips_feed: include public (anyone) upcoming/planning trips for all users
-- ---------------------------------------------------------------------------
create or replace function public.list_trips_feed(p_mine_only boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := auth.uid();
  result jsonb := '[]'::jsonb;
begin
  if me is null then
    raise exception 'Not authenticated';
  end if;

  select coalesce(
    jsonb_agg(row_data order by created_at desc),
    '[]'::jsonb
  )
  into result
  from (
    select
      t.created_at,
      jsonb_build_object(
        'id', t.id,
        'owner_id', t.owner_id,
        'status', t.status,
        'open_to_join', t.open_to_join,
        'feed_visibility', t.feed_visibility,
        'destination_city', t.destination_city,
        'destination_country', t.destination_country,
        'date_label', t.date_label,
        'date_start', t.date_start,
        'date_end', t.date_end,
        'leaving_time', case
          when public.is_trip_member(me, t.id) then t.leaving_time
          else null
        end,
        'description', case
          when public.is_trip_member(me, t.id) then t.description
          else null
        end,
        'max_members', t.max_members,
        'invite_token', case
          when public.is_trip_member(me, t.id) then t.invite_token
          else null
        end,
        'latitude', case
          when public.is_trip_member(me, t.id) then t.latitude
          else null
        end,
        'longitude', case
          when public.is_trip_member(me, t.id) then t.longitude
          else null
        end,
        'member_ids', coalesce((
          select jsonb_agg(tm.user_id)
          from public.trip_members tm
          where tm.trip_id = t.id
        ), '[]'::jsonb),
        'my_join_status', (
          select r.status
          from public.trip_join_requests r
          where r.trip_id = t.id and r.requester_id = me
          limit 1
        ),
        'my_pending_invite_id', (
          select i.id
          from public.trip_invites i
          where i.trip_id = t.id
            and i.invitee_id = me
            and i.status = 'pending'
          limit 1
        ),
        'album_id', al.id,
        'photos_private', coalesce(al.photos_private, false),
        'is_following_album', exists (
          select 1 from public.album_followers af
          where af.album_id = al.id and af.user_id = me
        ),
        'album_preview_urls', case
          when al.id is null then '[]'::jsonb
          when coalesce(al.photos_private, false)
               and not public.is_trip_member(me, t.id)
            then '[]'::jsonb
          else coalesce((
            select jsonb_agg(p.image_url order by p.created_at desc)
            from (
              select ap.image_url, ap.created_at
              from public.album_photos ap
              where ap.album_id = al.id
              order by ap.created_at desc
              limit 3
            ) p
          ), '[]'::jsonb)
        end,
        'channel_id', case
          when public.is_trip_member(me, t.id) then (
            select c.id
            from public.channels c
            where c.trip_id = t.id and c.slug = 'trip'
            limit 1
          )
          else null
        end,
        'pending_invitee_ids', case
          when public.is_trip_member(me, t.id) then coalesce((
            select jsonb_agg(i.invitee_id)
            from public.trip_invites i
            where i.trip_id = t.id and i.status = 'pending'
          ), '[]'::jsonb)
          else '[]'::jsonb
        end
      ) as row_data
    from public.trips t
    left join public.trip_albums al on al.trip_id = t.id
    where
      (
        t.status = 'tentative'
        and public.is_trip_member(me, t.id)
      )
      or (
        t.status <> 'tentative'
        and (
          (
            p_mine_only
            and public.is_trip_member(me, t.id)
          )
          or (
            not p_mine_only
            and (
              public.is_trip_member(me, t.id)
              or exists (
                select 1 from public.trip_invites i
                where i.trip_id = t.id
                  and i.invitee_id = me
                  and i.status = 'pending'
              )
              or public.is_friend_of_any_member(me, t.id)
              or public.is_mutual_friend_of_any_member(me, t.id)
              -- Public feed: anyone can see upcoming/planning trips marked anyone
              or (
                t.feed_visibility = 'anyone'
                and (t.date_end is null or t.date_end >= current_date)
              )
            )
          )
        )
      )
  ) feed;

  return result;
end;
$$;
