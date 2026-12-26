package main

import (
	"net"
	"testing"
)

func TestScope(t *testing.T) {
	_, lan, _ := net.ParseCIDR("10.0.4.0/24")
	for addr, want := range map[string]bool{"10.0.4.7": true, "10.0.5.7": false, "127.0.0.1": false, "::1": false, "203.0.113.9": false, "": false} {
		if permitted(net.ParseIP(addr), lan) != want {
			t.Fatal("incorrect interface eligibility")
		}
	}
}
