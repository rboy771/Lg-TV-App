package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"sync"
	"time"

	"github.com/brutella/hap/accessory"
	c "github.com/brutella/hap/characteristic"
	"github.com/brutella/hap/service"
)

type command struct {
	Action string `json:"action"`
	Value  any    `json:"value"`
}

// Only these fixed commands are reachable from HomeKit. There is no
// command-line interpreter, arbitrary endpoint or user-provided payload.
var keys = map[int]command{
	c.RemoteKeyArrowUp: {"rcu", "up"}, c.RemoteKeyArrowDown: {"rcu", "down"},
	c.RemoteKeyArrowLeft: {"rcu", "left"}, c.RemoteKeyArrowRight: {"rcu", "right"},
	c.RemoteKeySelect: {"rcu", "ok"}, c.RemoteKeyBack: {"rcu", "back"},
	c.RemoteKeyExit: {"rcu", "home"}, c.RemoteKeyInfo: {"rcu", "home"},
	c.RemoteKeyPlayPause: {"media", "playPause"}, c.RemoteKeyRewind: {"media", "rewind"},
	c.RemoteKeyFastForward: {"media", "fastForward"},
}

type glass struct {
	arrows *arrows
	origin string
	client *http.Client
	mu     sync.Mutex
}
type stats struct {
	Volume *int     `json:"volume"`
	Uptime *float64 `json:"uptime"`
	Muted  *bool    `json:"muted"`
	Mem    struct {
		Total int64 `json:"total"`
	} `json:"mem"`
}

// Report the TV's measured level to the original paired controller. Give
// the optional field its own IID so the existing inputs do not move.
func currentVolume(a *accessory.A, read func() (stats, error)) {
	sp := a.Ss[2]
	_, _ = sp.C(c.TypeVolumeControlType).SetValueRequest(c.VolumeControlTypeRelativeWithCurrent, nil)
	vol := c.NewVolume()
	vol.Id = 1001
	vol.Permissions = []string{c.PermissionRead}
	vol.ValueRequestFunc = func(*http.Request) (interface{}, int) {
		s, e := read()
		if e != nil || s.Volume == nil || *s.Volume < 0 || *s.Volume > 100 {
			return nil, -70402
		}
		return *s.Volume, 0
	}
	sp.AddC(vol.C)
}

func localGlass(port int) *glass {
	return &glass{origin: fmt.Sprintf("http://127.0.0.1:%d", port), client: &http.Client{
		Timeout: 3500 * time.Millisecond, Transport: &http.Transport{MaxIdleConnsPerHost: 2, IdleConnTimeout: time.Minute},
		CheckRedirect: func(_ *http.Request, _ []*http.Request) error { return http.ErrUseLastResponse },
	}}
}
func (g *glass) call(path string, cmd *command, out any) error {
	var r *http.Request
	var err error
	if cmd == nil {
		r, err = http.NewRequest("GET", g.origin+path, nil)
	} else {
		b, e := json.Marshal(cmd)
		if e != nil {
			return e
		}
		r, err = http.NewRequest("POST", g.origin+path, bytes.NewReader(b))
	}
	if err != nil {
		return err
	}
	r.Header.Set("Content-Type", "application/json")
	res, e := g.client.Do(r)
	if e != nil {
		return e
	}
	defer res.Body.Close()
	if res.StatusCode != 200 {
		return fmt.Errorf("Glasshouse %s returned HTTP %d", path, res.StatusCode)
	}
	return json.NewDecoder(io.LimitReader(res.Body, 512<<10)).Decode(out)
}
func (g *glass) read() (stats, error) {
	var st stats
	if e := g.call("/api/stats", nil, &st); e != nil {
		return st, e
	}
	if st.Uptime == nil || st.Mem.Total <= 0 {
		return st, errors.New("unexpected Glasshouse stats, check version and port")
	}
	return st, nil
}
func (g *glass) send(cmd command) error {
	g.mu.Lock()
	defer g.mu.Unlock()
	if sent, err := g.arrows.send(cmd); sent {
		return err
	}
	var out struct {
		OK bool `json:"ok"`
	}
	if err := g.call("/api/control", &cmd, &out); err != nil {
		return err
	}
	if !out.OK {
		return errors.New("Glasshouse declined the control")
	}
	return nil
}

