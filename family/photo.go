package main

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/subtle"
	_ "embed"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"image/jpeg"
	"io"
	"log"
	"net"
	"net/http"
	"os"
	"strings"
	"time"
	"unicode/utf8"

	qr "github.com/skip2/go-qrcode"
)

//go:embed photo.html
var photoPage []byte

//go:embed search.html
var searchPage []byte

const (
	photoPath  = "family/wallpaper.jpg"
	photoLimit = 1 << 20
	photoLife  = 2 * time.Minute
)

// No upload token, client address, original image or pending preview is logged
// or written to disk. Only the foreground launcher can approve a replacement.
type photoWindow struct {
	search              bool
	ip, host, secret    string
	subnet              *net.IPNet
	server              *http.Server
	timer               *time.Timer
	deadline, heartbeat time.Time
	uploading           bool
	pending             []byte
}

type photoReply struct {
	Query    string `json:",omitempty"`
	Photo    []byte `json:",omitempty"`
	QR       string `json:",omitempty"`
	Message  string `json:",omitempty"`
	Seconds  int
	HasPhoto bool
}

func (p *photoWindow) valid() bool {
	now := time.Now()
	return now.Before(p.deadline) && (p.pending != nil || now.Before(p.heartbeat))
}

// Called with the existing family manager lock. Recheck the deadline under
// the lock even if an earlier heartbeat timer is already in flight.
func (m *manager) schedulePhoto(p *photoWindow) {
	if p.timer != nil {
		p.timer.Stop()
	}
	end := p.deadline
	if p.pending == nil && p.heartbeat.Before(end) {
		end = p.heartbeat
	}
	p.timer = time.AfterFunc(time.Until(end), func() {
		m.Lock()
		defer m.Unlock()
		if m.photo == p && !p.valid() {
			m.closePhoto()
		}
	})
}

func (m *manager) closePhoto() {
	p := m.photo
	if p == nil {
		return
	}
	m.photo = nil
	if p.timer != nil {
		p.timer.Stop()
	}
	p.pending = nil
	if p.server != nil {
		p.server.Close()
	}
}

func photoSubnet(ip, device string) *net.IPNet {
	current := net.ParseIP(ip)
	if current.To4() == nil || !current.IsPrivate() {
		return nil
	}
	iface, err := net.InterfaceByName(device)
	if err != nil {
		return nil
	}
	addrs, err := iface.Addrs()
	if err != nil {
		return nil
	}
	for _, addr := range addrs {
		if block, ok := addr.(*net.IPNet); ok && block.IP.Equal(current) {
			return block
		}
	}
	return nil
}

func (m *manager) beginPhoto(search bool) photoReply {
	m.closePhoto()
	fail := photoReply{Message: "Connect the TV and phone to the same trusted Wi-Fi and try again."}
	ip, iface, err := m.addr()
	if err != nil {
		return fail
	}
	subnet := photoSubnet(ip, iface)
	if subnet == nil {
		return fail
	}
	var nonce [24]byte
	if _, err = rand.Read(nonce[:]); err != nil {
		return fail
	}
	ln, err := net.Listen("tcp4", net.JoinHostPort(ip, "0"))
	if err != nil {
		return fail
	}
	p := &photoWindow{search: search, ip: ip, subnet: subnet, host: ln.Addr().String(), secret: hex.EncodeToString(nonce[:])}
	image, err := qr.Encode("http://"+p.host+"/#"+p.secret, qr.Medium, 460)
	if err != nil {
		ln.Close()
		return fail
	}
	s := &http.Server{
		Handler:           http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { m.uploadPhoto(p, w, r) }),
		ReadHeaderTimeout: 4 * time.Second, ReadTimeout: 12 * time.Second, WriteTimeout: 20 * time.Second,
		MaxHeaderBytes: 4096, ErrorLog: log.New(io.Discard, "", 0),
	}
	s.SetKeepAlivesEnabled(false)
	p.server = s
	p.deadline = time.Now().Add(photoLife)
	p.heartbeat = time.Now().Add(15 * time.Second)
	m.photo = p
	m.schedulePhoto(p)
	go s.Serve(ln)
	return photoReply{QR: base64.StdEncoding.EncodeToString(image), Seconds: int(photoLife / time.Second)}
}

