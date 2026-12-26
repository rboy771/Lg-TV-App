package main

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"flag"
	"fmt"
	"github.com/brutella/dnssd"
	"math/big"
	"net"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"syscall"
	"time"

	"github.com/brutella/hap"
)

func newPin() (string, error) {
	for {
		n, e := rand.Int(rand.Reader, big.NewInt(100000000))
		if e != nil {
			return "", e
		}
		pin := fmt.Sprintf("%08d", n)
		if !hap.InvalidPins[pin] && pin != "00102003" {
			return pin, nil
		}
	}
}

func address(want string) (string, string, error) {
	ifaces, err := net.Interfaces()
	if err != nil {
		return "", "", err
	}
	var candidates []string
	var device string
	var devices []string
	for _, dev := range ifaces {
		if dev.Name != "eth0" && dev.Name != "wlan0" {
			continue
		}
		if dev.Flags&net.FlagUp == 0 || dev.Flags&net.FlagMulticast == 0 || dev.Flags&net.FlagLoopback != 0 {
			continue
		}
		addrs, _ := dev.Addrs()
		for _, a := range addrs {
			ip, _, e := net.ParseCIDR(a.String())
			if e != nil || ip.To4() == nil || !ip.IsPrivate() || (want != "" && ip.String() != want) {
				continue
			}
			candidates = append(candidates, ip.String())
			device = dev.Name
			devices = append(devices, device)
		}
	}
	if len(candidates) > 1 {
		return candidates[0], devices[0], nil
	}
	if len(candidates) != 1 {
		return "", "", fmt.Errorf("select one private IPv4 with -ip (matching addresses %v). Use your Wi-Fi or Ethernet address", candidates)
	}
	return candidates[0], device, nil
}
func serial(dir string) (string, error) {
	p := filepath.Join(dir, "serial")
	data, err := os.ReadFile(p)
	if os.IsNotExist(err) {
		b := make([]byte, 8)
		if _, e := rand.Read(b); e != nil {
			return "", e
		}
		data = []byte(hex.EncodeToString(b))
		err = os.WriteFile(p, data, 0600)
	}
	if err != nil {
		return "", err
	}
	if len(data) != 16 {
		return "", errors.New("invalid serial in state")
	}
	return string(data), nil
}
func formatPin(pin string) string {
	if len(pin) != 8 {
		return pin
	}
	return pin[:3] + "-" + pin[3:5] + "-" + pin[5:]
}

