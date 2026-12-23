package main

import (
	"context"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
)

func TestLoadSSM(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		b, _ := io.ReadAll(r.Body)
		if !strings.Contains(string(b), `"/p/DATABASE_URL"`) || !strings.Contains(string(b), `"WithDecryption":true`) {
			t.Errorf("request = %s", b)
		}
		w.Header().Set("Content-Type", "application/x-amz-json-1.1")
		_, _ = w.Write([]byte(`{"Parameters":[{"Name":"/p/DATABASE_URL","Value":"from-ssm"},{"Name":"/p/OWNER_TOKEN","Value":"from-ssm"}],"InvalidParameters":["/p/TOKEN_KEY"]}`))
	}))
	defer srv.Close()
	for k, v := range map[string]string{"SSM_PREFIX": "/p/", "AWS_REGION": "ap-south-1", "AWS_ACCESS_KEY_ID": "x", "AWS_SECRET_ACCESS_KEY": "x",
		"AWS_ENDPOINT_URL_SSM": srv.URL, "DATABASE_URL": "", "OWNER_TOKEN": "plain", "NO_PROXY": "127.0.0.1"} {
		t.Setenv(k, v)
	}
	if err := loadSSM(context.Background()); err != nil {
		t.Fatal(err)
	}
	if got := os.Getenv("DATABASE_URL"); got != "from-ssm" {
		t.Errorf("DATABASE_URL = %q", got)
	}
	if got := os.Getenv("OWNER_TOKEN"); got != "plain" {
		t.Errorf("OWNER_TOKEN = %q, a plain value must win", got)
	}
}
