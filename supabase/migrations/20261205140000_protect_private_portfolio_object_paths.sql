-- Do not expose private storage object paths (which include owner identifiers) through public row reads.
-- Artist owners load their own media through the authenticated artist-portfolio-media function;
-- public discovery and admin review use their separately authorized server endpoints.
REVOKE SELECT (media_url) ON TABLE public.portfolio_items FROM anon, authenticated;
REVOKE SELECT (avatar_url) ON TABLE public.artists FROM anon, authenticated;
