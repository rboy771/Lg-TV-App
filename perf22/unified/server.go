// Local keyboard receiver adapted from go-atv companiontest (see LICENSE).
package main

import (
	"bufio"
	"crypto/ed25519"
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"os"
	"sync"
	"time"

	"github.com/traego/go-atv/companion"
	"github.com/traego/go-atv/hap"
	"github.com/traego/go-atv/opack"
)

// PIN is the PIN the server accepts.
var PIN = randomPIN()

// DeviceID is the identifier the server pairs under.
var DeviceID = randomID()

// Server is one fake device. Its exported fields may be set before clients
// connect; its state afterwards is read with State.
type Server struct {
	rev     int
	allowed time.Time

	attempts int
	prompted bool
	received bool
	focus    []byte
	query    string
	// Apps is what FetchLaunchableApplicationsEvent answers, bundle ID to
	// name.
	Apps map[string]string
	// Accounts is what FetchUserAccountsEvent answers, ID to name.
	Accounts map[string]string
	// StatusSupported says whether FetchAttentionState is answered. Newer
	// tvOS versions do not.
	StatusSupported bool
	// Drop names requests the server never answers, to test timeouts.
	Drop map[string]bool

	ln  net.Listener
	key ed25519.PrivateKey

	mu       sync.Mutex
	pairings map[string][]byte
	conns    map[*conn]bool
	state    State
}

// State is what the server has been told and what it did.
type State struct {
	// Presses are the buttons pressed and released, in order, by name.
	Presses []string
	// PoweredOn follows the sleep and wake buttons.
	PoweredOn bool
	// Status is the system status the server reports.
	Status companion.SystemStatus
	// SystemInfo is the last system information message.
	SystemInfo map[string]any
	// SessionID is the client's session ID, or 0 after the session stops.
	SessionID int64
	// TVRCProtocolVersion is what TVRCSessionStart carried.
	TVRCProtocolVersion string
	// Interests are the events subscribed to.
	Interests map[string]bool
	// ActiveApp is the last bundle ID launched; OpenURL the last URL.
	ActiveApp, OpenURL string
	// ActiveAccount is the last account switched to.
	ActiveAccount string
	// Volume is in percent.
	Volume float64
	// Position follows SkipBy, in seconds.
	Position float64
	// MediaCommands are the playback commands received, by name.
	MediaCommands []string
	// Touches are the touch events received.
	Touches []Touch
	// Pairings is how many clients have paired.
	Pairings int
}

// Touch is one touchpad event.
type Touch struct {
	Action companion.TouchAction
	X, Y   int64
}

// New starts a server on a loopback port.
func New() (*Server, error) { return listen("127.0.0.1:0") }
func listen(addr string) (*Server, error) {
	_, key, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		return nil, err
	}
	ln, err := net.Listen("tcp4", addr)
	if err != nil {
		return nil, err
	}
	s := &Server{
		Apps:            map[string]string{},
		Accounts:        map[string]string{},
		StatusSupported: true,
		Drop:            map[string]bool{},
		ln:              ln,
		key:             key,
		pairings:        map[string][]byte{},
		conns:           map[*conn]bool{},
		state: State{
			PoweredOn: true,
			Status:    companion.StatusAwake,
			Interests: map[string]bool{},
			Volume:    10,
			Position:  10,
		},
	}
	if persistent {
		raw, e := os.ReadFile("state/identity")
		if os.IsNotExist(e) {
			saved = identity{ID: DeviceID, Key: key, Mac: "02:" + randHex(1) + ":" + randHex(1) + ":" + randHex(1) + ":" + randHex(1) + ":" + randHex(1), HN: randHex(6), AD: randHex(6), HI: randHex(6)}
			e = persist(saved)
		} else if e == nil {
			e = json.Unmarshal(raw, &saved)
		}
		if e != nil || len(saved.Key) != 64 || saved.ID == "" || (len(saved.Peer) > 0 && len(saved.Pub) != 32) {
			ln.Close()
			return nil, errors.New("identity unavailable")
		}
		DeviceID = saved.ID
		s.key = saved.Key
		if len(saved.Peer) > 0 {
			s.pairings[string(saved.Peer)] = saved.Pub
		}
	}
	go s.accept()
	return s, nil
}