func (m *manager) photoAction(w http.ResponseWriter, action string) {
	// This entry point is reachable only after /family's local, authenticated
	// POST checks. A disappearing launcher may still cancel its upload.
	if action != "photoCancel" && !m.front() {
		w.WriteHeader(http.StatusForbidden)
		return
	}
	m.Lock()
	if m.photo != nil && !m.photo.valid() {
		m.closePhoto()
	}
	p := m.photo
	var out photoReply
	switch action {
	case "photoBegin", "photoSearch":
		out = m.beginPhoto(action == "photoSearch")
	case "photoPoll":
		if p == nil {
			out.Message = "Upload expired. Open a new code to try again."
		} else {
			if p.pending == nil {
				p.heartbeat = time.Now().Add(15 * time.Second)
				m.schedulePhoto(p)
			}
			out.Seconds = int(time.Until(p.deadline).Seconds()) + 1
			if p.search {
				out.Query = string(p.pending)
			} else {
				out.Photo = p.pending
			}
		}
	case "photoApply":
		if p == nil || p.search || p.pending == nil {
			out.Message = "No photo is waiting for approval."
		} else if durable(photoPath, p.pending) != nil {
			out.Message = "Could not save this photo. Check the free space on the TV."
		} else {
			m.closePhoto()
		}
	case "photoCancel":
		m.closePhoto()
	case "photoCurrent":
		if info, err := os.Lstat(photoPath); err == nil {
			if !info.Mode().IsRegular() || info.Mode().Perm()&0077 != 0 || info.Size() > photoLimit || info.Size() < 1 {
				out.Message = "The saved wallpaper is unavailable."
			} else if out.Photo, err = os.ReadFile(photoPath); err != nil {
				out.Message = "Could not read the saved wallpaper."
			}
		}
	case "photoDelete":
		m.closePhoto()
		if err := os.Remove(photoPath); err != nil && !os.IsNotExist(err) {
			out.Message = "Could not remove the saved wallpaper."
		}
	default:
		m.Unlock()
		w.WriteHeader(http.StatusBadRequest)
		return
	}
	out.HasPhoto = present(photoPath)
	m.Unlock()
	json.NewEncoder(w).Encode(out)
}

func cleanPhoto(data []byte) ([]byte, int) {
	cfg, err := jpeg.DecodeConfig(bytes.NewReader(data))
	if err != nil || cfg.Width < 1 || cfg.Height < 1 {
		return nil, 400
	}
	if cfg.Width > 1920 || cfg.Height > 1080 || len(data) > photoLimit {
		return nil, 413
	}
	img, err := jpeg.Decode(bytes.NewReader(data))
	if err != nil {
		return nil, 400
	}
	// Re-encoding discards comments, camera metadata, EXIF and trailing data.
	var clean bytes.Buffer
	for _, q := range []int{88, 72} {
		clean.Reset()
		if jpeg.Encode(&clean, img, &jpeg.Options{Quality: q}) != nil {
			return nil, 400
		}
		if clean.Len() <= photoLimit {
			return clean.Bytes(), 204
		}
	}
	return nil, 413
}

func (m *manager) uploadPhoto(p *photoWindow, w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Referrer-Policy", "same-origin")
	w.Header().Set("X-Content-Type-Options", "nosniff")
	w.Header().Set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src blob: data:; connect-src 'self'; form-action 'none'")
	addr, _, _ := net.SplitHostPort(r.RemoteAddr)
	ip := net.ParseIP(addr)
	if r.Host != p.host || ip.To4() == nil || !ip.IsPrivate() || !p.subnet.Contains(ip) || r.URL.RawQuery != "" {
		w.WriteHeader(403)
		return
	}
	m.Lock()
	usable := m.photo == p && p.valid() && p.pending == nil
	m.Unlock()
	if !usable {
		w.WriteHeader(403)
		return
	}
	if r.Method == "GET" && r.URL.Path == "/" {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		if p.search {
			w.Write(searchPage)
		} else {
			w.Write(photoPage)
		}
		return
	}
	path, kind, limit := "/photo", "image/jpeg", int64(photoLimit)
	if p.search {
		path, kind, limit = "/search", "text/plain", 256
	}
	if r.Method != "POST" || r.URL.Path != path || r.Header.Get("Origin") != "http://"+p.host ||
		subtle.ConstantTimeCompare([]byte(r.Header.Get("X-Upload")), []byte(p.secret)) != 1 {
		w.WriteHeader(403)
		return
	}
	if strings.TrimSpace(strings.Split(r.Header.Get("Content-Type"), ";")[0]) != kind {
		w.WriteHeader(415)
		return
	}
	if r.ContentLength > limit {
		w.WriteHeader(413)
		return
	}
	m.Lock()
	if m.photo != p || !p.valid() || p.pending != nil || p.uploading {
		m.Unlock()
		w.WriteHeader(409)
		return
	}
	p.uploading = true
	m.Unlock()
	// Decode only one bounded image at a time. Keep the TV controls usable
	// while the phone sends data or the image is being re-encoded.
	buf, err := io.ReadAll(http.MaxBytesReader(w, r.Body, limit))
	var clean []byte
	code := 400
	var large *http.MaxBytesError
	if errors.As(err, &large) {
		code = 413
	} else if err == nil && m.front() {
		if p.search {
			text := strings.TrimSpace(string(buf))
			if len(text) > 0 && utf8.ValidString(text) && utf8.RuneCountInString(text) <= 64 && !strings.ContainsAny(text, "\x00\r\n") {
				clean, code = []byte(text), 204
			}
		} else {
			clean, code = cleanPhoto(buf)
		}
	} else if err == nil {
		code = 403
	}
	m.Lock()
	p.uploading = false
	if m.photo != p || !p.valid() {
		code = 403
	}
	var stop *http.Server
	if code == 204 {
		p.pending = clean
		p.deadline = time.Now().Add(photoLife)
		stop, p.server = p.server, nil
		m.schedulePhoto(p)
	}
	m.Unlock()
	w.WriteHeader(code)
	if stop != nil {
		// Stop accepting new clients while allowing this response to finish.
		go func() {
			ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
			defer cancel()
			if stop.Shutdown(ctx) != nil {
				stop.Close()
			}
		}()
	}
}
