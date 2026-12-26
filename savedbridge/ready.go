package main

import (
	"errors"
	"os"
	"time"
)

func stopped() bool {
	_, err := os.Lstat("STOP")
	return !os.IsNotExist(err)
}

func rebind(misses int, replacement bool) bool {
	return (replacement && misses >= 2) || misses >= 16
}

// Start alongside the Node backend. Never advertise until the private
// control socket has answered and an eligible network interface is up.
func awaitReady(want, path string, serve bool, read func() (stats, error)) (string, string, stats, error) {
	start := time.Now()
	for {
		if stopped() {
			return "", "", stats{}, errors.New("stopped")
		}
		f, e := os.Lstat(path)
		if e == nil && (f.Mode()&os.ModeSocket == 0 || f.Mode().Perm()&0077 != 0) {
			return "", "", stats{}, errors.New("unsafe control socket")
		}
		if e == nil {
			ip, iface, err := address(want)
			if err == nil {
				st, err := read()
				if err == nil {
					return ip, iface, st, nil
				}
			}
		}
		age := time.Since(start)
		if !serve || age >= 45*time.Second {
			return "", "", stats{}, errors.New("waiting for Wi-Fi or local controls")
		}
		delay := 100 * time.Millisecond
		if age >= 5*time.Second {
			delay = 250 * time.Millisecond
		}
		if age >= 18*time.Second {
			delay = time.Second
		}
		time.Sleep(delay)
	}
}
