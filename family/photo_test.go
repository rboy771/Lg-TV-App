package main

import (
	"bytes"
	"encoding/json"
	"image"
	"image/jpeg"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"
)

func testPhoto(t *testing.T, width, height int) []byte {
	t.Helper()
	var b bytes.Buffer
	if err := jpeg.Encode(&b, image.NewGray(image.Rect(0, 0, width, height)), nil); err != nil {
		t.Fatal(err)
	}
	return b.Bytes()
}

func photoFixture(t *testing.T) (*manager, *photoWindow) {
	t.Helper()
	t.Chdir(t.TempDir())
	if err := os.Mkdir("family", 0700); err != nil {
		t.Fatal(err)
	}
	_, block, _ := net.ParseCIDR("10.55.27.0/24")
	p := &photoWindow{
		subnet: block, ip: "10.55.27.5", host: "10.55.27.5:41026", secret: strings.Repeat("f", 48),
		deadline: time.Now().Add(photoLife), heartbeat: time.Now().Add(15 * time.Second),
	}
	m := &manager{token: strings.Repeat("a", 64), photo: p, front: func() bool { return true }}
	t.Cleanup(func() { m.Lock(); defer m.Unlock(); m.closePhoto() })
	return m, p
}

func uploadReq(p *photoWindow, data []byte) *http.Request {
	r := httptest.NewRequest("POST", "http://"+p.host+"/photo", bytes.NewReader(data))
	r.Header.Set("Origin", "http://"+p.host)
	r.Header.Set("Content-Type", "image/jpeg")
	r.Header.Set("X-Upload", p.secret)
	r.RemoteAddr = "10.55.27.37:45123"
	return r
}

func managePhoto(t *testing.T, m *manager, action string) photoReply {
	t.Helper()
	r := httptest.NewRequest("POST", "http://"+hub+"/family", strings.NewReader(`{"Action":"`+action+`"}`))
	r.RemoteAddr = "127.0.0.1:42365"
	r.Header.Set("X-Alpine", m.token)
	r.Header.Set("Origin", "file://"+app)
	w := httptest.NewRecorder()
	m.handle(w, r)
	var response photoReply
	if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &response) != nil {
		t.Fatal("bad response", w.Code)
	}
	return response
}

func TestPhotoApproveAndDelete(t *testing.T) {
	m, p := photoFixture(t)
	if a := managePhoto(t, m, "photoCurrent"); len(a.Photo) != 0 || a.HasPhoto {
		t.Fatal("unexpected current photo")
	}
	if a := managePhoto(t, m, "photoPoll"); a.Seconds < 110 || len(a.Photo) != 0 {
		t.Fatal("expired early")
	}
	raw := testPhoto(t, 320, 180)
	// An EXIF segment preceding the JPEG and an unrelated payload at the end.
	data := append([]byte{0xff, 0xd8, 0xff, 0xe1, 0, 14}, []byte("Exif\x00\x00secret")...)
	data = append(data, raw[2:]...)
	data = append(data, []byte("secret")...)
	w := httptest.NewRecorder()
	m.uploadPhoto(p, w, uploadReq(p, data))
	if w.Code != 204 || w.Body.Len() != 0 || present(photoPath) {
		t.Fatal("unapproved save or bad status", w.Code)
	}
	w = httptest.NewRecorder()
	m.uploadPhoto(p, w, uploadReq(p, data))
	if w.Code != 403 {
		t.Fatal("replay accepted")
	}
	preview := managePhoto(t, m, "photoPoll")
	if preview.HasPhoto || len(preview.Photo) == 0 || bytes.Contains(preview.Photo, []byte("secret")) {
		t.Fatal("bad preview")
	}
	if _, err := jpeg.Decode(bytes.NewReader(preview.Photo)); err != nil {
		t.Fatal(err)
	}
	if a := managePhoto(t, m, "photoApply"); !a.HasPhoto || a.Message != "" || m.photo != nil {
		t.Fatal("failed applying")
	}
	if info, err := os.Lstat(photoPath); err != nil || info.Mode().Perm() != 0600 {
		t.Fatal("private file expected")
	}
	if a := managePhoto(t, m, "photoCurrent"); !bytes.Equal(a.Photo, preview.Photo) {
		t.Fatal("saved photo mismatch")
	}
	if a := managePhoto(t, m, "photoDelete"); a.HasPhoto || present(photoPath) {
		t.Fatal("delete failed")
	}
}

