package api_test

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/vikash-parashar/ampli_owner/server/internal/api"
	"github.com/vikash-parashar/ampli_owner/server/internal/store"
)

func at(day string) func(*api.Server) {
	d, _ := time.Parse(time.DateOnly, day)
	return func(s *api.Server) { s.Now = func() time.Time { return d.Add(6 * time.Hour) } }
}

func login(t *testing.T, srv *httptest.Server, key string) (*http.Cookie, int) {
	t.Helper()
	req, _ := http.NewRequest("POST", srv.URL+"/v1/web/login", jsonBody(t, map[string]string{"token": key}))
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	for _, c := range res.Cookies() {
		if c.Name == "ampli_session" {
			return c, res.StatusCode
		}
	}
	return nil, res.StatusCode
}

func TestWebSession(t *testing.T) {
	var as *api.Server
	srv, _ := newServerWith(t, func(s *api.Server) { as = s })
	if c, code := login(t, srv, "wrong"); c != nil || code != 401 {
		t.Fatalf("wrong key: %v %d", c, code)
	}
	c, code := login(t, srv, token)
	if code != 200 || c == nil || !c.HttpOnly || c.SameSite != http.SameSiteStrictMode {
		t.Fatalf("login: %+v %d", c, code)
	}
	cookie := map[string]string{"Cookie": c.Name + "=" + c.Value}
	if code := callH(t, srv, "GET", "/v1/report", false, cookie, nil, nil); code != 200 {
		t.Fatalf("report with cookie: %d", code)
	}
	todo := map[string]string{"title": "x"}
	if code := callH(t, srv, "POST", "/v1/todos", false, cookie, todo, nil); code != 403 {
		t.Fatalf("cookie write without the header: %d, want 403", code)
	}
	cookie["X-Ampli-Web"] = "1"
	if code := callH(t, srv, "POST", "/v1/todos", false, cookie, todo, nil); code/100 != 2 {
		t.Fatalf("cookie write: %d", code)
	}
	for _, bad := range []string{"9999999999.AAAA", c.Value + "x", "junk"} {
		if code := callH(t, srv, "GET", "/v1/report", false, map[string]string{"Cookie": c.Name + "=" + bad}, nil, nil); code != 401 {
			t.Fatalf("forged cookie %q: %d", bad, code)
		}
	}
	// Signed-out page loads are not token guesses and must never lock the network out.
	for range api.AuthFailuresPerDay + 5 {
		if code := call(t, srv, "GET", "/v1/report", false, nil, nil); code != 401 {
			t.Fatalf("signed out: %d", code)
		}
	}
	as.Now = func() time.Time { return time.Now().AddDate(0, 0, 31) }
	if code := callH(t, srv, "GET", "/v1/report", false, cookie, nil, nil); code != 401 {
		t.Fatalf("expired cookie: %d", code)
	}
}

func TestWebsiteBesideAPI(t *testing.T) {
	srv, _ := newServerWith(t, func(s *api.Server) {
		s.Web = http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { w.WriteHeader(http.StatusTeapot) })
	})
	for path, want := range map[string]int{"/": 418, "/growth/": 418, "/healthz": 200, "/v1/report": 401, "/v1/nope": 401} {
		if code := call(t, srv, "GET", path, false, nil, nil); code != want {
			t.Errorf("%s: %d, want %d", path, code, want)
		}
	}
}

func TestLoginThrottle(t *testing.T) {
	srv, _ := newServerWith(t, nil)
	for range api.AuthFailuresPerDay {
		if _, code := login(t, srv, "wrong"); code != 401 {
			t.Fatalf("guess: %d", code)
		}
	}
	if _, code := login(t, srv, "wrong"); code != 429 {
		t.Fatalf("over the limit: %d", code)
	}
	if _, code := login(t, srv, token); code != 200 {
		t.Fatalf("the right key must still work: %d", code)
	}
}

