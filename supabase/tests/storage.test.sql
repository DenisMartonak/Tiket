begin;
\ir _helpers.psql
select no_plan();
select t.new_user(1, 'Anna'); select t.new_user(2, 'Peter');
select results_eq($$select public, file_size_limit, allowed_mime_types from storage.buckets where id = 'avatars'$$,
  $$values (true, 2097152::bigint, array['image/jpeg','image/png','image/webp'])$$, 'the bucket is public, 2 MB, pictures only');
select t.login(1);
select lives_ok($$insert into storage.objects (bucket_id, name, owner_id) values ('avatars', t.uid(1) || '/a.jpg', t.uid(1)::text)$$, 'own folder is writable');
select throws_ok($$insert into storage.objects (bucket_id, name, owner_id) values ('avatars', t.uid(2) || '/a.jpg', t.uid(1)::text)$$, '42501', null, 'others are not');
select throws_ok($$insert into storage.objects (bucket_id, name, owner_id) values ('avatars', 'a.jpg', t.uid(1)::text)$$, '42501', null, 'nor is the top level');
select lives_ok($$update profiles set avatar_path = t.uid(1) || '/a.jpg' where id = t.uid(1)$$, 'a picture from the own folder can be used');
select throws_ok($$update profiles set avatar_path = t.uid(2) || '/a.jpg' where id = t.uid(1)$$, '23514', null, 'someone else''s cannot');
select lives_ok($$update profiles set avatar_path = null where id = t.uid(1)$$, 'the picture can be removed');
reset role;
select * from finish();
rollback;
