// Linux/ARM one-shot DNS-SD browse on the paired home LAN. No responses
// are read or stored. Multicast loopback lets the TV responder see it too.
package main

import (
	"fmt"
	"net"
	"os"
	"strings"
	"syscall"
	"time"
)

func browse() error {
	raw, err := os.ReadFile("combined/network")
	if err != nil {
		return err
	}
	_, network, err := net.ParseCIDR(strings.TrimSpace(string(raw)))
	if err != nil {
		return err
	}
	var addr [4]byte
	ips, e := net.InterfaceAddrs()
	if e != nil {
		return e
	}
	for _, i := range ips {
		n, ok := i.(*net.IPNet)
		if !ok {
			continue
		}
		v := n.IP.To4()
		if v != nil && v.IsPrivate() && network.Contains(v) {
			copy(addr[:], v)
			break
		}
	}
	if addr[0] == 0 {
		return fmt.Errorf("home network not ready")
	}
	fd, e := syscall.Socket(syscall.AF_INET, syscall.SOCK_DGRAM|syscall.SOCK_CLOEXEC|syscall.SOCK_NONBLOCK, 0)
	if e != nil {
		return e
	}
	defer syscall.Close(fd)
	if e = syscall.SetsockoptInt(fd, syscall.SOL_SOCKET, syscall.SO_REUSEADDR, 1); e != nil {
		return e
	}
	group := &syscall.SockaddrInet4{Port: 5353, Addr: [4]byte{224, 0, 0, 251}}
	if e = syscall.Bind(fd, group); e != nil {
		return e
	}
	if e = syscall.SetsockoptInet4Addr(fd, syscall.IPPROTO_IP, syscall.IP_MULTICAST_IF, addr); e != nil {
		return e
	}
	if e = syscall.SetsockoptInt(fd, syscall.IPPROTO_IP, syscall.IP_MULTICAST_TTL, 255); e != nil {
		return e
	}
	if e = syscall.SetsockoptInt(fd, syscall.IPPROTO_IP, syscall.IP_MULTICAST_LOOP, 1); e != nil {
		return e
	}
	packet := []byte("\x00\x00\x00\x00\x00\x01\x00\x00\x00\x00\x00\x00\x04_hap\x04_tcp\x05local\x00\x00\x0c\x00\x01")
	if e = syscall.Sendto(fd, packet, 0, group); e != nil {
		return e
	}
	// Alpine Remote uses Companion, separately from HomeKit.
	copyQ := append([]byte{}, packet[:12]...)
	copyQ = append(copyQ, byte(len("_companion-link")))
	copyQ = append(copyQ, "_companion-link"...)
	copyQ = append(copyQ, packet[17:]...)
	return syscall.Sendto(fd, copyQ, 0, group)
}
func main() {
	var err error
	for n := 0; n < 4; n++ {
		if n > 0 {
			time.Sleep(350 * time.Millisecond)
		}
		if err = browse(); err == nil {
			fmt.Println("HomeKit and Alpine Remote discovery sent")
			return
		}
	}
	fmt.Fprintln(os.Stderr, err)
	os.Exit(1)
}
