package main

import (
	"context"
	"crypto/rand"
	"crypto/subtle"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"github.com/brutella/hap"
	qr "github.com/skip2/go-qrcode"
	"io"
	"net"
	"net/http"
	"os"
	"os/exec"
	"os/signal"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"
)

const base = 51918
const maxFamily = 6
const hub = "127.0.0.1:51908"
const app = "com.roomremote.alpine"

var validName = regexp.MustCompile("^[A-Za-z0-9][A-Za-z0-9 .'-]{0,23}$")

type profile struct {
	Slot   int
	Label  string
	Online bool
	Paired bool
}
type worker struct {
	cmd      *exec.Cmd
	done     chan struct{}
	cancel   context.CancelFunc
	ip       string
	paired   bool
	failures int
}
type window struct {
	slot           int
	pin, qr        string
	deadline, seen time.Time
}
type manager struct {
	sync.Mutex
	token string
	pool  [maxFamily + 1]*worker
	win   *window
	photo *photoWindow
	front func() bool
	addr  func() (string, string, error)
	child func(int, string, string) *exec.Cmd
}

func folder(i int) string   { return fmt.Sprintf("family/p%d", i) }
func file(s string) string  { b, _ := os.ReadFile(s); return string(b) }
func present(s string) bool { _, err := os.Stat(s); return err == nil }
func durable(name string, b []byte) error {
	d := filepath.Dir(name)
	f, e := os.CreateTemp(d, ".pending-")
	if e != nil {
		return e
	}
	tmp := f.Name()
	defer os.Remove(tmp)
	_, e = f.Write(b)
	if e == nil {
		e = f.Sync()
	}
	f.Close()
	if e != nil {
		return e
	}
	if e = os.Rename(tmp, name); e != nil {
		return e
	}
	fd, e := os.Open(d)
	if e != nil {
		return e
	}
	defer fd.Close()
	return fd.Sync()
}

type protected struct {
	hap.Store
	dir string
}

