// Wait for the configured Wi-Fi address without polling ip in a boot loop.
// This helper does not transmit packets or change any network settings.
package main

import (
	"fmt"
	"net"
	"os"
	"syscall"
	"time"
)

func permitted(ip net.IP, block *net.IPNet) bool {
	return ip.To4() != nil && ip.IsPrivate() && block.Contains(ip)
}
func current(block *net.IPNet) string {
	i, e := net.InterfaceByName("wlan0")
	if e != nil || i.Flags&net.FlagUp == 0 {
		return ""
	}
	a, _ := i.Addrs()
	for _, v := range a {
		if n, ok := v.(*net.IPNet); ok && permitted(n.IP, block) {
			return n.IP.String()
		}
	}
	return ""
}
func stop() bool {
	for _, path := range []string{"STOP", "../STOP"} {
		if _, err := os.Stat(path); !os.IsNotExist(err) {
			return true
		}
	}
	return false
}
func run(block *net.IPNet, check bool) int {
	fd, e := syscall.Socket(syscall.AF_NETLINK, syscall.SOCK_RAW|syscall.SOCK_CLOEXEC, syscall.NETLINK_ROUTE)
	if e != nil {
		return 1
	}
	defer syscall.Close(fd)
	// Subscribe before the first sample to avoid missing a DHCP lease.
	if syscall.Bind(fd, &syscall.SockaddrNetlink{Family: syscall.AF_NETLINK, Groups: 0x10 | 1}) != nil {
		return 1
	}
	if syscall.SetsockoptTimeval(fd, syscall.SOL_SOCKET, syscall.SO_RCVTIMEO, &syscall.Timeval{Sec: 2}) != nil {
		return 1
	}
	var buf [4096]byte
	end := time.Now().Add(120 * time.Second)
	for !stop() && time.Now().Before(end) {
		if ip := current(block); ip != "" {
			if check {
				fmt.Println("Wi-Fi address and local event subscription verified")
			} else {
				fmt.Println(ip)
			}
			return 0
		}
		if check {
			return 1
		}
		_, _, err := syscall.Recvfrom(fd, buf[:], 0)
		if err != nil && err != syscall.EAGAIN && err != syscall.EINTR && err != syscall.ENOBUFS {
			return 1
		}
	}
	return 1
}
func main() {
	if len(os.Args) < 2 {
		os.Exit(1)
	}
	ip, block, e := net.ParseCIDR(os.Args[1])
	if e != nil || !ip.IsPrivate() || ip.To4() == nil {
		os.Exit(1)
	}
	ones, bits := block.Mask.Size()
	if ones != 24 || bits != 32 {
		os.Exit(1)
	}
	os.Exit(run(block, len(os.Args) == 3 && os.Args[2] == "check"))
}
