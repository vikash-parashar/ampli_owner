// Package youtube reads a channel's public numbers: through the YouTube Data API when an API key is set,
// otherwise from the public RSS feed (latest 15 videos) and the channel's About page.
package youtube

import (
	"context"
	"encoding/json"
	"encoding/xml"
	"errors"
	"fmt"
	"io"
	"math"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"time"
)

type Video struct {
	ID        string
	Title     string
	Published time.Time
	Views     int64
	Likes     int64
}

type Snapshot struct {
	Subscribers *int64 // nil when YouTube did not say
	Videos      []Video
}

type Client struct {
	ChannelID string
	apiKey    string
	http      *http.Client
	site, api string
	pause     time.Duration
}

func New(channelID, apiKey string) *Client {
	return &Client{ChannelID: channelID, apiKey: apiKey, http: &http.Client{Timeout: 15 * time.Second},
		site: "https://www.youtube.com", api: "https://www.googleapis.com/youtube/v3", pause: 2 * time.Second}
}

func (c *Client) Configured() bool { return c != nil && c.ChannelID != "" }

// Fetch returns the channel's current numbers. A subscriber count that can't be read is left nil, not an error.
func (c *Client) Fetch(ctx context.Context) (Snapshot, error) {
	if c.apiKey != "" {
		return c.fetchAPI(ctx)
	}
	return c.fetchPublic(ctx)
}

// ---- public pages ----

type feed struct {
	Entries []struct {
		ID        string    `xml:"http://www.youtube.com/xml/schemas/2015 videoId"`
		Title     string    `xml:"title"`
		Published time.Time `xml:"published"`
		Group     struct {
			Community struct {
				Rating struct {
					Count int64 `xml:"count,attr"`
				} `xml:"starRating"`
				Stats struct {
					Views int64 `xml:"views,attr"`
				} `xml:"statistics"`
			} `xml:"community"`
		} `xml:"group"`
	} `xml:"entry"`
}

func (c *Client) fetchPublic(ctx context.Context) (Snapshot, error) {
	var s Snapshot
	b, err := c.get(ctx, c.site+"/feeds/videos.xml?channel_id="+url.QueryEscape(c.ChannelID))
	if err != nil {
		return s, fmt.Errorf("the public video feed failed (%w); it is often down, and a free YOUTUBE_API_KEY on the server avoids it", err)
	}
	var f feed
	if err := xml.Unmarshal(b, &f); err != nil {
		return s, fmt.Errorf("video feed: %w", err)
	}
	for _, e := range f.Entries {
		s.Videos = append(s.Videos, Video{ID: e.ID, Title: e.Title, Published: e.Published,
			Views: e.Group.Community.Stats.Views, Likes: e.Group.Community.Rating.Count})
	}
	if b, err := c.get(ctx, c.site+"/channel/"+url.PathEscape(c.ChannelID)+"/about"); err == nil {
		s.Subscribers = parseSubscribers(b)
	}
	return s, nil
}

var subscribers = regexp.MustCompile(`"subscriberCountText":"([\d.,]+)([KM]?) subscribers?"`)

func parseSubscribers(page []byte) *int64 {
	m := subscribers.FindSubmatch(page)
	if m == nil {
		return nil
	}
	f, err := strconv.ParseFloat(strings.ReplaceAll(string(m[1]), ",", ""), 64)
	if err != nil {
		return nil
	}
	n := int64(math.Round(f * map[string]float64{"": 1, "K": 1e3, "M": 1e6}[string(m[2])]))
	return &n
}

// ---- Data API ----

