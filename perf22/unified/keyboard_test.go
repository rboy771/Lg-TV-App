package main

import (
	"context"
	"github.com/traego/go-atv/companion"
	"howett.net/plist"
	"testing"
	"time"
)

func TestKeyboard(t *testing.T) {
	s, e := New()
	if e != nil {
		t.Fatal(e)
	}
	defer s.Close()
	ctx, cancel := context.WithTimeout(context.Background(), 6*time.Second)
	defer cancel()
	creds, _, e := companion.Pair(ctx, s.Addr(), "Keyboard Test", func(context.Context) (string, error) { return PIN, nil })
	if e != nil {
		t.Fatal(e)
	}
	c, e := companion.Dial(ctx, s.Addr(), creds, companion.Identity{})
	if e != nil {
		t.Fatal(e)
	}
	defer c.Close()
	events := make(chan item, 4)
	for _, n := range []string{"_tiStarted", "_tiStopped"} {
		c.Handle(n, func(m item) { events <- m })
	}
	if _, e := c.Request(ctx, "_tiStart", item{}); e != nil {
		t.Fatal(e)
	}
	s.Focus(true)
	read := func() item {
		select {
		case m := <-events:
			return m
		case <-ctx.Done():
			t.Fatal("event timeout")
		}
		return nil
	}
	var a archive
	if _, e = plist.Unmarshal(read()["_tiD"].([]byte), &a); e != nil {
		t.Fatal(e)
	}
	id := a.get("sessionUUID", "NS.uuidbytes").([]byte)
	send := func() {
		b, e := plist.Marshal(archive{item{"textOperations": plist.UID(1)}, []any{"$null", item{"targetSessionUUID": plist.UID(2), "keyboardOutput": plist.UID(3)}, item{"NS.uuidbytes": id}, item{"insertionText": plist.UID(4)}, "Sky"}, 100000, "NSKeyedArchiver"}, plist.BinaryFormat)
		if e != nil {
			t.Fatal(e)
		}
		if e = c.Event("_tiC", item{"_tiD": b}); e != nil {
			t.Fatal(e)
		}
		if _, e = c.Request(ctx, "_tiStart", item{}); e != nil {
			t.Fatal(e)
		}
	}
	text := func() string { s.mu.Lock(); defer s.mu.Unlock(); return s.query }
	send()
	if text() != "Sky" {
		t.Fatal("text missing")
	}
	s.Focus(false)
	read()
	s.Focus(true)
	read()
	send()
	if text() != "" {
		t.Fatal("stale input")
	}
}
func TestNative(t *testing.T) {
	s := &Server{}
	b, _ := plist.Marshal(archive{item{"textOperations": plist.UID(1)}, []any{"$null", item{"keyboardOutput": plist.UID(2)}, item{"insertionText": plist.UID(3)}, "Sky"}, 100000, "NSKeyedArchiver"}, plist.BinaryFormat)
	s.apply(b)
	if s.query != "" {
		t.Fatal("unfocused")
	}
	s.Focus(true)
	s.apply(b)
	if s.query != "Sky" {
		t.Fatal("native")
	}
	s.Focus(false)
	if s.query != "" {
		t.Fatal("retained")
	}
}
