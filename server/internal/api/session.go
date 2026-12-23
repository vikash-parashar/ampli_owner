package api

import (
	"crypto/hmac"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"net"
	"net/http"
	"strconv"
	"strings"
	"time"
)

// The web dashboard signs in once with the owner token and then carries an HttpOnly cookie, so page scripts never
// hold the token. The cookie is an expiry signed with the owner token: rotating the token signs every browser out.
const (
	sessionCookie = "ampli_session"
	sessionTTL    = 30 * 24 * time.Hour
	webHeader     = "X-Ampli-Web" // cookie writes must carry it; another site can't send it without CORS, which we never allow
)

func (s *Server) ownerMatch(got string) bool {
	match := func(want string) bool {
		return want != "" && subtle.ConstantTimeCompare([]byte(got), []byte(want)) == 1
	}
	return match(s.OwnerToken) || match(s.OwnerTokenNext)
}

func signSession(token, exp string) string {
	m := hmac.New(sha256.New, []byte(token))
	m.Write([]byte("ampli-owner web session|" + exp))
	return base64.RawURLEncoding.EncodeToString(m.Sum(nil))
}

func (s *Server) sessionOK(r *http.Request) bool {
	c, err := r.Cookie(sessionCookie)
	if err != nil {
		return false
	}
	exp, sig, ok := strings.Cut(c.Value, ".")
	n, err := strconv.ParseInt(exp, 10, 64)
	if !ok || err != nil || s.Now().Unix() >= n {
		return false
	}
	for _, t := range []string{s.OwnerToken, s.OwnerTokenNext} {
		if t != "" && hmac.Equal([]byte(sig), []byte(signSession(t, exp))) {
			return true
		}
	}
	return false
}

func (s *Server) setSession(w http.ResponseWriter, r *http.Request, value string, maxAge int) {
	host := r.Host
	if h, _, err := net.SplitHostPort(host); err == nil {
		host = h
	}
	local := host == "localhost" || host == "127.0.0.1" // plain http is only for local runs
	http.SetCookie(w, &http.Cookie{Name: sessionCookie, Value: value, Path: "/", MaxAge: maxAge, HttpOnly: true,
		Secure: !local, SameSite: http.SameSiteStrictMode})
}

func (s *Server) webLogin(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Token string `json:"token"`
	}
	if !decode(w, r, &in) {
		return
	}
	in.Token = strings.TrimSpace(in.Token)
	if !s.ownerMatch(in.Token) {
		if s.tooManyGuesses(r) {
			writeErr(w, http.StatusTooManyRequests, "too many wrong keys today")
			return
		}
		writeErr(w, http.StatusUnauthorized, "wrong key")
		return
	}
	exp := strconv.FormatInt(s.Now().Add(sessionTTL).Unix(), 10)
	s.setSession(w, r, exp+"."+signSession(in.Token, exp), int(sessionTTL.Seconds()))
	writeJSON(w, http.StatusOK, map[string]bool{"signed_in": true})
}

func (s *Server) webLogout(w http.ResponseWriter, r *http.Request) {
	s.setSession(w, r, "", -1)
	writeJSON(w, http.StatusOK, map[string]bool{"signed_in": false})
}

func (s *Server) webSession(w http.ResponseWriter, r *http.Request) {
	writeJSON(w, http.StatusOK, map[string]bool{"signed_in": s.sessionOK(r)})
}

// tooManyGuesses counts one wrong token against the caller's network.
func (s *Server) tooManyGuesses(r *http.Request) bool {
	allowed, err := s.Store.IPHit(r.Context(), s.hashKey("auth", clientNet(r)), s.today(), AuthFailuresPerDay)
	return err == nil && !allowed
}
