package main

import (
	"context"
	"fmt"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"os/signal"
	"strings"
	"syscall"
	"testing"
	"time"
)

func TestFamilyHarness(t *testing.T) {
	if os.Getenv("ALPINE_SIMULATOR") != "loopback-only" {
		t.Skip()
	}
	os.Chdir(os.Getenv("TESTROOM"))
	m := &manager{token: file("family/access"), front: func() bool { return true }, addr: func() (string, string, error) { return "127.0.0.1", "lo", nil }, child: func(i int, ip, iface string) *exec.Cmd {
		c := slotCommand(i, ip, iface)
		c.Path = os.Getenv("TESTBINARY")
		return c
	}}
	os.MkdirAll(folder(0), 0700)
	m.tick()
	l, e := net.Listen("tcp4", hub)
	if e != nil {
		t.Fatal(e)
	}
	srv := http.Server{Handler: http.HandlerFunc(m.handle)}
	go srv.Serve(l)
	ctx, cancel := signal.NotifyContext(context.Background(), syscall.SIGTERM)
	defer cancel()
	fmt.Println("ready")
	for {
		select {
		case <-ctx.Done():
			srv.Close()
			m.Lock()
			for j := 1; j <= maxFamily; j++ {
				m.stop(j)
			}
			m.Unlock()
			return
		case <-time.After(500 * time.Millisecond):
			m.tick()
		}
	}
}
func TestApproval(t *testing.T) {
	m := &manager{token: strings.Repeat("A", 64), front: func() bool { return false }}
	for _, a := range []string{"", "bad", m.token} {
		r := httptest.NewRequest("POST", "http://"+hub+"/family", strings.NewReader(`{"Action":"begin"}`))
		r.RemoteAddr = "127.0.0.1:1234"
		r.Header.Set("X-Alpine", a)
		w := httptest.NewRecorder()
		m.handle(w, r)
		if w.Code != 403 || m.win != nil {
			t.Fatal("blocked request reached pairing")
		}
	}
}
func TestExpiration(t *testing.T) {
	old, _ := os.Getwd()
	defer os.Chdir(old)
	os.Chdir(t.TempDir())
	os.MkdirAll(folder(1), 0700)
	m := manager{win: &window{slot: 1, deadline: time.Now().Add(-time.Minute), seen: time.Now()}}
	m.expire()
	if m.win != nil || present(folder(1)) {
		t.Fatal("expiry")
	}
}

func TestAlpineOrigin(t *testing.T) {
	m := &manager{token: strings.Repeat("A", 64), front: func() bool { return true }, addr: func() (string, string, error) { return "", "", os.ErrNotExist }}
	for _, v := range []struct {
		origin string
		key    string
		want   int
	}{
		{"file://" + app, m.token, 200},
		{"file://" + app, "bad", 403},
		{"file://" + app + ".other", m.token, 403},
		{"https://" + app, m.token, 403},
	} {
		r := httptest.NewRequest("POST", "http://"+hub+"/family", strings.NewReader(`{"Action":"status"}`))
		r.RemoteAddr = "127.0.0.1:1234"
		r.Header.Set("Origin", v.origin)
		r.Header.Set("X-Alpine", v.key)
		w := httptest.NewRecorder()
		m.handle(w, r)
		if w.Code != v.want || (w.Code == 200 && w.Header().Get("Access-Control-Allow-Origin") != v.origin) {
			t.Fatal("origin check failed")
		}
	}
}
