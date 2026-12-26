package main

import (
	"errors"
	"io"
	"net"
	"os"
	"time"
)

// Only the TV's existing private Unix socket. The same send lock orders
// arrows with OK/Back. No background command queue, speculative key or retry.
type arrows struct {
	path    string
	conn    net.Conn
	retryAt time.Time
}

const request = "GET /api/arrows HTTP/1.1\r\nHost: localhost\r\nConnection: Upgrade\r\nUpgrade: alpine-arrows-v1\r\n\r\n"
const handshake = "HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: alpine-arrows-v1\r\n\r\n"

func (a *arrows) close() {
	if a.conn != nil {
		a.conn.Close()
		a.conn = nil
	}
}
func (a *arrows) connect() bool {
	if time.Now().Before(a.retryAt) {
		return false
	}
	a.retryAt = time.Now().Add(time.Second * 4)
	st, err := os.Lstat(a.path)
	if err != nil || st.Mode()&os.ModeSocket == 0 || st.Mode().Perm()&0077 != 0 {
		return false
	}
	c, err := net.DialTimeout("unix", a.path, 100*time.Millisecond)
	if err != nil {
		return false
	}
	c.SetDeadline(time.Now().Add(250 * time.Millisecond))
	if _, err = io.WriteString(c, request); err != nil {
		c.Close()
		return false
	}
	var buf [len(handshake)]byte
	if _, err = io.ReadFull(c, buf[:]); err != nil || string(buf[:]) != handshake {
		c.Close()
		return false
	}
	a.conn = c
	return true
}
func (a *arrows) send(cmd command) (bool, error) {
	if a == nil || cmd.Action != "rcu" {
		return false, nil
	}
	var b [1]byte
	switch cmd.Value {
	case "left":
		b[0] = 'L'
	case "right":
		b[0] = 'R'
	case "up":
		b[0] = 'U'
	case "down":
		b[0] = 'D'
	default:
		return false, nil
	}
	if a.conn == nil && !a.connect() {
		return false, nil
	}
	a.conn.SetDeadline(time.Now().Add(400 * time.Millisecond))
	n, err := a.conn.Write(b[:])
	if err != nil || n != 1 {
		a.close()
		return n != 0, err
	}
	// After writing, replay is safe only on an explicit not-delivered reply.
	if _, err = io.ReadFull(a.conn, b[:]); err != nil {
		a.close()
		return true, err
	}
	switch b[0] {
	case '1':
		return true, nil
	case '0':
		return false, nil
	}
	a.close()
	return true, errors.New("unexpected direction reply")
}