func run() error {
	check := flag.Bool("check", false, "check the private socket, network and discovery only")
	serve := flag.Bool("serve", false, "start the previously paired TV accessory")
	pair := flag.Bool("pair", false, "open a first-time HomeKit pairing window and exit once paired")
	ip := flag.String("ip", "", "TV IPv4 address")
	flag.Parse()
	modes := 0
	if *check {
		modes++
	}
	if *serve {
		modes++
	}
	if *pair {
		modes++
	}
	if flag.NArg() != 0 || modes != 1 {
		return errors.New("choose exactly one of -check, -serve, or -pair")
	}
	const dir = "state"
	const name = "Living Room LG"
	sock, err := filepath.Abs("remote.sock")
	if err != nil {
		return err
	}
	g := localGlass(8080)
	g.arrows = &arrows{path: sock}
	defer g.arrows.close()
	g.client.Transport.(*http.Transport).DialContext = func(ctx context.Context, network, address string) (net.Conn, error) {
		return (&net.Dialer{}).DialContext(ctx, "unix", sock)
	}
	addr, iface, st, e := awaitReady(*ip, sock, *serve || *pair, g.read)
	if e != nil {
		return fmt.Errorf("Glasshouse stats: %w", e)
	}
	bind := net.JoinHostPort(addr, "51918")
	if *check {
		sn, ce := serial(dir)
		if ce != nil {
			return ce
		}
		testServer, ce := hap.NewServer(hap.NewFsStore(dir), television(name, sn, false, g.send))
		if ce != nil || !testServer.IsPaired() {
			return errors.New("no pairing")
		}
		fmt.Println("Saved pairing verified")
		l, e := net.Listen("tcp4", bind)
		if e != nil {
			return e
		}
		l.Close()
		if _, e = dnssd.NewResponder(); e != nil {
			return e
		}
		fmt.Printf("Glasshouse OK, TV %s, interface %s, port and mDNS ready. No commands sent.\n", addr, iface)
		return nil
	}
	if *pair {
		if err := os.MkdirAll(dir, 0700); err != nil {
			return err
		}
		if err := os.Chmod(dir, 0700); err != nil {
			return err
		}
	}
	info, err := os.Lstat(dir)
	if err != nil || !info.IsDir() || info.Mode().Perm()&0077 != 0 {
		return errors.New("private state directory needed")
	}
	lock, e := os.OpenFile("session.lock", os.O_CREATE|os.O_RDWR, 0600)
	if e != nil {
		return e
	}
	defer lock.Close()
	if e = syscall.Flock(int(lock.Fd()), syscall.LOCK_EX|syscall.LOCK_NB); e != nil {

		return e
	}
	sn, e := serial(dir)
	if e != nil {
		return e
	}
	a := television(name, sn, st.Muted != nil && *st.Muted, g.send)
	if _, err := os.Lstat("relative-only"); os.IsNotExist(err) {
		currentVolume(a, g.read)
	}
	s, e := hap.NewServer(hap.NewFsStore(dir), a)
	if e != nil {
		return e
	}
	s.Addr = bind
	s.Ifaces = []string{iface}
	s.Pin, e = newPin()
	if e != nil {
		return e
	}
	ctx, cancel := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer cancel()
	if _, err = os.Lstat("STOP"); !os.IsNotExist(err) {
		return errors.New("session stopped")
	}
	if *pair {
		if s.IsPaired() {
			fmt.Println("Already paired in state/. Remove state/ first if you want to re-pair.")
			return nil
		}
		fmt.Printf("Pairing mode active for %q on %s (%s)\n", name, addr, iface)
		fmt.Printf("HomeKit Setup Code: %s\n", formatPin(s.Pin))
		fmt.Println("Open Apple Home -> Add Accessory -> More Options -> select the TV and enter this code.")
		go func() {
			tick := time.NewTicker(1 * time.Second)
			defer tick.Stop()
			for {
				select {
				case <-ctx.Done():
					return
				case <-tick.C:
					if stopped() {
						cancel()
						return
					}
					if s.IsPaired() {
						fmt.Println("Pairing saved to state/. Start normal service with -serve.")
						cancel()
						return
					}
				}
			}
		}()
		err = s.ListenAndServe(ctx)
		if errors.Is(err, http.ErrServerClosed) {
			return nil
		}
		return err
	}
	if !s.IsPaired() {
		return errors.New("no existing pairing, refusing to open setup (run with -pair first)")
	}
	go func() {
		tick := time.NewTicker(3 * time.Second)
		defer tick.Stop()
		misses := 0
		nextPairCheck := time.Now().Add(12 * time.Second)
		for {
			select {
			case <-ctx.Done():
				return
			case <-tick.C:
				if stopped() {
					cancel()
					return
				}
				if time.Now().After(nextPairCheck) {
					if !s.IsPaired() {
						cancel()
						return
					}
					nextPairCheck = time.Now().Add(12 * time.Second)
				}
				now, device, err := address(addr)
				if err == nil && now == addr && device == iface {
					if misses > 0 {
						tick.Reset(3 * time.Second)
					}
					misses = 0
					continue
				}
				// Quick Start may briefly remove the same Wi-Fi address.
				// Keep the paired listener through that gap. A replacement
				// address requires a fresh, explicitly scoped listener.
				misses++
				next, dev, err := address(*ip)
				if rebind(misses, err == nil && (next != addr || dev != iface)) {
					cancel()
					return
				}
				tick.Reset(450 * time.Millisecond)
			}
		}
	}()
	err = s.ListenAndServe(ctx)
	if errors.Is(err, http.ErrServerClosed) {
		return nil
	}
	return err
}
func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}