// Addr is the host:port to connect to.
func (s *Server) Addr() string { return s.ln.Addr().String() }

// Close stops the server and drops every connection.
func (s *Server) Close() error {
	err := s.ln.Close()
	s.mu.Lock()
	for c := range s.conns {
		c.nc.Close()
	}
	s.mu.Unlock()
	return err
}

// State returns a copy of the state.
func (s *Server) State() State {
	s.mu.Lock()
	defer s.mu.Unlock()
	st := s.state
	st.Presses = append([]string(nil), st.Presses...)
	st.MediaCommands = append([]string(nil), st.MediaCommands...)
	st.Touches = append([]Touch(nil), st.Touches...)
	st.Interests = map[string]bool{}
	for k, v := range s.state.Interests {
		st.Interests[k] = v
	}
	return st
}

// AddPairing registers credentials the server should accept, so a test can
// skip pairing.
func (s *Server) AddPairing(creds hap.Credentials) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.pairings[string(creds.ClientID)] = ed25519.NewKeyFromSeed(creds.LTSK).Public().(ed25519.PublicKey)
}

// Credentials makes credentials the server accepts, for a test that does not
// pair.
func (s *Server) Credentials() (hap.Credentials, error) {
	_, seed, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		return hap.Credentials{}, err
	}
	creds := hap.Credentials{
		LTPK:     s.key.Public().(ed25519.PublicKey),
		LTSK:     seed.Seed(),
		DeviceID: []byte(DeviceID),
		ClientID: []byte("4D797FD3-3538-427E-A47B-A32FC6CF3A6A"),
	}
	s.AddPairing(creds)
	return creds, nil
}

// SetStatus changes the system status and tells every connected client with
// a SystemStatus event, as the fake in pyatv does.
func (s *Server) SetStatus(st companion.SystemStatus) {
	s.mu.Lock()
	s.state.Status = st
	conns := make([]*conn, 0, len(s.conns))
	for c := range s.conns {
		conns = append(conns, c)
	}
	s.mu.Unlock()
	for _, c := range conns {
		c.sendEvent(companion.EventSystemStatus, map[string]any{"state": int64(st)})
	}
}

func (s *Server) accept() {
	for {
		nc, err := s.ln.Accept()
		if err != nil {
			return
		}
		ip := nc.RemoteAddr().(*net.TCPAddr).IP.To4()
		if !ip.IsLoopback() && (ip[0] != 192 || ip[1] != 168 || ip[2] != 1) {
			nc.Close()
			continue
		}
		// Probe idle sockets without fabricating Remote commands.
		if tcp, ok := nc.(*net.TCPConn); ok {
			tcp.SetKeepAliveConfig(net.KeepAliveConfig{Enable: true, Idle: 12 * time.Second, Interval: 4 * time.Second, Count: 3})
		}
		nc.SetDeadline(time.Now().Add(45 * time.Second))
		c := &conn{s: s, nc: nc, r: bufio.NewReader(nc)}
		s.mu.Lock()
		if len(s.conns) >= 4 {
			s.mu.Unlock()
			nc.Close()
			continue
		}
		s.conns[c] = true
		s.mu.Unlock()
		go c.serve()
	}
}

func (s *Server) lookup(clientID []byte) ([]byte, bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	k, ok := s.pairings[string(clientID)]
	return k, ok
}

// conn is one client connection.
type conn struct {
	pad      pad
	keyboard bool
	s        *Server
	nc       net.Conn
	r        *bufio.Reader
	wmu      sync.Mutex
	cipher   *hap.SessionCipher
	setup    *hap.PairSetupDevice
	verify   *hap.PairVerifyDevice
	keys     [2][]byte
	down     map[companion.Button]bool
}

