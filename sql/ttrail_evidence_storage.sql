begin;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('ttrail-evidence','ttrail-evidence',false,10485760,array['image/jpeg','image/png','image/webp','application/octet-stream','application/gpx+xml','application/xml','text/xml','application/vnd.garmin.tcx+xml','application/vnd.ant.fit'])
on conflict(id) do nothing;
create policy ttrail_evidence_insert on storage.objects for insert to authenticated with check (bucket_id='ttrail-evidence' and (storage.foldername(name))[1]=auth.uid()::text and exists(select 1 from public.ttrail_athletes where id=auth.uid()));
create policy ttrail_evidence_read on storage.objects for select to authenticated using (bucket_id='ttrail-evidence' and ((storage.foldername(name))[1]=auth.uid()::text or public.ttrail_is_admin()));
commit;