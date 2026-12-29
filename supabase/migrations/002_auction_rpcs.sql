-- Auction Arena: Server-Authoritative Atomic Bidding & Settlement RPCs
-- Uses SELECT ... FOR UPDATE row locking to eliminate race conditions,
-- double deductions, duplicate sales, and late post-deadline bids.

create or replace function public.place_bid_atomic(
  p_room_id uuid,
  p_team_id uuid,
  p_amount bigint,
  p_expected_bid_version bigint,
  p_is_bot boolean default false
) returns jsonb
language plpgsql
security definer
as $$
declare
  v_room public.auction_rooms%rowtype;
  v_settings public.auction_settings%rowtype;
  v_active public.active_auctions%rowtype;
  v_team public.teams%rowtype;
  v_player public.players%rowtype;
  v_squad_count integer;
  v_overseas_count integer;
  v_reserved bigint;
  v_max_allowed bigint;
  v_increment bigint;
  v_new_deadline timestamptz;
begin
  select * into v_room from public.auction_rooms where id = p_room_id for update;
  if not found or v_room.status <> 'running' then
    return jsonb_build_object('ok', false, 'error', 'Auction is not running.');
  end if;

  select * into v_active from public.active_auctions where room_id = p_room_id for update;
  if not found or v_active.phase not in ('opening', 'bidding') then
    return jsonb_build_object('ok', false, 'error', 'No active bidding lot.');
  end if;

  if v_active.deadline_at is not null and now() > v_active.deadline_at then
    return jsonb_build_object('ok', false, 'error', 'Auction deadline has passed.');
  end if;

  if v_active.bid_version <> p_expected_bid_version then
    return jsonb_build_object('ok', false, 'error', 'Stale bid version. Refreshing latest bid.');
  end if;

  select * into v_settings from public.auction_settings where room_id = p_room_id;
  select * into v_team from public.teams where id = p_team_id and room_id = p_room_id for update;
  select * into v_player from public.players where id = v_active.player_id;

  if v_active.leading_team_id = p_team_id then
    return jsonb_build_object('ok', false, 'error', 'Already highest bidder.');
  end if;
  if p_team_id = any(v_active.passed_team_ids) then
    return jsonb_build_object('ok', false, 'error', 'Team has passed on this player.');
  end if;

  select count(*), count(*) filter (where not pl.is_indian)
  into v_squad_count, v_overseas_count
  from public.team_squads ts
  join public.players pl on pl.id = ts.player_id
  where ts.room_id = p_room_id and ts.team_id = p_team_id;

  if v_squad_count >= v_settings.max_squad_size then
    return jsonb_build_object('ok', false, 'error', 'Maximum squad size reached.');
  end if;

  if v_settings.overseas_limit_enabled and not v_player.is_indian
     and v_overseas_count >= v_settings.max_overseas_in_squad then
    return jsonb_build_object('ok', false, 'error', 'Overseas squad limit reached.');
  end if;

  v_reserved := 0;
  if v_settings.reserve_per_slot_enabled then
    v_reserved := greatest(0, v_settings.min_squad_size - (v_squad_count + 1)) * v_settings.min_reserve_per_slot;
  end if;
  v_max_allowed := greatest(0, v_team.remaining_purse - v_reserved);
  if v_settings.max_spend_per_player is not null then
    v_max_allowed := least(v_max_allowed, v_settings.max_spend_per_player);
  end if;

  if p_amount > v_team.remaining_purse or p_amount > v_max_allowed then
    return jsonb_build_object('ok', false, 'error', 'Bid exceeds available purse or mandatory reserve.');
  end if;

  if v_active.leading_team_id is null then
    if p_amount < v_active.base_price then
      return jsonb_build_object('ok', false, 'error', 'Opening bid must be at least base price.');
    end if;
    v_increment := 0;
  else
    if p_amount <= v_active.current_bid then
      return jsonb_build_object('ok', false, 'error', 'Bid must exceed current highest bid.');
    end if;
    v_increment := p_amount - v_active.current_bid;
  end if;

  v_new_deadline := now() + make_interval(secs => v_settings.reset_seconds_on_bid);

  insert into public.bids(room_id, lot_index, player_id, team_id, amount, increment_amount, is_opening, is_bot)
  values (p_room_id, v_active.lot_index, v_active.player_id, p_team_id, p_amount, v_increment, v_active.leading_team_id is null, p_is_bot);

  update public.active_auctions
  set phase = 'bidding',
      current_bid = p_amount,
      leading_team_id = p_team_id,
      bid_version = bid_version + 1,
      deadline_at = v_new_deadline
  where room_id = p_room_id;

  update public.auction_rooms
  set state_version = state_version + 1, updated_at = now()
  where id = p_room_id;

  return jsonb_build_object(
    'ok', true,
    'current_bid', p_amount,
    'leading_team_id', p_team_id,
    'deadline_at', v_new_deadline
  );