func (c *conn) serve() {
	defer func() {
		recover()
		c.nc.Close()
		c.s.mu.Lock()
		delete(c.s.conns, c)
		c.s.mu.Unlock()
	}()
	c.down = map[companion.Button]bool{}
	for {
		f, err := companion.ReadFrame(c.r, c.cipher)
		if err != nil {
			return
		}
		v, _, err := opack.Decode(f.Payload)
		if err != nil {
			return
		}
		msg, ok := v.(map[string]any)
		if !ok {
			return
		}
		switch f.Type {
		case companion.FramePSStart, companion.FramePSNext, companion.FramePVStart, companion.FramePVNext:
			if c.cipher != nil {
				return
			}
			if err := c.auth(f.Type, msg); err != nil {
				return
			}
		default:
			if c.cipher == nil {
				return
			}
			c.handle(msg)
		}
	}
}

func (c *conn) send(t companion.FrameType, msg map[string]any) {
	payload, err := opack.Encode(msg)
	if err != nil {
		panic(err)
	}
	c.wmu.Lock()
	defer c.wmu.Unlock()
	c.nc.SetWriteDeadline(time.Now().Add(2 * time.Second))
	_ = companion.WriteFrame(c.nc, companion.Frame{Type: t, Payload: payload}, c.cipher)
}

func (c *conn) sendEvent(name string, content map[string]any) {
	c.send(companion.FrameEOpack, map[string]any{"_i": name, "_x": 1234, "_t": 1, "_c": content})
}

func (c *conn) respond(req map[string]any, content map[string]any) {
	c.send(companion.FrameEOpack, map[string]any{"_i": req["_i"], "_x": req["_x"], "_t": 3, "_c": content})
}

func (c *conn) fail(req map[string]any, message string, code int64) {
	c.send(companion.FrameEOpack, map[string]any{
		"_i": req["_i"], "_x": req["_x"], "_t": 3,
		"_ec": code, "_ed": "RPErrorDomain", "_em": message,
	})
}

// auth runs the device side of pair-setup and pair-verify.
func (c *conn) auth(t companion.FrameType, msg map[string]any) error {
	pd, _ := msg["_pd"].([]byte)
	tlv, err := hap.DecodeTLV8(pd)
	if err != nil {
		return err
	}
	state := tlv[hap.TLVState]
	if len(state) == 0 {
		return errors.New("no state")
	}
	var reply []byte
	switch {
	case t == companion.FramePSStart || t == companion.FramePSNext:
		switch state[0] {
		case 1:
			c.s.mu.Lock()
			c.s.attempts++
			deny := (c.s.ln.Addr().(*net.TCPAddr).IP.IsLoopback() == false && time.Now().After(c.s.allowed)) || c.s.attempts > 4 || len(c.s.pairings) != 0
			c.s.mu.Unlock()
			if deny {
				return errors.New("closed")
			}
			c.setup, err = hap.NewPairSetupDevice(PIN, []byte(DeviceID), c.s.key)
			if err != nil {
				return err
			}
			reply, err = c.setup.M2(pd)
			if err == nil {
				c.send(companion.FramePSNext, map[string]any{"_pd": reply, "_pwTy": 1})
				return nil
			}
		case 3:
			reply, err = c.setup.M4(pd)
		case 5:
			var pairing hap.Pairing
			info, _ := opack.Encode(map[string]any{
				"accountID": DeviceID,
				"model":     "AppleTV14,1",
				"name":      "Alpine Remote",
			})
			reply, pairing, err = c.setup.M6(pd, hap.Item{Type: hap.TLVName, Value: info})
			if err == nil {
				c.s.mu.Lock()
				if len(c.s.pairings) != 0 {
					c.s.mu.Unlock()
					return errors.New("closed")
				}
				if persistent {
					v := saved
					v.Peer = pairing.ClientID
					v.Pub = pairing.LTPK
					if time.Now().After(c.s.allowed) || len(v.Peer) == 0 || persist(v) != nil {
						c.s.mu.Unlock()
						return errors.New("pairing unavailable")
					}
					saved = v
				}
				c.s.pairings[string(pairing.ClientID)] = pairing.LTPK
				c.s.state.Pairings++
				c.s.mu.Unlock()
			}
		default:
			return fmt.Errorf("unexpected pair-setup state %d", state[0])
		}
		if reply != nil {
			c.send(companion.FramePSNext, map[string]any{"_pd": reply})
		}
		return err
	default:
		switch state[0] {
		case 1:
			c.verify = hap.NewPairVerifyDevice([]byte(DeviceID), c.s.key, c.s.lookup)
			reply, err = c.verify.M2(pd)
			if err == nil {
				c.keys[0], c.keys[1] = c.verify.SessionKeys("", "ClientEncrypt-main", "ServerEncrypt-main")
			}
		case 3:
			reply, err = c.verify.M4(pd)
			if err == nil {
				defer func() {
					c.nc.SetReadDeadline(time.Time{})
					c.cipher, _ = hap.NewSessionCipher(c.keys[0], c.keys[1])
				}()
			}
		default:
			return fmt.Errorf("unexpected pair-verify state %d", state[0])
		}
		if reply != nil {
			c.send(companion.FramePVNext, map[string]any{"_pd": reply})
		}
		return err
	}
}

