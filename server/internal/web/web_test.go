package web

import (
	"net/http/httptest"
	"testing"
	"testing/fstest"
)

func TestHandler(t *testing.T) {
	h := handler(fstest.MapFS{"index.html": {Data: []byte("home")}, "growth/index.html": {Data: []byte("growth")},
		"404.html": {Data: []byte("missing")}, "_next/static/a.js": {Data: []byte("js")}})
	for path, want := range map[string]struct {
		code int
		body string
	}{"/": {200, "home"}, "/growth/": {200, "growth"}, "/growth": {200, "growth"}, "/nope": {404, "missing"},
		"/../../etc/passwd": {404, "missing"}, "/_next/static/a.js": {200, "js"}} {
		w := httptest.NewRecorder()
		h.ServeHTTP(w, httptest.NewRequest("GET", path, nil))
		if w.Code != want.code || w.Body.String() != want.body {
			t.Errorf("%s: %d %q, want %d %q", path, w.Code, w.Body.String(), want.code, want.body)
		}
		if w.Header().Get("X-Frame-Options") != "DENY" {
			t.Errorf("%s: security headers missing", path)
		}
	}
	r := httptest.NewRequest("GET", "/", nil)
	r.Header.Set("Accept-Encoding", "gzip")
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	if w.Header().Get("Content-Encoding") != "gzip" || w.Body.String() == "home" {
		t.Error("not compressed")
	}
}