func (c *Client) fetchAPI(ctx context.Context) (Snapshot, error) {
	var s Snapshot
	var ch struct {
		Items []struct {
			Statistics struct {
				Subscribers int64 `json:"subscriberCount,string"`
				Hidden      bool  `json:"hiddenSubscriberCount"`
			} `json:"statistics"`
			Content struct {
				Playlists struct {
					Uploads string `json:"uploads"`
				} `json:"relatedPlaylists"`
			} `json:"contentDetails"`
		} `json:"items"`
	}
	if err := c.call(ctx, "channels", url.Values{"part": {"statistics,contentDetails"}, "id": {c.ChannelID}}, &ch); err != nil {
		return s, err
	}
	if len(ch.Items) == 0 {
		return s, errors.New("channel not found")
	}
	if st := ch.Items[0].Statistics; !st.Hidden {
		s.Subscribers = &st.Subscribers
	}
	page := ""
	for range 20 { // up to 1000 videos
		var list struct {
			Next  string `json:"nextPageToken"`
			Items []struct {
				Content struct {
					VideoID string `json:"videoId"`
				} `json:"contentDetails"`
			} `json:"items"`
		}
		q := url.Values{"part": {"contentDetails"}, "maxResults": {"50"}, "playlistId": {ch.Items[0].Content.Playlists.Uploads}}
		if page != "" {
			q.Set("pageToken", page)
		}
		if err := c.call(ctx, "playlistItems", q, &list); err != nil {
			return s, err
		}
		ids := make([]string, 0, len(list.Items))
		for _, it := range list.Items {
			ids = append(ids, it.Content.VideoID)
		}
		if len(ids) > 0 {
			var vs struct {
				Items []struct {
					ID      string `json:"id"`
					Snippet struct {
						Title     string    `json:"title"`
						Published time.Time `json:"publishedAt"`
					} `json:"snippet"`
					Statistics struct {
						Views int64 `json:"viewCount,string"`
						Likes int64 `json:"likeCount,string"`
					} `json:"statistics"`
				} `json:"items"`
			}
			if err := c.call(ctx, "videos", url.Values{"part": {"snippet,statistics"}, "id": {strings.Join(ids, ",")}}, &vs); err != nil {
				return s, err
			}
			for _, v := range vs.Items {
				s.Videos = append(s.Videos, Video{v.ID, v.Snippet.Title, v.Snippet.Published, v.Statistics.Views, v.Statistics.Likes})
			}
		}
		if page = list.Next; page == "" {
			break
		}
	}
	return s, nil
}

func (c *Client) call(ctx context.Context, method string, q url.Values, out any) error {
	q.Set("key", c.apiKey)
	b, err := c.get(ctx, c.api+"/"+method+"?"+q.Encode())
	if err != nil {
		return fmt.Errorf("%s: %w", method, err)
	}
	return json.Unmarshal(b, out)
}

// get tries eight times: the public feed answers 503 more often than not at times, then works a second later. Errors never carry the URL (it can hold the key).
func (c *Client) get(ctx context.Context, u string) ([]byte, error) {
	var last error
	for try := range 8 {
		if try > 0 {
			select {
			case <-ctx.Done():
				return nil, ctx.Err()
			case <-time.After(c.pause):
			}
		}
		req, err := http.NewRequestWithContext(ctx, http.MethodGet, u, nil)
		if err != nil {
			return nil, errors.New("bad request")
		}
		req.Header.Set("Accept-Language", "en")
		res, err := c.http.Do(req)
		if err != nil {
			var ue *url.Error
			if errors.As(err, &ue) {
				err = ue.Err
			}
			last = err
			continue
		}
		b, err := io.ReadAll(io.LimitReader(res.Body, 8<<20))
		res.Body.Close()
		if err == nil && res.StatusCode == http.StatusOK {
			return b, nil
		}
		last = fmt.Errorf("YouTube answered %d", res.StatusCode)
		if res.StatusCode >= 400 && res.StatusCode < 500 && res.StatusCode != http.StatusTooManyRequests && res.StatusCode != http.StatusNotFound {
			break // a wrong key won't fix itself
		}
	}
	return nil, last
}

// Product guesses which app a video promotes from its title.
func Product(title string) string {
	t := strings.ToLower(title)
	switch {
	case strings.Contains(t, "do not die"):
		return "dnd"
	case strings.Contains(t, "car hub"), strings.Contains(t, "ampli drive"):
		return "carhub"
	case strings.Contains(t, "naukri"):
		return "naukri"
	case strings.Contains(t, "ampli"):
		return "mp3"
	}
	return "other"
}
