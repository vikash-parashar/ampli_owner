package youtube

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

const sampleFeed = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/" xmlns="http://www.w3.org/2005/Atom">
 <title>Yembaro</title><published>2026-12-16T00:00:00+00:00</published>
 <entry><yt:videoId>abc</yt:videoId><title>Level 100 | Do Not Die</title><published>2026-12-19T10:00:00+00:00</published>
  <media:group><media:title>x</media:title><media:community><media:starRating count="5" average="5.00" min="1" max="5"/>
  <media:statistics views="1233"/></media:community></media:group></entry>
</feed>`

func TestPublicFetchRetries(t *testing.T) {
	calls := 0
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/feeds") {
			if calls++; calls == 1 {
				http.Error(w, "busy", 503)
				return
			}
			_, _ = w.Write([]byte(sampleFeed))
			return
		}
		_, _ = w.Write([]byte(`{"subscriberCountText":"1.2K subscribers"}`))
	}))
	defer srv.Close()
	c := New("UC1", "")
	c.site, c.pause = srv.URL, 0
	s, err := c.Fetch(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if len(s.Videos) != 1 || s.Videos[0].ID != "abc" || s.Videos[0].Views != 1233 || s.Videos[0].Likes != 5 || s.Videos[0].Published.Day() != 19 {
		t.Fatalf("videos = %+v", s.Videos)
	}
	if s.Subscribers == nil || *s.Subscribers != 1200 {
		t.Fatalf("subscribers = %v", s.Subscribers)
	}
}

func TestAPIErrorHidesKey(t *testing.T) {
	c := New("UC1", "secret-key")
	c.api, c.pause = "http://127.0.0.1:1", 0
	if _, err := c.Fetch(context.Background()); err == nil || strings.Contains(err.Error(), "secret-key") {
		t.Fatalf("err = %v", err)
	}
}

func TestAPIFetch(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/channels":
			_, _ = w.Write([]byte(`{"items":[{"statistics":{"subscriberCount":"7"},"contentDetails":{"relatedPlaylists":{"uploads":"UU1"}}}]}`))
		case "/playlistItems":
			_, _ = w.Write([]byte(`{"items":[{"contentDetails":{"videoId":"v1"}}]}`))
		case "/videos":
			_, _ = w.Write([]byte(`{"items":[{"id":"v1","snippet":{"title":"Ampli","publishedAt":"2026-12-17T00:00:00Z"},"statistics":{"viewCount":"13"}}]}`))
		}
	}))
	defer srv.Close()
	c := New("UC1", "k")
	c.api = srv.URL
	s, err := c.Fetch(context.Background())
	if err != nil || *s.Subscribers != 7 || len(s.Videos) != 1 || s.Videos[0].Views != 13 {
		t.Fatalf("%+v %v", s, err)
	}
}

func TestProduct(t *testing.T) {
	for title, want := range map[string]string{"POV | Do Not Die #shorts": "dnd", "Just your music | Ampli": "mp3", "Ampli Car Hub": "carhub", "Vlog": "other"} {
		if got := Product(title); got != want {
			t.Errorf("Product(%q) = %q, want %q", title, got, want)
		}
	}
}
