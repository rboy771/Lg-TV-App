package hap

import (
	"net"
)

type listener struct {
	*net.TCPListener
}

func (ln *listener) Accept() (con net.Conn, err error) {
	for {
		c, e := ln.AcceptTCP()
		if e != nil {
			return nil, e
		}
		peer := c.RemoteAddr().(*net.TCPAddr).IP
		local := c.LocalAddr().(*net.TCPAddr).IP
		allow := local.IsLoopback() && peer.IsLoopback()
		if local.IsPrivate() && peer.IsPrivate() {
			addrs, _ := net.InterfaceAddrs()
			for _, a := range addrs {
				if nw, ok := a.(*net.IPNet); ok && nw.IP.Equal(local) && nw.Contains(peer) {
					allow = true
					break
				}
			}
		}
		if allow {
			con = c
			break
		}
		c.Close()
	}

	// disable TCP keepalives
	if tcpconn, ok := con.(*net.TCPConn); ok {
		tcpconn.SetKeepAlive(false)
	}

	conn := newConn(con)
	setConn(conn.RemoteAddr().String(), conn)

	return conn, err
}

func (ln *listener) Close() error {
	return ln.TCPListener.Close()
}

func (ln *listener) Addr() net.Addr {
	return ln.TCPListener.Addr()
}
