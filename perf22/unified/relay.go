package main

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"net"
	"net/http"
	"os"
	"os/exec"
	"syscall"
	"time"
)

var keys = map[int]string{1: "up", 2: "down", 3: "left", 4: "right", 5: "back", 6: "ok", 7: "home", 8: "plus", 9: "minus", 12: "off", 14: "play"}

func command(k string) []byte {
	a := "rcu"
	var v any = k
	switch k {
	case "up", "down", "left", "right", "back", "ok", "home":
	case "plus":
		a = "volumeStep"
		v = 1
	case "minus":
		a = "volumeStep"
		v = -1
	case "play":
		a = "media"
		v = "playPause"
	case "off":
		a = "standby"
		v = true
	default:
		return nil
	}
	b, _ := json.Marshal(item{"action": a, "value": v})
	return b
}
func relay() {
	p := exec.Command("./receiver", "--serve")
	p.SysProcAttr = &syscall.SysProcAttr{Credential: &syscall.Credential{Uid: 99, Gid: 99}, Pdeathsig: syscall.SIGTERM}
	out, e := p.StdoutPipe()
	if e != nil || p.Start() != nil {
		return
	}
	defer p.Wait()
	defer p.Process.Kill()
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	go monitor(ctx, p.Process.Kill)
	cl := http.Client{Timeout: 1200 * time.Millisecond, Transport: &http.Transport{MaxIdleConnsPerHost: 1, IdleConnTimeout: 2500 * time.Millisecond, DialContext: func(ctx context.Context, _, _ string) (net.Conn, error) {
		return (&net.Dialer{}).DialContext(ctx, "unix", "/var/lib/roomremote/remote.sock")
	}}}
	q := bufio.NewScanner(out)
	for q.Scan() {
		b := command(q.Text())
		if b == nil {
			continue
		}
		// Only retry a failed socket dial during boot. Never repeat a delivered action.
		r, e := post(cl.Post, b, q.Text())
		if e == nil {
			io.Copy(io.Discard, r.Body)
			r.Body.Close()
		}
	}
}

type identity struct {
	ID, Mac, HN, AD, HI string
	Key                 []byte
	Peer, Pub           []byte
}

var saved identity
var persistent bool

func persist(v identity) error {
	f, e := os.CreateTemp("state", "new")
	if e != nil {
		return e
	}
	defer os.Remove(f.Name())
	e = json.NewEncoder(f).Encode(v)
	if e == nil {
		e = f.Sync()
	}
	err := f.Close()
	if e != nil {
		return e
	}
	if err != nil {
		return err
	}
	return os.Rename(f.Name(), "state/identity")
}
func number(x any) float64 {
	switch n := x.(type) {
	case int64:
		return float64(n)
	case float64:
		return n
	}
	return 0
}

type pad struct {
	x, y, w, h float64
	active     bool
}

func (p *pad) move(m item) string {
	x, y := number(m["_cx"]), number(m["_cy"])
	phase := int(number(m["_tPh"]))
	if phase == 1 {
		p.active = true
		p.x = x
		p.y = y
		return ""
	}
	if !p.active {
		return ""
	}
	if phase != 3 {
		p.active = false
		if phase != 4 {
			return ""
		}
	}
	if m["_cx"] == nil || m["_cy"] == nil {
		return ""
	}
	dx, dy := (x-p.x)/p.w, (y-p.y)/p.h
	if math.Max(math.Abs(dx), math.Abs(dy)) < 0.09 {
		return ""
	}
	p.x = x
	p.y = y
	if math.Abs(dx) > math.Abs(dy) {
		if dx > 0 {
			return "right"
		}
		return "left"
	}
	if dy > 0 {
		return "down"
	}
	return "up"
}
func emit(k string) {
	if persistent && k != "" {
		fmt.Println(k)
	}
}

func post(send func(string, string, io.Reader) (*http.Response, error), b []byte, k string) (*http.Response, error) {
	for n := 0; ; n++ {
		r, e := send("http://localhost/api/control", "application/json", bytes.NewReader(b))
		var op *net.OpError
		if n >= 3 || (k != "up" && k != "down" && k != "left" && k != "right") || !errors.As(e, &op) || op.Op != "dial" {
			return r, e
		}
		time.Sleep(65 * time.Millisecond)
	}
}

// A stalled listener can keep the process alive. The probe sends no pairing
// secrets or commands. Three consecutive failures allow the watcher to restart it.
func monitor(ctx context.Context, stop func() error) {
	t := time.NewTicker(15 * time.Second)
	defer t.Stop()
	misses := 0
	client := http.Client{Timeout: 1500 * time.Millisecond, Transport: &http.Transport{DisableKeepAlives: true}, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	for {
		select {
		case <-ctx.Done():
			return
		case <-t.C:
			req, _ := http.NewRequestWithContext(ctx, "GET", "http://127.0.0.1:51931/health", nil)
			r, e := client.Do(req)
			if r != nil {
				r.Body.Close()
			}
			if e == nil && r.StatusCode == 204 {
				misses = 0
				continue
			}
			misses++
			if misses >= 3 && ctx.Err() == nil {
				stop()
				return
			}
		}
	}
}
