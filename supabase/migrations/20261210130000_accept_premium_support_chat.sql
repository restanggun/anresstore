begin;

create function public.open_premium_support_chat(p_order uuid, p_room uuid)
returns table(conversation_id uuid)
language plpgsql security invoker set search_path = '' as $$
declare
  premium public.premium_orders;
  room_id uuid;
begin
  select * into premium from public.premium_orders
  where id = p_order and payment_mode = 'live' and archived_at is null
    and user_id is not null and status in ('paid', 'delivered')
  for update;
  if not found then return; end if;

  room_id := premium.conversation_id;
  if room_id is null then
    room_id := p_room;
    perform public.create_support_ticket(room_id, premium.user_id, 'Aplikasi premium ' || premium.id::text, null);
    update public.premium_orders set conversation_id = room_id where id = premium.id;
  end if;

  update public.support_conversations
  set status = 'in_progress', updated_at = now()
  where id = room_id and user_id = premium.user_id and status = 'new';

  return query select room_id;
end;
$$;

revoke all on function public.open_premium_support_chat(uuid, uuid) from public, anon, authenticated;
grant execute on function public.open_premium_support_chat(uuid, uuid) to service_role;

notify pgrst, 'reload schema';
commit;
