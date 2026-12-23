package api

import (
	"context"
	"net/http"
	"strconv"
	"time"

	"github.com/vikash-parashar/ampli_owner/server/internal/store"
	"github.com/vikash-parashar/ampli_owner/server/internal/youtube"
)

// Totals are one period's numbers. A nil number means no source has reported it, which is not the same as zero.
type Totals struct {
	RevenuePaise *int64 `json:"revenue_paise"`
	Downloads    *int64 `json:"downloads"`
	ProSales     *int64 `json:"pro_sales"`
	Views        *int64 `json:"views"`       // YouTube views gained
	Subscribers  *int64 `json:"subscribers"` // subscribers gained
}

type ReportDay struct {
	Day string `json:"day"`
	Totals
	SubscribersTotal *int64 `json:"subscribers_total"`
	ViewsTotal       *int64 `json:"views_total"`
}

type ReportProduct struct {
	ID       string      `json:"id"`
	Name     string      `json:"name"`
	Current  Totals      `json:"current"`
	Previous Totals      `json:"previous"`
	AllTime  Totals      `json:"all_time"`
	Rating   *float64    `json:"rating"`
	Days     []ReportDay `json:"days"`
}

type ReportVideo struct {
	ID        string       `json:"id"`
	Title     string       `json:"title"`
	Product   string       `json:"product"`
	Published string       `json:"published"`
	Views     int64        `json:"views"`
	Likes     int64        `json:"likes"`
	Gained    int64        `json:"gained"` // views gained in the period
	History   []VideoPoint `json:"history"`
}

type VideoPoint struct {
	Day   string `json:"day"`
	Views int64  `json:"views"`
}

type Source struct {
	Connected  bool       `json:"connected"`
	LastSyncAt *time.Time `json:"last_sync_at"`
	LastError  string     `json:"last_error"`
}

type WebReport struct {
	Days     int               `json:"days"`
	From     string            `json:"from"`
	To       string            `json:"to"`
	PrevFrom string            `json:"prev_from"`
	PrevTo   string            `json:"prev_to"`
	Current  Totals            `json:"current"`
	Previous Totals            `json:"previous"`
	AllTime  Totals            `json:"all_time"`
	Series   []ReportDay       `json:"series"`
	Products []ReportProduct   `json:"products"`
	Videos   []ReportVideo     `json:"videos"`
	Channels []WidgetRow       `json:"channels"`
	Ads      AdsSummary        `json:"ads"`
	Sources  map[string]Source `json:"sources"`
}

func add(p **int64, v int64) {
	if *p == nil {
		*p = new(int64)
	}
	**p += v
}

func merge(dst *Totals, src Totals) {
	for _, x := range []struct {
		d **int64
		s *int64
	}{{&dst.RevenuePaise, src.RevenuePaise}, {&dst.Downloads, src.Downloads},
		{&dst.ProSales, src.ProSales}, {&dst.Views, src.Views}, {&dst.Subscribers, src.Subscribers}} {
		if x.s != nil {
			add(x.d, *x.s)
		}
	}
}

// report is the web dashboard's one read: the last N days against the N before, per day, app and video.
func (s *Server) report(w http.ResponseWriter, r *http.Request) {
	days := 30
	if q := r.URL.Query().Get("days"); q != "" {
		n, err := strconv.Atoi(q)
		if err != nil || n < 1 || n > 365 {
			writeErr(w, http.StatusBadRequest, "days must be 1 to 365")
			return
		}
		days = n
	}
	rep, err := s.buildReport(r.Context(), days)
	if err != nil {
		fail(w, r, err)
		return
	}
	writeJSON(w, http.StatusOK, rep)
}

