package main

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"

	"fmt"

	"math/big"
	"net"
	"net/http"
	"os"

	"path/filepath"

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
func glassSocket() *glass {
	sock, _ := filepath.Abs("remote.sock")
	g := localGlass(8080)
	g.client.Transport.(*http.Transport).DialContext = func(ctx context.Context, network, address string) (net.Conn, error) {
		return (&net.Dialer{}).DialContext(ctx, "unix", sock)
	}
	return g
}