func (c *conn) handle(msg map[string]any) {
	id, _ := msg["_i"].(string)
	if id == "" && msg["model"] == "_systemInfo" {
		id = "_systemInfo"
		msg["_i"] = id
	}
	switch id {
	case "_sessionStart", "TVRCSessionStart", "_systemInfo", "_sessionStop", "_touchStart", "_interest", "FetchAttentionState", "FetchMediaControlStatus":
	}
	content, _ := msg["_c"].(map[string]any)
	if content == nil {
		content = map[string]any{}
	}
	t, _ := msg["_t"].(int64)
	s := c.s
	if s.Drop[id] {
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	switch id {
	case "_tiStart":

		c.keyboard = true
		s.prompted = true
		c.respond(msg, s.field())

	case "_tiStop":
		c.keyboard = false
		c.respond(msg, map[string]any{})
	case "_tiC":
		if c.keyboard && len(s.focus) == 16 {
			b, _ := content["_tiD"].([]byte)
			s.apply(b)
			if len(s.query) > 0 {
				s.received = true
			}
		}
		if t == 2 {
			c.respond(msg, map[string]any{})
		}
	case "_systemInfo":

		c.respond(msg, map[string]any{})
	case "_sessionStart":
		s.state.SessionID, _ = content["_sid"].(int64)
		c.respond(msg, map[string]any{"_sid": 5555})
	case "_sessionStop":
		if sid, _ := content["_sid"].(int64); sid == 5555<<32|s.state.SessionID {
			s.state.SessionID = 0
			c.respond(msg, map[string]any{})
		} else {
			c.fail(msg, "Invalid SID", 1337)
		}
	case "TVRCSessionStart":
		version, _ := content["ProtocolVersionKey"].(string)
		if version == "" {
			version = "1.2"
		}
		c.respond(msg, item{"ProtocolVersionKey": version})
	case "_touchStart":
		c.pad = pad{w: number(content["_width"]), h: number(content["_height"])}
		if c.pad.w <= 0 {
			c.pad.w = 1000
		}
		if c.pad.h <= 0 {
			c.pad.h = 1000
		}
		c.respond(msg, item{"_i": 1})
	case "FetchMediaControlStatus":
		c.respond(msg, item{"MediaControlFlags": 0})
	case "FetchSiriRemoteInfo", "FetchCurrentNowPlayingInfoEvent":
		c.respond(msg, item{})
	case "_touchStop":
		c.respond(msg, map[string]any{})
	case "_interest":
		if reg, ok := content["_regEvents"].([]any); ok {
			xid, hasXID := msg["_x"].(int64)
			for _, e := range reg {
				name, _ := e.(string)
				s.state.Interests[name] = true
				if name == companion.EventMediaControls {
					// Echo the event's transaction ID, as a real device does;
					// a client that omits _x fails here.
					if !hasXID {
						continue
					}
					c.send(companion.FrameEOpack, map[string]any{
						"_i": companion.EventMediaControls, "_x": xid, "_t": int64(1),
						"_c": map[string]any{"_mcF": int64(companion.MediaControlVolume)},
					})
				}
			}
		}
		if dereg, ok := content["_deregEvents"].([]any); ok {
			for _, e := range dereg {
				name, _ := e.(string)
				delete(s.state.Interests, name)
			}
		}
	case "_hidC":
		c.hid(msg, content)
	case "_hidT":
		if t != 1 {
			return
		}
		emit(c.pad.move(content))
		action, _ := content["_tPh"].(int64)
		x, _ := content["_cx"].(int64)
		y, _ := content["_cy"].(int64)
		if len(s.state.Touches) > 8 {
			s.state.Touches = nil
		}
		s.state.Touches = append(s.state.Touches, Touch{Action: companion.TouchAction(action), X: x, Y: y})
	case "_mcc":
		c.media(msg, content)
	case "_launchApp":
		if b, ok := content["_bundleID"].(string); ok {
			s.state.ActiveApp = b
		} else if u, ok := content["_urlS"].(string); ok {
			s.state.OpenURL = u
		}
		c.respond(msg, map[string]any{})
	case "FetchLaunchableApplicationsEvent":
		c.respond(msg, stringMap(s.Apps))
	case "FetchUserAccountsEvent":
		c.respond(msg, stringMap(s.Accounts))
	case "SwitchUserAccountEvent":
		s.state.ActiveAccount, _ = content["SwitchAccountID"].(string)
		c.respond(msg, map[string]any{})
	case "FetchAttentionState":
		if s.StatusSupported {
			c.respond(msg, map[string]any{"state": int64(s.state.Status)})
		} else {
			c.fail(msg, "No request handler", companion.ErrorNoHandler)
		}
	default:
		if t == 2 {
			c.respond(msg, item{})
		}
	}
}

func (c *conn) hid(msg, content item) {
	state := int(number(content["_hBtS"]))
	b := companion.Button(number(content["_hidC"]))
	if state == 1 {
		c.down[b] = true
		if b != 12 {
			emit(keys[int(b)])
		}
	} else if state == 2 {
		if b == 12 && c.down[b] {
			emit("off")
		}
		delete(c.down, b)
	}
	if msg["_t"] == int64(2) {
		c.respond(msg, item{})
	}
}
func (c *conn) volume(v float64) {
	c.s.state.Volume = min(max(v, 0), 100)
	go c.sendEvent(companion.EventMediaControls, map[string]any{"_mcF": int64(companion.MediaControlVolume)})
}

func (c *conn) media(msg, content map[string]any) {
	s := c.s
	cmd := companion.MediaControlCommand(content["_mcc"].(int64))
	out := map[string]any{}
	switch cmd {
	case companion.MediaSetVolume:
		v, _ := content["_vol"].(float64)
		c.volume(v * 100)
	case companion.MediaGetVolume:
		out["_vol"] = s.state.Volume / 100
	case companion.MediaSkipBy:
		by, _ := content["_skpS"].(float64)
		s.state.Position = max(0, s.state.Position+by)
	case companion.MediaPlay, companion.MediaPause, companion.MediaNextTrack, companion.MediaPreviousTrack:
		names := map[companion.MediaControlCommand]string{
			companion.MediaPlay: "play", companion.MediaPause: "pause",
			companion.MediaNextTrack: "next", companion.MediaPreviousTrack: "previous",
		}
		if cmd == companion.MediaPlay || cmd == companion.MediaPause {
			emit("play")
		}
		s.state.MediaCommands = []string{names[cmd]}
	default:
		c.fail(msg, "Unsupported media control command", 1337)
		return
	}
	c.respond(msg, out)
}

func stringMap(m map[string]string) map[string]any {
	out := map[string]any{}
	for k, v := range m {
		out[k] = v
	}
	return out
}
