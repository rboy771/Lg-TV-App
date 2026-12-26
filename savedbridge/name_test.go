package main

import (
	"github.com/brutella/hap"
	"github.com/brutella/hap/accessory"
	c "github.com/brutella/hap/characteristic"
	"net/http"
	"reflect"
	"testing"
)

func TestServiceRefresh(t *testing.T) {
	makeTV := func(old bool) *accessory.A {
		a := television("Living Room LG", "test-old", false, func(command) error { return nil })
		currentVolume(a, func() (stats, error) { return stats{}, nil })
		if old {
			tv := a.Ss[1]
			for i, v := range tv.Cs {
				if v.Id == 1002 {
					tv.Cs = append(tv.Cs[:i], tv.Cs[i+1:]...)
					break
				}
			}
		}
		return a
	}
	store := hap.NewFsStore(t.TempDir())
	capture := func(a *accessory.A) map[uint64]string {
		if _, err := hap.NewServer(store, a); err != nil {
			t.Fatal(err)
		}
		ids := map[uint64]string{}
		for _, s := range a.Ss {
			ids[s.Id] = s.Type
			for _, v := range s.Cs {
				ids[v.Id] = s.Type + "/" + v.Type
			}
		}
		return ids
	}
	before := capture(makeTV(true))
	v1, _ := store.Get("version")
	id1, _ := store.Get("uuid")
	now := makeTV(false)
	after := capture(now)
	v2, _ := store.Get("version")
	id2, _ := store.Get("uuid")
	if string(v1) == string(v2) || len(id1) == 0 || string(id1) != string(id2) {
		t.Fatal("expected one configuration change with a stable identity")
	}
	name := now.Ss[1].C(c.TypeName)
	if name == nil || name.Id != 1002 || name.Value() != now.Name() {
		t.Fatal("name missing")
	}
	delete(after, 1002)
	if !reflect.DeepEqual(before, after) {
		t.Fatal("changed IIDs")
	}
	if _, rc := name.SetValueRequest("wrong", &http.Request{}); rc == 0 {
		t.Fatal("name should be read only")
	}
	capture(makeTV(false))
	v3, _ := store.Get("version")
	if string(v3) != string(v2) {
		t.Fatal("no more configuration changes expected")
	}
}