func (s *Server) buildReport(ctx context.Context, days int) (WebReport, error) {
	today := s.today()
	from := today.AddDate(0, 0, 1-days)
	prevFrom := from.AddDate(0, 0, -days)
	iso := func(t time.Time) string { return t.Format(time.DateOnly) }
	rep := WebReport{Days: days, From: iso(from), To: iso(today), PrevFrom: iso(prevFrom), PrevTo: iso(from.AddDate(0, 0, -1)),
		Products: []ReportProduct{}, Videos: []ReportVideo{}, Channels: []WidgetRow{}}

	blank := func() []ReportDay {
		out := make([]ReportDay, days)
		for i := range out {
			out[i].Day = iso(from.AddDate(0, 0, i))
		}
		return out
	}
	// put files one day's totals under the period it belongs to.
	put := func(day time.Time, t Totals, cur, prev, all *Totals, series []ReportDay) {
		if day.After(today) {
			return
		}
		merge(all, t)
		switch {
		case !day.Before(from):
			merge(cur, t)
			merge(&series[int(day.Sub(from).Hours()/24)].Totals, t)
		case !day.Before(prevFrom):
			merge(prev, t)
		}
	}

	rep.Series = blank()
	prods, err := s.Store.Products(ctx)
	if err != nil {
		return rep, err
	}
	channels := map[string]int64{}
	for _, p := range prods {
		rp := ReportProduct{ID: p.ID, Name: p.Name, Days: blank()}
		rows, err := s.Store.DayRows(ctx, p.ID)
		if err != nil {
			return rep, err
		}
		for _, d := range rows {
			rev, inst, pro := d.Revenue(), d.Installs, d.ProSales
			t := Totals{RevenuePaise: &rev}
			if inst > 0 || s.PlayBucket != "" { // an AdMob-only row says nothing about downloads
				t.Downloads = &inst
			}
			if pro > 0 || s.Play != nil {
				t.ProSales = &pro
			}
			put(d.Day, t, &rp.Current, &rp.Previous, &rp.AllTime, rp.Days)
			put(d.Day, t, &rep.Current, &rep.Previous, &rep.AllTime, rep.Series)
		}
		if rp.Rating, _, err = s.Store.Rating(ctx, p.ID); err != nil {
			return rep, err
		}
		ch, err := s.Store.ChannelInstalls(ctx, p.ID, from)
		if err != nil {
			return rep, err
		}
		for k, n := range ch {
			channels[k] += n
		}
		rep.Products = append(rep.Products, rp)
	}
	if len(channels) > 0 {
		rep.Channels = channelWidget(channels).Rows
	}

	// YouTube: a day's gain is its snapshot minus the snapshot before it. Views from before the first snapshot are not
	// a gain of any day we saw, except those of a video published that very day.
	cds, err := s.Store.YTChannelDays(ctx)
	if err != nil {
		return rep, err
	}
	var first time.Time
	if len(cds) > 0 {
		first = cds[0].Day
	}
	var firstGain int64
	if rep.Videos, firstGain, err = s.reportVideos(ctx, from, first); err != nil {
		return rep, err
	}
	for i, d := range cds {
		var t Totals
		if i == 0 && firstGain > 0 {
			t.Views = &firstGain
		}
		if i > 0 {
			v := d.VideoViews - cds[i-1].VideoViews
			t.Views = &v
			if d.Subscribers != nil && cds[i-1].Subscribers != nil {
				n := *d.Subscribers - *cds[i-1].Subscribers
				t.Subscribers = &n
			}
		}
		put(d.Day, t, &rep.Current, &rep.Previous, new(Totals), rep.Series)
		if !d.Day.Before(from) && !d.Day.After(today) {
			day := &rep.Series[int(d.Day.Sub(from).Hours()/24)]
			day.SubscribersTotal, day.ViewsTotal = d.Subscribers, &cds[i].VideoViews
		}
		if d.Subscribers != nil {
			rep.AllTime.Subscribers = d.Subscribers
		}
		rep.AllTime.Views = &cds[i].VideoViews
	}

	cs, err := s.Store.Campaigns(ctx, "")
	if err != nil {
		return rep, err
	}
	rep.Ads = summarize(cs)
	in, err := s.Store.Integrations(ctx)
	if err != nil {
		return rep, err
	}
	src := func(kind string, connected bool) Source {
		return Source{connected, in[kind].LastSyncAt, in[kind].LastError}
	}
	accounts, err := s.Store.AdAccounts(ctx)
	if err != nil {
		return rep, err
	}
	rep.Sources = map[string]Source{"youtube": src("youtube", s.YouTube.Configured()),
		"play": src("play", s.Play != nil), "admob": src("admob", in["admob"].Connected), "ads": {Connected: len(accounts) > 0}}
	return rep, nil
}

// reportVideos returns every video with the views it gained since from, and the views that videos published on the first
// snapshot's day had in that snapshot.
func (s *Server) reportVideos(ctx context.Context, from, first time.Time) ([]ReportVideo, int64, error) {
	vs, err := s.Store.YTVideos(ctx)
	if err != nil {
		return nil, 0, err
	}
	stats, err := s.Store.YTVideoDays(ctx)
	if err != nil {
		return nil, 0, err
	}
	byID := map[string][]store.YTVideoDay{}
	for _, d := range stats {
		byID[d.VideoID] = append(byID[d.VideoID], d)
	}
	var firstGain int64
	out := make([]ReportVideo, 0, len(vs))
	for _, v := range vs {
		rv := ReportVideo{ID: v.ID, Title: v.Title, Product: v.Product, Published: v.Published.In(ist).Format(time.DateOnly), History: []VideoPoint{}}
		var base int64 // views it already had when the period, or tracking, began
		for i, d := range byID[v.ID] {
			atStart := i == 0 && d.Day.Equal(first)
			fresh := atStart && rv.Published >= first.Format(time.DateOnly)
			if fresh {
				firstGain += d.Views
			}
			if d.Day.Before(from) || (atStart && !fresh) {
				base = d.Views
			}
			rv.Views, rv.Likes = d.Views, d.Likes
			rv.History = append(rv.History, VideoPoint{d.Day.Format(time.DateOnly), d.Views})
		}
		rv.Gained = rv.Views - base
		out = append(out, rv)
	}
	return out, firstGain, nil
}

// SyncYouTube stores today's channel snapshot and returns how many videos it covered.
func (s *Server) SyncYouTube(ctx context.Context) (int, error) {
	if !s.YouTube.Configured() {
		return 0, nil
	}
	snap, err := s.YouTube.Fetch(ctx)
	if err == nil {
		vs, ds := make([]store.YTVideo, 0, len(snap.Videos)), make([]store.YTVideoDay, 0, len(snap.Videos))
		for _, v := range snap.Videos {
			vs = append(vs, store.YTVideo{ID: v.ID, Title: v.Title, Product: youtube.Product(v.Title), Published: v.Published})
			ds = append(ds, store.YTVideoDay{VideoID: v.ID, Views: v.Views, Likes: v.Likes})
		}
		err = s.Store.SaveYouTube(ctx, s.today(), snap.Subscribers, vs, ds)
	}
	_ = s.Store.MarkIntegration(ctx, "youtube", errText(err), err == nil)
	return len(snap.Videos), err
}
