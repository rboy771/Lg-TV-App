package main

import (
	"os"
	"testing"
)

func TestWiFiDebounce(t *testing.T) {
	if rebind(1, true) || rebind(9, false) || !rebind(2, true) || !rebind(16, false) {
		t.Fatal("address debounce")
	}
}
func TestRejectControlFile(t *testing.T) {
	path := t.TempDir() + "/fake.sock"
	if err := os.WriteFile(path, []byte("test"), 0600); err != nil {
		t.Fatal(err)
	}
	_, _, _, err := awaitReady("", path, true, func() (stats, error) { t.Fatal("used a regular file"); return stats{}, nil })
	if err == nil {
		t.Fatal("accepted regular file")
	}
}
