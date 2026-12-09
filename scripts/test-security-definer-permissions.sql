\set ON_ERROR_STOP on
insert into public.user_roles values
 ('10000000-0000-4000-8000-000000000001','customer'),
 ('10000000-0000-4000-8000-000000000002','artist'),
 ('10000000-0000-4000-8000-000000000003','admin');
insert into public.artists(id,user_id,status) values
 ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002','pending'),
 ('20000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000003','pending'),
 ('20000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000004','pending');
insert into public.portfolio_items(id,artist_id) values
 ('30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001'),
 ('30000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000001'),
 ('30000000-0000-4000-8000-000000000003','20000000-0000-4000-8000-000000000002'),
 ('30000000-0000-4000-8000-000000000004','20000000-0000-4000-8000-000000000002'),
 ('30000000-0000-4000-8000-000000000005','20000000-0000-4000-8000-000000000003'),
 ('30000000-0000-4000-8000-000000000006','20000000-0000-4000-8000-000000000003');
insert into public.reels(id,artist_id) values
 ('40000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001'),
 ('40000000-0000-4000-8000-000000000002','20000000-0000-4000-8000-000000000002'),
 ('40000000-0000-4000-8000-000000000003','20000000-0000-4000-8000-000000000003');

-- Customer: cannot perform admin actions or impersonate another role.
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000001',false);
do $customer$
begin
 if public.has_role(auth.uid(),'admin') then raise exception 'customer unexpectedly has admin role'; end if;
 begin perform public.admin_review_artist('20000000-0000-4000-8000-000000000003','approve',null); raise exception 'customer approved artist'; exception when insufficient_privilege then null; end;
 begin perform public.admin_review_reel('40000000-0000-4000-8000-000000000003','approve',null); raise exception 'customer moderated reel'; exception when insufficient_privilege then null; end;
 begin perform public.admin_write_audit('customer_forgery','user',auth.uid(),null,'{}'); raise exception 'customer wrote admin audit'; exception when insufficient_privilege then null; end;
 if not public.toggle_artist_block('20000000-0000-4000-8000-000000000001') then raise exception 'customer block action failed'; end if;
end
$customer$;

-- Artist: cannot approve own profile or review another artist; can block a different artist.
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',false);
do $artist$
begin
 if public.has_role(auth.uid(),'admin') then raise exception 'artist unexpectedly has admin role'; end if;
 begin perform public.admin_review_artist('20000000-0000-4000-8000-000000000001','approve',null); raise exception 'artist self-approved'; exception when insufficient_privilege then null; end;
 begin perform public.admin_review_reel('40000000-0000-4000-8000-000000000003','approve',null); raise exception 'artist moderated reel'; exception when insufficient_privilege then null; end;
 begin perform public.admin_write_audit('artist_forgery','user',auth.uid(),null,'{}'); raise exception 'artist wrote admin audit'; exception when insufficient_privilege then null; end;
 begin perform public.toggle_artist_block('20000000-0000-4000-8000-000000000001'); raise exception 'artist blocked own profile'; exception when insufficient_privilege then null; end;
end
$artist$;

-- Administrator: may review other users, but cannot review their own artist account/reel.
select set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000003',false);
do $admin$
declare r record;
begin
 if not public.has_role(auth.uid(),'admin') then raise exception 'admin role not detected'; end if;
 if public.has_role('10000000-0000-4000-8000-000000000002','admin') then raise exception 'has_role leaked another user role'; end if;
 begin perform public.admin_review_artist('20000000-0000-4000-8000-000000000002','approve',null); raise exception 'admin self-approved artist profile'; exception when insufficient_privilege then null; end;
 begin perform * from public.admin_review_reel('40000000-0000-4000-8000-000000000002','approve',null); raise exception 'admin self-moderated reel'; exception when insufficient_privilege then null; end;
 perform public.admin_review_artist('20000000-0000-4000-8000-000000000003','approve',null);
 perform * from public.admin_review_reel('40000000-0000-4000-8000-000000000003','approve',null);
 perform public.admin_write_audit('permission_test','artist','20000000-0000-4000-8000-000000000003',null,'{"test":true}');
 if (select status from public.artists where id='20000000-0000-4000-8000-000000000003') <> 'active' then raise exception 'admin review did not approve other artist'; end if;
 if (select status from public.artists where id='20000000-0000-4000-8000-000000000002') <> 'pending' then raise exception 'admin self-approval changed own artist status'; end if;
end
$admin$;

select 'customer, artist and admin permission tests passed' as result;