end;
$$;

create or replace function public.finalize_lot_atomic(p_room_id uuid)
returns jsonb
language plpgsql
security definer
as $$
declare
  v_active public.active_auctions%rowtype;
  v_settings public.auction_settings%rowtype;
  v_player public.players%rowtype;
  v_surplus bigint := 0;
  v_bid_count integer;
begin
  select * into v_active from public.active_auctions where room_id = p_room_id for update;
  if not found or v_active.phase not in ('opening', 'bidding') then
    return jsonb_build_object('ok', false, 'error', 'Lot already finalized.');
  end if;

  select * into v_settings from public.auction_settings where room_id = p_room_id;
  select * into v_player from public.players where id = v_active.player_id;
  select count(*) into v_bid_count from public.bids
  where room_id = p_room_id and lot_index = v_active.lot_index and not undone;

  if v_active.leading_team_id is not null then
    if v_settings.overseas_fee_cap_enabled and not v_player.is_indian
       and v_active.current_bid > v_settings.overseas_fee_cap_amount then
      v_surplus := v_active.current_bid - v_settings.overseas_fee_cap_amount;
    end if;

    -- Atomic purse deduction (check prevents negative purse)
    update public.teams
    set remaining_purse = remaining_purse - v_active.current_bid,
        spent_purse = spent_purse + v_active.current_bid
    where id = v_active.leading_team_id and remaining_purse >= v_active.current_bid;
    if not found then
      return jsonb_build_object('ok', false, 'error', 'Insufficient funds during settlement.');
    end if;

    -- Unique constraint guarantees player cannot be sold twice
    insert into public.team_squads(room_id, team_id, player_id, purchase_price, welfare_surplus)
    values (p_room_id, v_active.leading_team_id, v_active.player_id, v_active.current_bid, v_surplus);

    insert into public.auction_results(room_id, lot_index, player_id, status, winning_team_id, winning_price, welfare_surplus, round, bid_count)
    values (p_room_id, v_active.lot_index, v_active.player_id, 'sold', v_active.leading_team_id, v_active.current_bid, v_surplus, v_active.round, v_bid_count);

    update public.active_auctions set phase = 'sold', deadline_at = null where room_id = p_room_id;
    update public.auction_players set status = 'sold' where room_id = p_room_id and player_id = v_active.player_id;

    return jsonb_build_object('ok', true, 'status', 'sold', 'price', v_active.current_bid, 'team_id', v_active.leading_team_id);
  else
    insert into public.auction_results(room_id, lot_index, player_id, status, round, bid_count)
    values (p_room_id, v_active.lot_index, v_active.player_id, 'unsold', v_active.round, v_bid_count)
    on conflict (room_id, player_id) do nothing;

    update public.active_auctions set phase = 'unsold', deadline_at = null where room_id = p_room_id;
    update public.auction_players set status = 'unsold' where room_id = p_room_id and player_id = v_active.player_id;

    return jsonb_build_object('ok', true, 'status', 'unsold');
  end if;
end;
$$;