// HAP v0.0.35 suppresses identical writes to ordinary characteristics.
// Reuse its event primitive so pressing Down twice generates two requests.
func event(typ string, max int, values []int, fn func(int) error) *c.C {
	x := c.NewProgrammableSwitchEvent().Int
	x.Type = typ
	x.Permissions = []string{c.PermissionWrite}
	x.ValueRequestFunc = nil
	x.SetMinValue(0)
	x.SetMaxValue(max)
	x.SetStepValue(1)
	x.ValidVals = values
	x.OnSetRemoteValue(fn)
	return x.C
}

// Quick Start+ suspends this process along with the TV. Its monotonic
// clock stops while suspended. Rearm only the HomeKit state after a few
// seconds of running time. Local writes never send a power command.
func rearmAfterResume(active *c.Active, delay time.Duration) {
	var mu sync.Mutex
	var pending *time.Timer
	active.OnValueRemoteUpdate(func(v int) {
		mu.Lock()
		defer mu.Unlock()
		if pending != nil {
			pending.Stop()
			pending = nil
		}
		if v != c.ActiveInactive {
			return
		}
		pending = time.AfterFunc(delay, func() {
			mu.Lock()
			defer mu.Unlock()
			if active.Value() == c.ActiveInactive {
				_ = active.SetValue(c.ActiveActive)
			}
			pending = nil
		})
	})
}

func television(name, serial string, muted bool, send func(command) error) *accessory.A {
	a := accessory.NewTelevision(accessory.Info{Name: name, Manufacturer: "Room Remote", Model: "LG webOS adapter", SerialNumber: serial, Firmware: "0.1.0"})
	tv := a.Television
	tv.Primary = true
	tv.ConfiguredName.SetValue(name)
	// Advertise a stable service label in addition to the writable configured
	// name. Use a reserved IID to keep every existing HomeKit binding stable.
	serviceName := c.NewName()
	serviceName.Id = 1002
	serviceName.SetValue(name)
	tv.AddC(serviceName.C)
	tv.SleepDiscoveryMode.SetValue(c.SleepDiscoveryModeNotDiscoverable)
	tv.Active.SetValue(c.ActiveActive)
	tv.Active.OnSetRemoteValue(func(v int) error {
		if v == c.ActiveInactive {
			return send(command{"standby", true})
		}
		if v == c.ActiveActive {
			return nil
		}
		return errors.New("unsupported TV power state")
	})
	rearmAfterResume(tv.Active, 5*time.Second)
	tv.ActiveIdentifier.SetValue(1)
	tv.ActiveIdentifier.OnSetRemoteValue(func(n int) error {
		if n != 1 {
			return errors.New("only one source")
		}
		return nil
	})
	tv.AddC(event(c.TypeRemoteKey, 16, []int{0, 1, 4, 5, 6, 7, 8, 9, 10, 11, 15}, func(id int) error {
		cmd, ok := keys[id]
		if !ok {
			return errors.New("unsupported remote key")
		}
		return send(cmd)
	}))
	src := service.NewInputSource()
	src.ConfiguredName.SetValue("webOS")
	src.IsConfigured.SetValue(c.IsConfiguredConfigured)
	src.InputSourceType.SetValue(c.InputSourceTypeHomeScreen)
	src.CurrentVisibilityState.SetValue(c.CurrentVisibilityStateShown)
	id := c.NewIdentifier()
	id.SetValue(1)
	src.AddC(id.C)
	label := c.NewName()
	label.SetValue("webOS")
	src.AddC(label.C)
	a.AddS(src.S)
	tv.AddS(src.S)

	sp := a.Speaker
	active := c.NewActive()
	active.SetValue(c.ActiveActive)
	active.Permissions = []string{c.PermissionRead, c.PermissionEvents}
	sp.AddC(active.C)
	vol := c.NewVolumeControlType()
	vol.SetValue(c.VolumeControlTypeRelative)
	sp.AddC(vol.C)
	sp.AddC(event(c.TypeVolumeSelector, 1, []int{0, 1}, func(i int) error {
		step := 1
		if i == c.VolumeSelectorDecrement {
			step = -1
		}
		return send(command{"volumeStep", step})
	}))
	// Mute can be changed by the physical remote too. Repeated commands
	// must always reach the TV, even if the previous HAP value was identical.
	mute := c.NewHoldPosition().Bool
	mute.Type = c.TypeMute
	mute.Permissions = sp.Mute.Permissions
	mute.SetValue(muted)
	mute.OnSetRemoteValue(func(v bool) error { return send(command{"mute", v}) })
	sp.Cs[0] = mute.C
	sp.Mute.Bool = mute
	tv.AddS(sp.S)
	return a.A
}
