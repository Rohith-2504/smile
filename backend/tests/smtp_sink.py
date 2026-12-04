"""A tiny fake SMTP server for tests (no real email is ever sent).

    sink = SmtpSink(); sink.start()  → listens on 127.0.0.1:<sink.port>
    sink.messages → [{"from": ..., "to": [...], "data": bytes, "auth": "user"}]
    sink.fail = True → refuses messages (to test failures)
Also runnable as a process for the Playwright tests:  python -m tests.smtp_sink 2526 out.jsonl
"""
from __future__ import annotations

import base64
import json
import socket
import socketserver
import sys
import threading


class _Handler(socketserver.StreamRequestHandler):
    def _send(self, line: str) -> None:
        self.wfile.write((line + "\r\n").encode())

    def handle(self) -> None:
        sink: SmtpSink = self.server.sink  # type: ignore[attr-defined]
        self._send("220 smile-test-smtp ready")
        mail_from, rcpt, user = "", [], ""
        while True:
            raw = self.rfile.readline()
            if not raw:
                return
            line = raw.decode(errors="replace").rstrip("\r\n")
            cmd = line.split(" ", 1)[0].upper()
            if cmd in ("EHLO", "HELO"):
                self.wfile.write(b"250-smile-test-smtp\r\n250-AUTH PLAIN LOGIN\r\n250 SIZE 52428800\r\n")
            elif cmd == "AUTH":
                parts = line.split()
                if len(parts) >= 3 and parts[1].upper() == "PLAIN":
                    creds = base64.b64decode(parts[2]).split(b"\0")
                    user, pw = creds[1].decode(), creds[2].decode()
                elif parts[1].upper() == "LOGIN":
                    self._send("334 VXNlcm5hbWU6")
                    user = base64.b64decode(self.rfile.readline().strip()).decode()
                    self._send("334 UGFzc3dvcmQ6")
                    pw = base64.b64decode(self.rfile.readline().strip()).decode()
                else:
                    pw = ""
                if sink.password is not None and pw != sink.password:
                    self._send("535 5.7.8 Authentication credentials invalid")
                    continue
                self._send("235 2.7.0 Authentication successful")
            elif cmd == "MAIL":
                mail_from, rcpt = line.split(":", 1)[1].strip().strip("<>").split(">")[0], []
                self._send("250 OK")
            elif cmd == "RCPT":
                rcpt.append(line.split(":", 1)[1].strip().strip("<>").split(">")[0])
                self._send("250 OK")
            elif cmd == "DATA":
                if sink.fail:
                    self._send("554 5.0.0 Test sink refuses messages")
                    continue
                self._send("354 End data with <CR><LF>.<CR><LF>")
                chunks = []
                while True:
                    d = self.rfile.readline()
                    if d in (b".\r\n", b".\n", b""):
                        break
                    chunks.append(d[1:] if d.startswith(b"..") else d)
                sink.record({"from": mail_from, "to": rcpt, "data": b"".join(chunks), "auth": user})
                self._send("250 OK queued")
            elif cmd == "NOOP" or cmd == "RSET":
                self._send("250 OK")
            elif cmd == "QUIT":
                self._send("221 Bye")
                return
            else:
                self._send("502 Command not implemented")


class _Server(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True


class SmtpSink:
    def __init__(self, port: int = 0, out_file: str | None = None, password: str | None = None) -> None:
        self.server = _Server(("127.0.0.1", port), _Handler)
        self.server.sink = self  # type: ignore[attr-defined]
        self.port = self.server.server_address[1]
        self.messages: list[dict] = []
        self.fail = False
        self.password = password
        self.out_file = out_file
        self._lock = threading.Lock()

    def record(self, m: dict) -> None:
        with self._lock:
            self.messages.append(m)
            if self.out_file:
                with open(self.out_file, "a", encoding="utf-8") as f:
                    f.write(json.dumps({"from": m["from"], "to": m["to"], "auth": m["auth"], "data": m["data"].decode(errors="replace")}) + "\n")

    def start(self) -> "SmtpSink":
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        return self

    def stop(self) -> None:
        self.server.shutdown()
        self.server.server_close()


def free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


if __name__ == "__main__":  # for the browser tests: a long-running sink that appends each message to a file
    port, out = int(sys.argv[1]), sys.argv[2]
    sink = SmtpSink(port, out_file=out)
    print(f"smtp sink on 127.0.0.1:{port}", flush=True)
    sink.server.serve_forever()
