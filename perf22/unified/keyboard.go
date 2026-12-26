package main

import (
	"bytes"
	"crypto/rand"
	"howett.net/plist"
	"strings"
)

type item = map[string]any
type archive struct {
	Top      item   `plist:"$top"`
	Objects  []any  `plist:"$objects"`
	Version  int    `plist:"$version"`
	Archiver string `plist:"$archiver"`
}

func (s *Server) field() item {
	if len(s.focus) != 16 {
		return item{"_tiE": false}
	}
	class := func(name string) item { return item{"$classname": name, "$classes": []string{name, "NSObject"}} }
	b, e := plist.Marshal(archive{item{"sessionUUID": plist.UID(1), "documentState": plist.UID(2), "documentTraits": plist.UID(9)}, []any{
		"$null",
		item{"NS.uuidbytes": s.focus, "$class": plist.UID(6)},
		item{"docSt": plist.UID(3), "$class": plist.UID(7)},
		item{"contextBeforeInput": plist.UID(4), "selectedText": plist.UID(5), "contextAfterInput": plist.UID(5), "$class": plist.UID(8)},
		s.query, "", class("NSUUID"), class("RTIDocumentState"), class("TIDocumentState"),
		item{"$class": plist.UID(10), "title": plist.UID(11), "prompt": plist.UID(11), "appName": plist.UID(12), "appId": plist.UID(13), "bundleId": plist.UID(13), "textInputTraits": plist.UID(14)},
		class("RTIDocumentTraits"), "Search Alpine", "Alpine", "com.roomremote.alpine", item{"$class": plist.UID(15), "returnKeyType": 6}, class("TITextInputTraits"),
	}, 100000, "NSKeyedArchiver"}, plist.BinaryFormat)
	if e != nil {
		return item{}
	}
	return item{"_tiE": true, "_tiD": b, "_tiV": 1}
}
func (a *archive) get(keys ...string) any {
	var v any = a.Top
	for _, key := range keys {
		m, _ := v.(item)
		v = m[key]
		if i, ok := v.(plist.UID); ok {
			if uint64(i) >= uint64(len(a.Objects)) {
				return nil
			}
			v = a.Objects[i]
		}
	}
	return v
}
func (s *Server) apply(b []byte) {
	if len(b) < 8 || len(b) > 32768 || string(b[:8]) != "bplist00" {
		return
	}
	var a archive
	if _, e := plist.Unmarshal(b, &a); e != nil {
		return
	}
	id, _ := a.get("textOperations", "targetSessionUUID", "NS.uuidbytes").([]byte)
	if len(s.focus) != 16 || (a.get("textOperations", "targetSessionUUID") != nil && (len(id) != 16 || !bytes.Equal(id, s.focus))) {
		return
	}
	q := s.query
	if text, ok := a.get("textOperations", "textToAssert").(string); ok && text == "" {
		q = ""
	}
	if text, ok := a.get("textOperations", "keyboardOutput", "insertionText").(string); ok {
		if text == "\b" || text == "\x7f" {
			q = pop(q)
		} else {
			q += text
		}
	}
	if d, ok := a.get("textOperations", "keyboardOutput", "deletionCount").(uint64); ok && d <= 64 {
		for ; d > 0; d-- {
			q = pop(q)
		}
	}
	if strings.ContainsAny(q, "\r\n\x00") || len([]rune(q)) > 64 {
		return
	}
	if q != s.query {
		s.query = q
		s.rev++
	}
}
func (s *Server) Focus(on bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if on == (s.focus != nil) {
		return
	}
	name := "_tiStopped"
	s.focus = nil
	s.query = ""
	if on {
		s.focus = make([]byte, 16)
		rand.Read(s.focus)
		name = "_tiStarted"
	}
	for c := range s.conns {
		if c.keyboard {
			c.sendEvent(name, s.field())
		}
	}
}

func pop(s string) string {
	v := []rune(s)
	if len(v) == 0 {
		return ""
	}
	return string(v[:len(v)-1])
}
