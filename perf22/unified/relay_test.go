package main

import (
	"context"
	"github.com/traego/go-atv/companion"
	"io"
	"net"
	"net/http"
	"os"
	"testing"
	"time"
)

func TestRestart(t *testing.T) {
	t.Chdir(t.TempDir())
	if err := os.Mkdir("state", 0700); err != nil {
		t.Fatal(err)
	}
	persistent = true
	defer func() { persistent = false }()
	s, e := New()
	if e != nil {
		t.Fatal(e)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 6*time.Second)
	defer cancel()
	s.mu.Lock()
	s.allowed = time.Now().Add(time.Minute)
	s.mu.Unlock()
	creds, _, e := companion.Pair(ctx, s.Addr(), "Local", func(context.Context) (string, error) { return PIN, nil })
	if e != nil {
		t.Fatal(e)
	}
	s.Close()
	saved = identity{}
	s, e = New()
	if e != nil {
		t.Fatal(e)
	}
	defer s.Close()
	c, e := companion.Dial(ctx, s.Addr(), creds, companion.Identity{})
	if e != nil {
		t.Fatal(e)
	}
	defer c.Close()
	if _, e = c.Request(ctx, "_tiStart", item{}); e != nil {
		t.Fatal(e)
	}
}
func TestMovement(t *testing.T) {
	p := pad{w: 1000, h: 1000}
	for _, a := range []struct {
		phase, x int64
		want     string
	}{{1, 300, ""}, {3, 305, ""}, {3, 420, "right"}, {3, 300, "left"}, {4, 300, ""}} {
		if p.move(item{"_cx": a.x, "_cy": int64(50), "_tPh": a.phase}) != a.want {
			t.Fatal(a)
		}
	}
	if command("unknown") != nil || command("back") == nil {
		t.Fatal("filter")
	}
}

func TestNoDoubleInput(t *testing.T) {
	for _, tc := range []struct {
		k, op string
		n     int
	}{{"left", "dial", 4}, {"ok", "dial", 1}, {"off", "dial", 1}, {"up", "write", 1}, {"right", "read", 1}} {
		count := 0
		post(func(string, string, io.Reader) (*http.Response, error) {
			count++
			return nil, &net.OpError{Op: tc.op, Err: io.EOF}
		}, command(tc.k), tc.k)
		if count != tc.n {
			t.Fatal(tc, count)
		}
	}
}
