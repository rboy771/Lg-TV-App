package main

import (
	"context"
	"encoding/json"
	"fmt"
	"github.com/brutella/hap"
	"github.com/brutella/hap/accessory"
	c "github.com/brutella/hap/characteristic"
	"github.com/brutella/hap/service"
	"net/http"
	"net/http/httptest"
	"os"
	"reflect"
	"testing"
	"time"
)

func TestDelivery(t *testing.T) {
	var got []command
	a := television("Test", "0001", false, func(cmd command) error { got = append(got, cmd); return nil })
	if a.Type != accessory.TypeTelevision {
		t.Fatal("not a TV")
	}
	tv := a.Ss[1]
	if !tv.Primary || tv.Type != service.TypeTelevision || len(tv.Linked) != 2 {
		t.Fatal("invalid TV")
	}
	r := httptest.NewRequest("PUT", "/characteristics", nil)
	key := tv.C(c.TypeRemoteKey)
	sp := a.Ss[2]
	for _, v := range []int{4, 4, 8, 9, 11, 15} {
		if _, rc := key.SetValueRequest(v, r); rc != 0 {
			t.Fatal(rc)
		}
	}
	for _, v := range []int{0, 0, 1} {
		sp.C(c.TypeVolumeSelector).SetValueRequest(v, r)
	}
	for _, v := range []bool{false, true, true} {
		sp.C(c.TypeMute).SetValueRequest(v, r)
	}
	want := []command{{"rcu", "up"}, {"rcu", "up"}, {"rcu", "ok"}, {"rcu", "back"}, {"media", "playPause"}, {"rcu", "home"}, {"volumeStep", 1}, {"volumeStep", 1}, {"volumeStep", -1}, {"mute", false}, {"mute", true}, {"mute", true}}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("%v", got)
	}
	for _, v := range []int{2, 3, 12, 13, 14, 16, 999} {
		if _, rc := key.SetValueRequest(v, r); rc == 0 {
			t.Fatalf("accepted %d", v)
		}
	}
	if _, rc := tv.C(c.TypeActive).SetValueRequest(0, r); rc != 0 {
		t.Fatal("power-off failed")
	}
	want = append(want, command{"standby", true})
	if !reflect.DeepEqual(got, want) {
		t.Fatal(got)
	}
	tv.C(c.TypeActive).SetValueRequest(0, r)
	tv.C(c.TypeActive).SetValueRequest(1, r)
	if len(got) != len(want) {
		t.Fatal("unexpected extra action")
	}
}
func TestCurrentVolume(t *testing.T) {
	a := television("Test", "0123", false, func(command) error { return nil })
	n := 22
	currentVolume(a, func() (stats, error) { return stats{Volume: &n}, nil })
	v := a.Ss[2].C(c.TypeVolume)
	if v.IsWritable() || v.Id != 1001 {
		t.Fatal("unsafe volume")
	}
	if x, e := v.ValueRequest(nil); e != 0 || x != 22 {
		t.Fatal("volume missing")
	}
	if a.Ss[2].C(c.TypeVolumeControlType).Value() != c.VolumeControlTypeRelativeWithCurrent {
		t.Fatal("wrong type")
	}
	n = 101
	if _, e := v.ValueRequest(nil); e == 0 {
		t.Fatal("invalid level")
	}
}
func TestHTTP(t *testing.T) {
	ts := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == "GET" && r.URL.Path == "/api/stats" {
			fmt.Fprint(w, `{"mem":{"total":345},"uptime":100,"muted":true}`)
			return
		}
		if r.Method != "POST" || r.URL.Path != "/api/control" || r.Header.Get("Content-Type") != "application/json" {
			http.Error(w, "bad request", 400)
			return
		}
		var cmd command
		json.NewDecoder(r.Body).Decode(&cmd)
		if cmd.Action == "rcu" && cmd.Value == "ok" {
			fmt.Fprint(w, `{"ok":true}`)
			return
		}
		if cmd.Action == "media" {
			http.Redirect(w, r, "/api/stats", 302)
			return
		}
		fmt.Fprint(w, `{"ok":false}`)
	}))
	defer ts.Close()
	g := localGlass(8080)
	g.origin = ts.URL
	if st, e := g.read(); e != nil || !*st.Muted {
		t.Fatal("stats", e)
	}
	if e := g.send(keys[8]); e != nil {
		t.Fatal(e)
	}
	if g.send(keys[4]) == nil || g.send(keys[11]) == nil {
		t.Fatal("did not catch failure")
	}
}
func TestLive(t *testing.T) {
	if os.Getenv("ROOM_TEST") != "1" {
		t.Skip("opt-in loopback test")
	}
	st := hap.NewFsStore(t.TempDir())
	g := localGlass(18080)
	if _, e := g.read(); e != nil {
		t.Fatal(e)
	}
	a := television("Local Test", "0001", false, g.send)
	currentVolume(a, g.read)
	s, e := hap.NewServer(st, a)
	if e != nil {
		t.Fatal(e)
	}
	s.Pin, e = newPin()
	if e != nil {
		t.Fatal(e)
	}
	s.Addr = "127.0.0.1:51919"
	s.Ifaces = []string{"lo"}
	id, _ := st.Get("uuid")
	fmt.Println("PAIRTEST", string(id), s.Pin)
	ctx, cancel := context.WithTimeout(context.Background(), 45*time.Second)
	defer cancel()
	if e = s.ListenAndServe(ctx); e != nil && e != http.ErrServerClosed {
		t.Fatal(e)
	}
}

func TestQuickStartRearm(t *testing.T) {
	active := c.NewActive()
	active.SetValue(1)
	calls := 0
	active.OnSetRemoteValue(func(v int) error {
		if v != 0 {
			t.Fatal("unexpected power command")
		}
		calls++
		return nil
	})
	rearmAfterResume(active, 30*time.Millisecond)
	r := httptest.NewRequest("PUT", "/characteristics", nil)
	for want := 1; want <= 2; want++ {
		for j := 0; j < 2; j++ {
			if _, rc := active.SetValueRequest(0, r); rc != 0 {
				t.Fatal(rc)
			}
		}
		if calls != want || active.Value() != 0 {
			t.Fatal("off count or state", calls, active.Value())
		}
		end := time.Now().Add(time.Second)
		for active.Value() == 0 && time.Now().Before(end) {
			time.Sleep(time.Millisecond)
		}
		if active.Value() != 1 || calls != want {
			t.Fatal("rearm", calls, active.Value())
		}
	}
}
