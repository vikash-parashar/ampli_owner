package store

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5"
)

type YTVideo struct {
	ID        string
	Title     string
	Product   string
	Published time.Time
}

type YTVideoDay struct {
	VideoID string
	Day     time.Time
	Views   int64
	Likes   int64
}

type YTChannelDay struct {
	Day         time.Time
	Subscribers *int64
	VideoViews  int64
	Videos      int64
}

// SaveYouTube stores one day's snapshot. The channel total is the sum of every video's latest known views, so videos
// that drop out of the feed still count.
func (s *Store) SaveYouTube(ctx context.Context, day time.Time, subscribers *int64, videos []YTVideo, stats []YTVideoDay) error {
	return pgx.BeginFunc(ctx, s.DB, func(tx pgx.Tx) error {
		for _, v := range videos {
			if _, err := tx.Exec(ctx, `INSERT INTO yt_videos (id, title, product, published_at) VALUES ($1,$2,$3,$4)
				ON CONFLICT (id) DO UPDATE SET title=EXCLUDED.title, product=EXCLUDED.product, published_at=EXCLUDED.published_at`, v.ID, v.Title, v.Product, v.Published); err != nil {
				return err
			}
		}
		for _, d := range stats {
			if _, err := tx.Exec(ctx, `INSERT INTO yt_video_days (video_id, day, views, likes) VALUES ($1,$2,$3,$4)
				ON CONFLICT (video_id, day) DO UPDATE SET views=EXCLUDED.views, likes=EXCLUDED.likes`, d.VideoID, day, d.Views, d.Likes); err != nil {
				return err
			}
		}
		_, err := tx.Exec(ctx, `INSERT INTO yt_channel_days (day, subscribers, video_views, videos)
			SELECT $1, $2, COALESCE(sum(views), 0), count(*) FROM
			  (SELECT DISTINCT ON (video_id) views FROM yt_video_days WHERE day <= $1 ORDER BY video_id, day DESC) latest
			ON CONFLICT (day) DO UPDATE SET subscribers=COALESCE(EXCLUDED.subscribers, yt_channel_days.subscribers),
			  video_views=EXCLUDED.video_views, videos=EXCLUDED.videos`, day, subscribers)
		return err
	})
}

// SeedYouTubeDay adds a past channel day unless one is stored already.
func (s *Store) SeedYouTubeDay(ctx context.Context, d YTChannelDay) error {
	_, err := s.DB.Exec(ctx, `INSERT INTO yt_channel_days (day, subscribers, video_views, videos) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING`,
		d.Day, d.Subscribers, d.VideoViews, d.Videos)
	return err
}

// SeedYouTubeVideo adds a past video day unless one is stored already.
func (s *Store) SeedYouTubeVideo(ctx context.Context, v YTVideo, d YTVideoDay) error {
	if _, err := s.DB.Exec(ctx, `INSERT INTO yt_videos (id, title, product, published_at) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING`,
		v.ID, v.Title, v.Product, v.Published); err != nil {
		return err
	}
	_, err := s.DB.Exec(ctx, `INSERT INTO yt_video_days (video_id, day, views, likes) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING`,
		d.VideoID, d.Day, d.Views, d.Likes)
	return err
}

func (s *Store) YTChannelDays(ctx context.Context) ([]YTChannelDay, error) {
	rows, err := s.DB.Query(ctx, `SELECT day, subscribers, video_views, videos FROM yt_channel_days ORDER BY day`)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(r pgx.CollectableRow) (YTChannelDay, error) {
		var d YTChannelDay
		return d, r.Scan(&d.Day, &d.Subscribers, &d.VideoViews, &d.Videos)
	})
}

func (s *Store) YTVideos(ctx context.Context) ([]YTVideo, error) {
	rows, err := s.DB.Query(ctx, `SELECT id, title, product, published_at FROM yt_videos ORDER BY published_at DESC`)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(r pgx.CollectableRow) (YTVideo, error) {
		var v YTVideo
		return v, r.Scan(&v.ID, &v.Title, &v.Product, &v.Published)
	})
}

// YTVideoDays returns every stored video day, oldest first.
func (s *Store) YTVideoDays(ctx context.Context) ([]YTVideoDay, error) {
	rows, err := s.DB.Query(ctx, `SELECT video_id, day, views, likes FROM yt_video_days ORDER BY video_id, day`)
	if err != nil {
		return nil, err
	}
	return pgx.CollectRows(rows, func(r pgx.CollectableRow) (YTVideoDay, error) {
		var d YTVideoDay
		return d, r.Scan(&d.VideoID, &d.Day, &d.Views, &d.Likes)
	})
}
