-- Private proof storage for manual deposit review.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('deposit-proofs','deposit-proofs',false,5242880,array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set
  public=false,
  file_size_limit=5242880,
  allowed_mime_types=array['image/jpeg','image/png','image/webp'];

drop policy if exists nx_users_upload_own_deposit_proof on storage.objects;
create policy nx_users_upload_own_deposit_proof
on storage.objects for insert to authenticated
with check (
  bucket_id='deposit-proofs'
  and (storage.foldername(name))[1]=auth.uid()::text
);
