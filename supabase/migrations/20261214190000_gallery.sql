-- Monthly photos already have a unique ready slot. Bound the video and
-- unclassified queries independently of the length of progress history.
create index if not exists media_gallery_page on public.private_media(relationship_id,kind,uploaded_at desc,id) where state='ready';