func TestPhotoReject(t *testing.T) {
	m, p := photoFixture(t)
	data := testPhoto(t, 320, 180)
	for _, bad := range []func(*http.Request){
		func(r *http.Request) { r.RemoteAddr = "10.55.28.1:1234" },
		func(r *http.Request) { r.Host = "example.org" },
		func(r *http.Request) { r.Header.Del("X-Upload") },
		func(r *http.Request) { r.Header.Set("Origin", "https://example.org") },
		func(r *http.Request) { r.URL.Path = "/family" },
		func(r *http.Request) { r.URL.RawQuery = "x=1" },
		func(r *http.Request) { r.Method = "GET" },
		func(r *http.Request) { r.Method = "OPTIONS" },
		func(r *http.Request) { r.Header.Set("Content-Type", "text/html") },
	} {
		r := uploadReq(p, data)
		bad(r)
		w := httptest.NewRecorder()
		m.uploadPhoto(p, w, r)
		if w.Code < 400 || len(p.pending) != 0 || w.Body.Len() != 0 {
			t.Fatal("request should have been rejected")
		}
	}
	for _, b := range [][]byte{[]byte("bad"), testPhoto(t, 1921, 1080), make([]byte, photoLimit+1)} {
		r := uploadReq(p, b)
		r.ContentLength = -1
		w := httptest.NewRecorder()
		m.uploadPhoto(p, w, r)
		if (w.Code != 400 && w.Code != 413) || len(p.pending) != 0 {
			t.Fatal("rejected image", w.Code)
		}
	}
	r := uploadReq(p, nil)
	r.Method = "GET"
	r.URL.Path = "/"
	r.Header.Del("X-Upload")
	w := httptest.NewRecorder()
	m.uploadPhoto(p, w, r)
	if w.Code != 200 || !bytes.Equal(w.Body.Bytes(), photoPage) || bytes.Contains(w.Body.Bytes(), []byte(p.secret)) {
		t.Fatal("phone form")
	}
	m.front = func() bool { return false }
	w = httptest.NewRecorder()
	m.uploadPhoto(p, w, uploadReq(p, data))
	if w.Code != 403 || p.pending != nil {
		t.Fatal("background upload")
	}
	managePhoto(t, m, "photoCancel")
	if m.photo != nil || present(photoPath) {
		t.Fatal("cancel failed")
	}
}

func TestPhotoExpiration(t *testing.T) {
	m, p := photoFixture(t)
	p.heartbeat = time.Now().Add(-time.Second)
	if a := managePhoto(t, m, "photoPoll"); a.Message == "" || m.photo != nil {
		t.Fatal("stale session revived")
	}
	m.photo = p
	p.pending = []byte("discard")
	p.deadline = time.Now().Add(-time.Second)
	if a := managePhoto(t, m, "photoApply"); a.Message == "" || present(photoPath) {
		t.Fatal("expired approval")
	}
	m.addr = func() (string, string, error) { return "127.0.0.1", "lo", nil }
	if a := managePhoto(t, m, "photoBegin"); a.QR != "" || a.Message == "" || m.photo != nil {
		t.Fatal("invalid network")
	}
}

func TestKeyboard(t *testing.T) {
	m, p := photoFixture(t)
	p.search = true
	post := func(path string) int {
		r := uploadReq(p, []byte("weather"))
		r.URL.Path = path
		r.Header.Set("Content-Type", "text/plain;charset=UTF-8")
		w := httptest.NewRecorder()
		m.uploadPhoto(p, w, r)
		return w.Code
	}
	if post("/photo") != 403 || post("/search") != 204 || post("/search") != 403 {
		t.Fatal("keyboard routing")
	}
	out := managePhoto(t, m, "photoPoll")
	if out.Query != "weather" || len(out.Photo) != 0 || managePhoto(t, m, "photoApply").Message == "" {
		t.Fatal("search separation")
	}
	managePhoto(t, m, "photoCancel")
	if m.photo != nil || present(photoPath) {
		t.Fatal("query persisted")
	}
}