func TestReport(t *testing.T) {
	ctx := context.Background()
	srv, st := newServerWith(t, at("2026-12-23"))
	var empty api.WebReport
	if code := call(t, srv, "GET", "/v1/report?days=7", true, nil, &empty); code != 200 {
		t.Fatalf("empty: %d", code)
	}
	if empty.Current.Downloads != nil || empty.Current.Views != nil || len(empty.Series) != 7 {
		t.Fatalf("no data must read as unknown, got %+v", empty.Current)
	}

	day := func(s string) time.Time { d, _ := time.Parse(time.DateOnly, s); return d }
	one, three := int64(1), int64(3)
	a := store.YTVideo{ID: "a", Title: "Do Not Die", Product: "dnd", Published: day("2026-12-10")}
	b := store.YTVideo{ID: "b", Title: "Ampli", Product: "mp3", Published: day("2026-12-22")}
	for _, x := range []struct {
		day  string
		subs *int64
		vs   []store.YTVideo
		ds   []store.YTVideoDay
	}{
		{"2026-12-14", &one, []store.YTVideo{a}, []store.YTVideoDay{{VideoID: "a", Views: 100}}},
		{"2026-12-16", &one, []store.YTVideo{a}, []store.YTVideoDay{{VideoID: "a", Views: 150}}},
		{"2026-12-22", nil, []store.YTVideo{a, b}, []store.YTVideoDay{{VideoID: "a", Views: 200}, {VideoID: "b", Views: 10}}},
		{"2026-12-23", &three, []store.YTVideo{b}, []store.YTVideoDay{{VideoID: "b", Views: 30}}}, // a fell out of the feed
	} {
		if err := st.SaveYouTube(ctx, day(x.day), x.subs, x.vs, x.ds); err != nil {
			t.Fatal(err)
		}
	}
	for _, d := range []store.DayStat{{ProductID: "mp3", Day: "2026-12-23", Installs: 5, ProSales: 1, ProRevenuePaise: 14000},
		{ProductID: "carhub", Day: "2026-12-12", Installs: 2}} {
		if err := st.UpsertStat(ctx, d); err != nil {
			t.Fatal(err)
		}
	}
	var r api.WebReport
	if code := call(t, srv, "GET", "/v1/report?days=7", true, nil, &r); code != 200 {
		t.Fatalf("report: %d", code)
	}
	if r.From != "2026-12-17" || r.PrevFrom != "2026-12-10" || r.PrevTo != "2026-12-16" {
		t.Fatalf("periods: %s %s %s", r.From, r.PrevFrom, r.PrevTo)
	}
	if *r.Current.Views != 80 || *r.Previous.Views != 50 || *r.AllTime.Views != 230 {
		t.Fatalf("views: %d now, %d before, %d in all; want 80, 50, 230", *r.Current.Views, *r.Previous.Views, *r.AllTime.Views)
	}
	if *r.AllTime.Subscribers != 3 {
		t.Fatalf("subscribers = %d", *r.AllTime.Subscribers)
	}
	if *r.Current.Downloads != 5 || *r.Previous.Downloads != 2 || *r.Current.RevenuePaise != 14000 || *r.Current.ProSales != 1 {
		t.Fatalf("apps: %+v", r.Current)
	}
	got := map[string]int64{}
	for _, v := range r.Videos {
		got[v.ID] = v.Gained
	}
	if got["a"] != 50 || got["b"] != 30 {
		t.Fatalf("gained = %v, want a 50 and b 30", got)
	}
	// Over the whole history the days, the total and the videos agree; views from before tracking (100) are left out.
	var long api.WebReport
	call(t, srv, "GET", "/v1/report?days=30", true, nil, &long)
	var days, videos int64
	for _, d := range long.Series {
		if d.Views != nil {
			days += *d.Views
		}
	}
	for _, v := range long.Videos {
		videos += v.Gained
	}
	if days != 130 || videos != 130 || *long.Current.Views != 130 {
		t.Fatalf("30 days: days %d, videos %d, total %d; want 130 each", days, videos, *long.Current.Views)
	}
	if code := call(t, srv, "GET", "/v1/report?days=999", true, nil, nil); code != 400 {
		t.Fatalf("days=999: %d", code)
	}
}

func jsonBody(t *testing.T, v any) *bytes.Buffer {
	t.Helper()
	var b bytes.Buffer
	if err := json.NewEncoder(&b).Encode(v); err != nil {
		t.Fatal(err)
	}
	return &b
}
