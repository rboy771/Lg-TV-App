package main

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	"encoding/json"
	"fmt"
	"github.com/brutella/dnssd"
	"math/big"
	"net"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"
)

func randomPIN() string {
	n, err := rand.Int(rand.Reader, big.NewInt(9000))
	if err != nil {
		panic(err)
	}
	return fmt.Sprint(n.Int64() + 1000)
}
func randHex(n int) string { b := make([]byte, n); rand.Read(b); return fmt.Sprintf("%X", b) }
func randomID() string {
	return strings.Join([]string{randHex(4), randHex(2), randHex(2), randHex(2), randHex(6)}, "-")
}
func main() {
	if len(os.Args) == 2 && os.Args[1] == "--relay" && os.Getuid() == 0 {
		relay()
		return
	}
	if len(os.Args) != 2 || os.Args[1] != "--serve" {
		return
	}
	addr := os.Getenv("TV_ADDRESS")
	if os.Getuid() == 0 {
		return
	}
	iface := ""
	devs, _ := net.Interfaces()
	for _, dev := range devs {
		addrs, _ := dev.Addrs()
		for _, a := range addrs {
			if strings.HasPrefix(a.String(), addr+"/") {
				iface = dev.Name
			}
		}
	}
	if iface == "" {
		panic("no interface")
	}
	token, err := os.ReadFile("token")
	if err != nil || len(token) != 64 {
		panic("key missing")
	}
	persistent = true
	s, e := listen(addr + ":51932")
	if e != nil {
		panic(e)
	}
	defer s.Close()
	r, e := dnssd.NewResponder()
	if e != nil {
		panic(e)
	}
	mac := saved.Mac
	port := s.ln.Addr().(*net.TCPAddr).Port
	svc, e := dnssd.NewService(dnssd.Config{Name: "Alpine Remote", Type: "_companion-link._tcp", Host: "alpine-kb-" + saved.HI, Port: port, Ifaces: []string{iface}, Text: map[string]string{"rpMac": "1", "rpHA": strings.ReplaceAll(mac, ":", ""), "rpHN": saved.HN, "rpVr": "715.2", "rpMd": "AppleTV14,1", "rpFl": "0x36782", "rpAD": saved.AD, "rpHI": saved.HI, "rpBA": mac}})
	if e != nil {
		panic(e)
	}
	if _, e = r.Add(svc); e != nil {
		panic(e)
	}
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	ctx, stop := signal.NotifyContext(ctx, os.Interrupt, syscall.SIGTERM)
	defer stop()
	var last time.Time
	local := &http.Server{Addr: "127.0.0.1:51931", ReadTimeout: 2 * time.Second, WriteTimeout: 3 * time.Second, MaxHeaderBytes: 2048, Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		o := r.Header.Get("Origin")
		if r.Host == "127.0.0.1:51931" && r.Method == "GET" && r.URL.Path == "/health" && o == "" {
			w.WriteHeader(204)
			return
		}
		if r.Host != "127.0.0.1:51931" || (o != "file://com.roomremote.alpine" && o != "" && o != "null" && o != "file://") {
			w.WriteHeader(403)
			return
		}
		if o != "" {
			w.Header().Set("Access-Control-Allow-Origin", o)
		}
		w.Header().Set("Access-Control-Allow-Headers", "X-Input")
		w.Header().Set("Access-Control-Allow-Methods", "POST, OPTIONS")
		w.Header().Set("Access-Control-Max-Age", "120")
		w.Header().Set("Cache-Control", "no-store")
		if r.Method == "OPTIONS" {
			w.WriteHeader(204)
			return
		}
		if r.Method != "POST" || subtle.ConstantTimeCompare(token, []byte(r.Header.Get("X-Input"))) != 1 {
			w.WriteHeader(403)
			return
		}
		if r.URL.Path == "/close" {
			s.mu.Lock()
			last = time.Time{}
			s.allowed = time.Time{}
			s.mu.Unlock()
			s.Focus(false)
			w.WriteHeader(204)
			return
		}
		if r.URL.Path != "/search" {
			w.WriteHeader(404)
			return
		}
		s.mu.Lock()
		last = time.Now()
		s.allowed = last.Add(3 * time.Second)
		var sub bool
		for c := range s.conns {
			if c.keyboard {
				sub = true
			}
		}
		out := item{"rev": s.rev, "query": s.query, "sub": sub}
		if len(s.pairings) == 0 && s.attempts < 4 {
			out["pin"] = PIN
		}
		s.mu.Unlock()
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(out)
	})}
	go func() { local.ListenAndServe(); cancel() }()
	defer local.Close()
	go func() { r.Respond(ctx); cancel() }()
	tick := time.NewTicker(250 * time.Millisecond)
	defer tick.Stop()
	var since time.Time
	for {
		select {
		case <-ctx.Done():
			return
		case <-tick.C:
			s.mu.Lock()
			sub := false
			for c := range s.conns {
				if c.keyboard {
					sub = true
				}
			}
			hot := time.Since(last) < 2500*time.Millisecond
			s.mu.Unlock()
			if !sub {
				since = time.Time{}
			} else if since.IsZero() {
				since = time.Now()
			}
			s.Focus(hot && sub && time.Since(since) > 1500*time.Millisecond)
		}
	}
}