func (st protected) Set(k string, b []byte) error {
	if filepath.Base(k) != k || k == "." || k == ".." {
		return errors.New("bad key")
	}
	return durable(filepath.Join(st.dir, strings.ReplaceAll(k, ":", "")), b)
}
func paired(i int) bool {
	d := folder(i)
	f, _ := filepath.Glob(d + "/*.pairing")
	return len(f) > 0 && present(d+"/keypair") && present(d+"/uuid")
}
func name(i int) string { return fmt.Sprintf("Living Room LG %d", i+1) }
func payload(pin, id string) string {
	n, _ := strconv.ParseUint(pin, 10, 32)
	return "X-HM://" + fmt.Sprintf("%09s", strings.ToUpper(strconv.FormatUint((31<<31)|(1<<28)|n, 36))) + id
}
func foreground() bool {
	ctx, cancel := context.WithTimeout(context.Background(), 2300*time.Millisecond)
	defer cancel()
	b, e := exec.CommandContext(ctx, "/usr/bin/luna-send", "-n", "1", "-w", "1600", "-f", "luna://com.webos.applicationManager/getForegroundAppInfo", "{}").Output()
	var r struct {
		AppId       string
		ReturnValue bool
	}
	return e == nil && json.Unmarshal(b, &r) == nil && r.ReturnValue && r.AppId == app
}
func lan() (string, string, error) {
	ip, iface, e := address("")
	raw, err := os.ReadFile("combined/network")
	_, network, parseErr := net.ParseCIDR(strings.TrimSpace(string(raw)))
	if e == nil && (err != nil || parseErr != nil || !network.Contains(net.ParseIP(ip))) {
		e = errors.New("trusted network absent")
	}
	return ip, iface, e
}
func session(i int, ip, iface string) error {
	d := folder(i)
	raw, err := io.ReadAll(io.LimitReader(os.Stdin, 12))
	if err != nil {
		return err
	}
	pin := string(raw)
	if len(pin) == 0 {
		if !paired(i) {
			return errors.New("no pairing")
		}
		pin, err = newPin()
		if err != nil {
			return err
		}
	} else if len(pin) != 8 || paired(i) {
		return errors.New("bad session")
	}
	sid := file(d + "/setup")
	if len(sid) != 4 {
		return errors.New("invalid identity")
	}
	sn := file(d + "/serial")
	if len(sn) != 16 {
		return errors.New("missing serial")
	}
	g := glassSocket()
	st, err := g.read()
	if err != nil {
		return err
	}
	a := television(name(i), sn, st.Muted != nil && *st.Muted, g.send)
	store := protected{hap.NewFsStore(d), d}
	s, err := hap.NewServer(store, a)
	if err != nil {
		return err
	}
	if len(raw) == 0 && !s.IsPaired() {
		return errors.New("refusing unpaired service")
	}
	s.Addr = net.JoinHostPort(ip, strconv.Itoa(base+i))
	s.Ifaces = []string{iface}
	s.SetupId = sid
	s.Pin = pin
	ctx, cancel := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer cancel()
	return s.ListenAndServe(ctx)
}
func slotCommand(i int, ip, iface string) *exec.Cmd {
	cmd := exec.Command("/proc/self/exe", "slot", strconv.Itoa(i), ip, iface)
	cmd.SysProcAttr = &syscall.SysProcAttr{Pdeathsig: syscall.SIGTERM}
	return cmd
}
func (m *manager) start(i int, pin string) error {
	ip, iface, e := m.addr()
	if e != nil {
		return e
	}
	c := m.child(i, ip, iface)
	c.Stdin = strings.NewReader(pin)
	if e = c.Start(); e != nil {
		return e
	}
	w := &worker{cmd: c, done: make(chan struct{}), ip: ip, paired: paired(i)}
	m.pool[i] = w
	go func() { c.Wait(); close(w.done) }()
	return nil
}
func (m *manager) stop(i int) {
	w := m.pool[i]
	if w == nil {
		return
	}
	w.cmd.Process.Signal(syscall.SIGTERM)
	select {
	case <-w.done:
	case <-time.After(1700 * time.Millisecond):
		w.cmd.Process.Kill()
		<-w.done
	}
	m.pool[i] = nil
}
func (m *manager) remove(i int) error {
	m.stop(i)
	if m.win != nil && m.win.slot == i {
		m.win = nil
	}
	d := folder(i)
	if !present(d) {
		return nil
	}
	if err := os.Rename(d, d+".retired"); err != nil {
		return err
	}
	return os.RemoveAll(d + ".retired")
}
func (m *manager) expire() {
	if m.win == nil {
		return
	}
	w := m.win
	if paired(w.slot) {
		m.win = nil
		if p := m.pool[w.slot]; p != nil {
			p.paired = true
		}
		return
	}
	if time.Now().After(w.deadline) || time.Since(w.seen) > 14*time.Second {
		m.remove(w.slot)
	}
}
func (m *manager) tick() {
	m.Lock()
	defer m.Unlock()
	m.expire()
	ip, _, e := m.addr()
	if p := m.photo; p != nil && p.pending == nil && (e != nil || ip != p.ip) {
		m.closePhoto()
	}
	for i := 1; i <= maxFamily; i++ {
		w := m.pool[i]
		ok := paired(i)
		if w != nil {
			if w.paired && !ok {
				m.remove(i)
				continue
			}
			if ok {
				w.paired = true
			}
			select {
			case <-w.done:
				m.pool[i] = nil
			default:
				if e != nil || ip != w.ip {
					m.stop(i)
				}
			}
		}
		if m.pool[i] == nil {
			if ok && e == nil {
				m.start(i, "")
			} else if m.win != nil && m.win.slot == i {
				m.remove(i)
			}
		}
	}
}
func (m *manager) begin() (int, error) {
	if m.win != nil {
		return 0, errors.New("already pairing")
	}
	if _, _, e := m.addr(); e != nil {
		return 0, e
	}
	i := 1
	for ; i <= maxFamily; i++ {
		if !present(folder(i)) {
			break
		}
	}
	if i > maxFamily {
		return 0, errors.New("full")
	}
	d := folder(i)
	if err := os.Mkdir(d, 0700); err != nil {
		return 0, err
	}
	success := false
	defer func() {
		if !success {
			m.remove(i)
		}
	}()
	b := make([]byte, 4)
	if _, err := rand.Read(b); err != nil {
		return 0, err
	}
	id := strings.ToUpper(hex.EncodeToString(b)[:4])
	if err := durable(d+"/setup", []byte(id)); err != nil {
		return 0, err
	}
	if _, err := serial(d); err != nil {
		return 0, err
	}
	pin, err := newPin()
	if err != nil {
		return 0, err
	}
	png, err := qr.Encode(payload(pin, id), qr.Medium, 420)
	if err != nil {
		return 0, err
	}
	if err = m.start(i, pin); err != nil {
		return 0, err
	}
	now := time.Now()
	m.win = &window{i, pin, base64.StdEncoding.EncodeToString(png), now.Add(3 * time.Minute), now}
	success = true
	return i, nil
}

type request struct {
	Action string
	Slot   int
	Label  string
}
type response struct {
	Devices  []profile
	Slot     int
	Code, QR string
	Seconds  int
	Message  string
}

