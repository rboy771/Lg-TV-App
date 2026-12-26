package main

import (
	"io"
	"net"
	"os"
	"path/filepath"
	"testing"
)

func TestArrows(t *testing.T) {
	path := filepath.Join(t.TempDir(), "r.sock")
	ln, e := net.Listen("unix", path)
	if e != nil {
		t.Fatal(e)
	}
	defer ln.Close()
	if e = os.Chmod(path, 0600); e != nil {
		t.Fatal(e)
	}
	a := &arrows{path: path}
	defer a.close()
	go func() {
		c, err := ln.Accept()
		if err != nil {
			return
		}
		defer c.Close()
		var req [len(request)]byte
		if _, err = io.ReadFull(c, req[:]); err != nil || string(req[:]) != request {
			return
		}
		io.WriteString(c, handshake)
		var b [1]byte
		for i, want := range []byte("RRLLUDR") {
			if _, err = io.ReadFull(c, b[:]); err != nil || b[0] != want {
				return
			}
			if i < 5 {
				c.Write([]byte("1"))
			} else if i == 5 {
				c.Write([]byte("0"))
			}
		}
	}()
	for i, k := range []string{"right", "right", "left", "left", "up", "down", "right"} {
		ok, e := a.send(command{"rcu", k})
		if ok != (i != 5) || (e != nil) != (i == 6) {
			t.Fatal(k, ok, e)
		}
	}
	for _, k := range []string{"home", "back", "ok", "bogus"} {
		if ok, _ := a.send(command{"rcu", k}); ok {
			t.Fatal(k)
		}
	}
}
