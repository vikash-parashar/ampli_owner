-- YouTube channel snapshots for the web dashboard: one row per IST day, overwritten by later syncs that day.
CREATE TABLE yt_channel_days (
  day         date PRIMARY KEY,
  subscribers bigint,                       -- NULL when YouTube did not say
  video_views bigint NOT NULL,              -- sum of every video's latest known views
  videos      integer NOT NULL
);

CREATE TABLE yt_videos (
  id           text PRIMARY KEY,
  title        text NOT NULL,
  product      text NOT NULL DEFAULT 'other', -- mp3, carhub, naukri, dnd (Do Not Die) or other, from the title
  published_at timestamptz NOT NULL
);

CREATE TABLE yt_video_days (
  video_id text NOT NULL REFERENCES yt_videos(id) ON DELETE CASCADE,
  day      date NOT NULL,
  views    bigint NOT NULL,
  likes    bigint NOT NULL DEFAULT 0,
  PRIMARY KEY (video_id, day)
);

ALTER TABLE integrations DROP CONSTRAINT integrations_kind_check;
ALTER TABLE integrations ADD CONSTRAINT integrations_kind_check CHECK (kind IN ('admob', 'play', 'youtube'));