func (m *manager) handle(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store, max-age=0")
	w.Header().Set("Content-Type", "application/json")
	host, _, _ := net.SplitHostPort(r.RemoteAddr)
	origin := r.Header.Get("Origin")
	if host != "127.0.0.1" || r.Host != hub || r.URL.Path != "/family" || (origin != "null" && origin != "file://" && origin != "file://localhost" && origin != "file://"+app && origin != "") {
		w.WriteHeader(403)
		return
	}
	if origin != "" {
		w.Header().Set("Access-Control-Allow-Origin", origin)
	}
	w.Header().Set("Access-Control-Allow-Headers", "X-Alpine, Content-Type")
	w.Header().Set("Access-Control-Allow-Methods", "POST, OPTIONS")
	if r.Method == "OPTIONS" {
		w.WriteHeader(204)
		return
	}
	if r.Method != "POST" || len(m.token) != 64 || subtle.ConstantTimeCompare([]byte(r.Header.Get("X-Alpine")), []byte(m.token)) != 1 {
		w.WriteHeader(403)
		return
	}
	var req request
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 512)).Decode(&req) != nil || req.Slot < 0 || req.Slot > maxFamily {
		w.WriteHeader(400)
		return
	}
	if strings.HasPrefix(req.Action, "photo") {
		m.photoAction(w, req.Action)
		return
	}
	m.Lock()
	defer m.Unlock()
	if !m.front() {
		w.WriteHeader(403)
		return
	}
	m.expire()
	res := response{}
	i := req.Slot
	switch req.Action {
	case "begin":
		var e error
		i, e = m.begin()
		if e != nil {
			res.Message = "Check Wi-Fi and available slots. Only one pairing window can be open."
		}
	case "cancel":
		if i > 0 && m.win != nil && m.win.slot == i && !paired(i) {
			m.remove(i)
		}
	case "rename":
		label := strings.TrimSpace(req.Label)
		if !validName.MatchString(label) || i > 0 && !paired(i) {
			res.Message = "Use 1–24 letters or numbers, starting with a letter or number."
			break
		}
		if durable(folder(i)+"/label", []byte(label)) != nil {
			res.Message = "Unable to save this label."
		}
	case "remove":
		if i == 0 || !paired(i) || m.remove(i) != nil {
			res.Message = "Could not remove. The original TV is protected."
		}
	case "status", "poll":
	default:
		w.WriteHeader(400)
		return
	}
	if m.win != nil && i > 0 && m.win.slot == i && (req.Action == "begin" || req.Action == "poll") {
		p := m.win
		p.seen = time.Now()
		res.Slot = i
		res.Seconds = int(time.Until(p.deadline).Seconds()) + 1
		if req.Action == "begin" {
			res.Code = p.pin[:3] + "-" + p.pin[3:5] + "-" + p.pin[5:]
			res.QR = p.qr
		}
	}
	for j := 0; j <= maxFamily; j++ {
		if j != 0 && !paired(j) {
			continue
		}
		label := file(folder(j) + "/label")
		if label == "" {
			label = name(j)
		}
		active := m.pool[j] != nil
		ok := true
		if j == 0 {
			p, _ := filepath.Glob("state/*.pairing")
			ok = len(p) > 0
			active = false
			if ip, _, e := m.addr(); e == nil {
				c, e := net.DialTimeout("tcp4", net.JoinHostPort(ip, "51918"), 300*time.Millisecond)
				if e == nil {
					active = true
					c.Close()
				}
			}
			if label == name(0) {
				label = "Living Room LG"
			}
		}
		res.Devices = append(res.Devices, profile{j, label, active, ok})
	}
	json.NewEncoder(w).Encode(res)
}
func serve() error {
	token := file("family/access")
	if len(token) != 64 {
		return errors.New("UI access unavailable")
	}
	m := &manager{token: token, front: foreground, addr: lan, child: slotCommand}
	if err := os.MkdirAll(folder(0), 0700); err != nil {
		return err
	}
	for i := 1; i <= maxFamily; i++ {
		os.RemoveAll(folder(i) + ".retired")
		if present(folder(i)) && !paired(i) {
			if !present(folder(i)+"/keypair") || !present(folder(i)+"/uuid") {
				m.remove(i)
			} else {
				files, _ := filepath.Glob(folder(i) + "/*.pairing")
				if len(files) == 0 {
					m.remove(i)
				}
			}
		}
	}
	ctx, cancel := signal.NotifyContext(context.Background(), syscall.SIGTERM, os.Interrupt)
	defer cancel()
	ln, e := net.Listen("tcp4", hub)
	if e != nil {
		return e
	}
	srv := http.Server{Handler: http.HandlerFunc(m.handle), ReadTimeout: 4 * time.Second, WriteTimeout: 8 * time.Second, IdleTimeout: 5 * time.Second, MaxHeaderBytes: 2048}
	go func() { srv.Serve(ln); cancel() }()
	t := time.NewTicker(6 * time.Second)
	defer t.Stop()
	m.tick()
	for {
		select {
		case <-ctx.Done():
			srv.Close()
			m.Lock()
			m.closePhoto()
			for j := 1; j <= maxFamily; j++ {
				m.stop(j)
			}
			m.Unlock()
			return nil
		case <-t.C:
			if present("STOP") || present("family/STOP") {
				cancel()
			} else {
				m.tick()
			}
		}
	}
}
func main() {
	syscall.Umask(0077)
	if len(os.Args) == 5 && os.Args[1] == "slot" {
		i, e := strconv.Atoi(os.Args[2])
		if e != nil || i < 1 || i > maxFamily {
			os.Exit(2)
		}
		if session(i, os.Args[3], os.Args[4]) != nil {
			os.Exit(1)
		}
		return
	}
	if len(os.Args) == 2 && os.Args[1] == "front" {
		if foreground() {
			fmt.Println("Alpine foreground verified")
			return
		}
		os.Exit(1)
	}
	if serve() != nil {
		os.Exit(1)
	}
}
