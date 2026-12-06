-- A post's TikTok sound (PostMusic: { kind: auto | app | track, ... }), null = none.
alter table socia_posts add column if not exists music jsonb;
