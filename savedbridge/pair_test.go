package main

import "testing"

func TestFormatPin(t *testing.T) {
	if got := formatPin("12345678"); got != "123-45-678" {
		t.Fatalf("formatPin(12345678) = %q, want 123-45-678", got)
	}
	if got := formatPin("short"); got != "short" {
		t.Fatalf("formatPin(short) = %q, want short", got)
	}
}
