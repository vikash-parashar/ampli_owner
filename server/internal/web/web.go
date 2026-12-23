// Package web serves the dashboard website, built from /web into dist and embedded in the binary.
package web

import (
	"bytes"
	"compress/gzip"
	"embed"
	"io/fs"
	"mime"
	"net/http"
	"path"
	"strings"
	"sync"
)

//go:embed all:dist
var embedded embed.FS

// Handler serves the embedded site, or a short note when the binary was built without it.
func Handler() http.Handler {
	sub, err := fs.Sub(embedded, "dist")
	if err != nil {
		panic(err) // dist is embedded at compile time
	}
	return handler(sub)
}

func handler(files fs.FS) http.Handler {
	var zipped sync.Map // name -> gzip bytes; the site is small and never changes while running
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("X-Frame-Options", "DENY")
		h.Set("Referrer-Policy", "strict-origin-when-cross-origin")
		h.Set("X-Robots-Tag", "noindex, nofollow")
		h.Set("Strict-Transport-Security", "max-age=31536000")
		// Next's static export boots from inline scripts, so 'unsafe-inline' stays; everything else is same-origin.
		h.Set("Content-Security-Policy", "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; "+
			"img-src 'self' data: https://i.ytimg.com; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")

		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			h.Set("Allow", "GET, HEAD")
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}
		name := strings.TrimPrefix(path.Clean("/"+r.URL.Path), "/")
		status := http.StatusOK
		b, name, ok := read(files, name)
		if !ok {
			if b, name, ok = read(files, "404.html"); !ok {
				http.Error(w, "The website is not in this build. Run `make web` first.", http.StatusNotFound)
				return
			}
			status = http.StatusNotFound
		}
		if strings.HasPrefix(name, "_next/static/") {
			h.Set("Cache-Control", "public, max-age=31536000, immutable")
		} else {
			h.Set("Cache-Control", "no-cache")
		}
		ct := mime.TypeByExtension(path.Ext(name))
		if ct == "" {
			ct = "application/octet-stream"
		}
		h.Set("Content-Type", ct)
		if compressible(name) {
			h.Set("Vary", "Accept-Encoding")
			if strings.Contains(r.Header.Get("Accept-Encoding"), "gzip") {
				z, hit := zipped.Load(name)
				if !hit {
					var buf bytes.Buffer
					gz := gzip.NewWriter(&buf)
					_, _ = gz.Write(b)
					_ = gz.Close()
					z, _ = zipped.LoadOrStore(name, buf.Bytes())
				}
				b = z.([]byte)
				h.Set("Content-Encoding", "gzip")
			}
		}
		w.WriteHeader(status)
		if r.Method != http.MethodHead {
			_, _ = w.Write(b)
		}
	})
}

// read finds a file, or the index.html of a folder.
func read(files fs.FS, name string) ([]byte, string, bool) {
	for _, n := range []string{name, path.Join(name, "index.html")} {
		if n == "" {
			continue
		}
		if b, err := fs.ReadFile(files, n); err == nil {
			return b, n, true
		}
	}
	return nil, "", false
}

func compressible(name string) bool {
	switch path.Ext(name) {
	case ".html", ".js", ".css", ".svg", ".json", ".txt":
		return true
	}
	return false
}
