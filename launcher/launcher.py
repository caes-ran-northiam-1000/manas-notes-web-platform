#!/usr/bin/env python3
"""Desktop launcher for the notes PWA: AI keys (.env) + backend/frontend processes."""

from __future__ import annotations

import json
import os
import shutil
import signal
import subprocess
import sys
import threading
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "vendor"))

from PySide6.QtCore import QTimer, QUrl, Signal
from PySide6.QtGui import QDesktopServices
from PySide6.QtWidgets import (
    QFormLayout,
    QGroupBox,
    QHBoxLayout,
    QLabel,
    QLineEdit,
    QPlainTextEdit,
    QPushButton,
    QScrollArea,
    QVBoxLayout,
    QWidget,
)

from meis_shell_v4 import run_widget

ENV_PATH = ROOT / ".env"
KEYRING_SERVICE = "manas-notes-2026"
try:
    import keyring  # type: ignore
except Exception:  # keyring not installed — fall back to .env
    keyring = None  # type: ignore
BACKEND_PORT = 8787
FRONTEND_PORTS = [5180, 5181, 5182, 5183]
ENV_KEYS = [
    ("OPENAI_API_KEY", "OpenAI API key", True),
    ("ANTHROPIC_API_KEY", "Anthropic API key", True),
    ("GEMINI_API_KEY", "Gemini API key", True),
    ("OPENAI_MODELS", "OpenAI models", False),
    ("ANTHROPIC_MODELS", "Claude models", False),
    ("GEMINI_MODELS", "Gemini models", False),
    ("OLLAMA_HOST", "Ollama host", False),
    ("OLLAMA_MODELS", "Ollama models", False),
    ("NOTES_DIR", "Notes folder", False),
]
SECRET_KEYS = {key for key, _label, secret in ENV_KEYS if secret}


def parse_env(text: str) -> dict[str, str]:
    env: dict[str, str] = {}
    for line in text.splitlines():
        trimmed = line.strip()
        if not trimmed or trimmed.startswith("#") or "=" not in trimmed:
            continue
        key, value = trimmed.split("=", 1)
        value = value.strip()
        if len(value) >= 2 and value[0] == value[-1] and value[0] in {"'", '"'}:
            value = value[1:-1]
        env[key.strip()] = value
    return env


def read_env_file() -> str:
    try:
        return ENV_PATH.read_text()
    except OSError:
        return ""


def secret_get(key: str) -> str:
    """Read a secret: OS keychain first, .env fallback."""
    if keyring is not None:
        try:
            value = keyring.get_password(KEYRING_SERVICE, key)
            if value:
                return value
        except Exception:
            pass
    return parse_env(read_env_file()).get(key, "")


def secret_set(key: str, value: str) -> bool:
    if keyring is None:
        return False
    try:
        keyring.set_password(KEYRING_SERVICE, key, value)
        return True
    except Exception:
        return False


def secret_delete(key: str) -> None:
    if keyring is None:
        return
    try:
        keyring.delete_password(KEYRING_SERVICE, key)
    except Exception:
        pass


def env_configured() -> dict[str, bool]:
    env = parse_env(read_env_file())
    out = {}
    for key, _label, secret in ENV_KEYS:
        out[key] = bool(secret_get(key)) if secret else bool(env.get(key))
    return out


def update_env_file(updates: dict[str, str | None]) -> None:
    lines = read_env_file().splitlines()
    known = {key for key, _label, _secret in ENV_KEYS}
    seen = set()
    out: list[str] = []
    for line in lines:
        stripped = line.strip()
        if stripped and not stripped.startswith("#") and "=" in stripped:
            key = stripped.split("=", 1)[0].strip()
            if key in known:
                seen.add(key)
                if key in updates:
                    value = updates[key]
                    # Secrets live in the OS keychain, not plain .env.
                    if key in SECRET_KEYS:
                        if value:
                            secret_set(key, value)
                        else:
                            secret_delete(key)
                        continue
                    if value:
                        safe = f'"{value}"' if any(ch in value for ch in " #") else value
                        out.append(f"{key}={safe}")
                    continue
        out.append(line)
    for key, _label, secret in ENV_KEYS:
        if key in updates and key not in seen and updates[key]:
            value = updates[key]
            if key in SECRET_KEYS:
                secret_set(key, value)
                continue
            safe = f'"{value}"' if any(ch in value for ch in " #") else value
            out.append(f"{key}={safe}")
    # Scrub legacy plaintext secrets from .env once they're in the keychain.
    if keyring is not None:
        scrubbed: list[str] = []
        for line in out:
            stripped = line.strip()
            if stripped and not stripped.startswith("#") and "=" in stripped:
                k = stripped.split("=", 1)[0].strip()
                if k in SECRET_KEYS and secret_get(k):
                    continue
            scrubbed.append(line)
        out = scrubbed
    ENV_PATH.write_text("\n".join(out).rstrip() + "\n")
    try:
        ENV_PATH.chmod(0o600)
    except OSError:
        pass


def http_text(url: str, timeout: float = 0.8) -> str:
    with urllib.request.urlopen(url, timeout=timeout) as res:
        return res.read().decode("utf-8", "replace")


def check_backend() -> dict:
    try:
        body = http_text(f"http://localhost:{BACKEND_PORT}/api/health", 0.8)
        ok = '"ok":true' in body.replace(" ", "")
        return {"running": ok, "port": BACKEND_PORT, "url": f"http://localhost:{BACKEND_PORT}"}
    except Exception:
        return {"running": False, "port": BACKEND_PORT, "url": f"http://localhost:{BACKEND_PORT}"}


def check_frontend() -> dict:
    for port in FRONTEND_PORTS:
        try:
            body = http_text(f"http://localhost:{port}/", 0.6)
            if 'id="root"' in body:
                return {"running": True, "port": port, "url": f"http://localhost:{port}"}
        except Exception:
            continue
    return {"running": False, "port": None, "url": f"http://localhost:{FRONTEND_PORTS[0]}"}


def port_pids(port: int) -> list[int]:
    """PIDs listening on `port` — cross-platform (lsof / psutil / netstat)."""
    # 1) psutil (preferred, works everywhere psutil is installed)
    try:
        import psutil  # type: ignore

        pids = []
        for conn in psutil.net_connections(kind="inet"):
            if conn.laddr and conn.laddr.port == port and conn.pid:
                pids.append(conn.pid)
        if pids:
            return sorted(set(pids))
    except Exception:
        pass
    # 2) lsof (macOS/Linux)
    if shutil.which("lsof"):
        try:
            out = subprocess.check_output(["lsof", "-ti", f":{port}"], text=True)
            return [int(x) for x in out.split() if x.isdigit()]
        except Exception:
            pass
    # 3) netstat (Windows fallback)
    if shutil.which("netstat"):
        try:
            out = subprocess.check_output(["netstat", "-ano"], text=True)
            pids = []
            for line in out.splitlines():
                parts = line.split()
                if len(parts) >= 5 and f":{port}" in parts[1] and parts[0].upper().startswith("TCP"):
                    if parts[-1].isdigit():
                        pids.append(int(parts[-1]))
            return sorted(set(pids))
        except Exception:
            pass
    return []


class LauncherWidget(QWidget):
    log_line = Signal(str)
    status_ready = Signal(dict)

    def __init__(self, ui=None) -> None:
        super().__init__()
        self.ui = ui
        self.sp = ui.s if ui is not None else (lambda value: int(value))
        self.colors = ui.colors if ui is not None else {}
        self.procs: dict[str, subprocess.Popen[str] | None] = {"backend": None, "frontend": None}
        self.status = {"backend": check_backend(), "frontend": check_frontend()}
        self._status_running = False
        self.fields: dict[str, QLineEdit] = {}
        self._build()
        self.refresh_env()
        self.refresh_status()
        self.timer = QTimer(self)
        self.timer.timeout.connect(self.refresh_status)
        self.timer.start(3000)

    def _build(self) -> None:
        sp = self.sp
        self.setMinimumSize(sp(720), sp(520))

        outer = QVBoxLayout(self)
        outer.setContentsMargins(0, 0, 0, 0)
        outer.setSpacing(0)

        scroll = QScrollArea()
        scroll.setWidgetResizable(True)
        scroll.setFrameShape(QScrollArea.Shape.NoFrame)
        content = QWidget()
        root = QVBoxLayout(content)
        root.setContentsMargins(sp(18), sp(16), sp(18), sp(20))
        root.setSpacing(sp(14))

        title = QLabel("Manas Notes 2026 Launcher")
        title.setStyleSheet(f"font-size:{sp(20)}px; font-weight:800;")
        sub = QLabel("Manage AI keys and launch the local backend + frontend.")
        sub.setStyleSheet(f"color:{self.colors.get('muted', '#8b93a7')}; font-size:{sp(12)}px;")
        root.addWidget(title)
        root.addWidget(sub)

        def card(title_text: str) -> QGroupBox:
            box = QGroupBox(title_text)
            box.setObjectName("launcherCard")
            return box

        services = card("Services")
        form = QFormLayout(services)
        form.setSpacing(sp(8))
        self.backend_label = QLabel("checking…")
        self.frontend_label = QLabel("checking…")
        self.backend_url = QLabel(self.status["backend"]["url"])
        self.frontend_url = QLabel(self.status["frontend"]["url"])
        form.addRow("Backend API", self.backend_label)
        form.addRow("", self.backend_url)
        form.addRow("Frontend PWA", self.frontend_label)
        form.addRow("", self.frontend_url)
        btns = QHBoxLayout()
        btns.setSpacing(sp(8))
        launch_open = QPushButton("Launch & open")
        launch_open.setObjectName("Primary")
        launch_open.clicked.connect(self.launch_and_open)
        stop = QPushButton("Stop")
        stop.clicked.connect(lambda: self.stop("both"))
        btns.addWidget(launch_open)
        btns.addWidget(stop)
        btns.addStretch(1)
        form.addRow(btns)
        root.addWidget(services)

        creds = card("AI credentials")
        cred_form = QFormLayout(creds)
        cred_form.setSpacing(sp(8))
        for key, label, secret in ENV_KEYS:
            edit = QLineEdit()
            edit.setMinimumHeight(sp(34))
            edit.setPlaceholderText("not set")
            if secret:
                edit.setEchoMode(QLineEdit.EchoMode.Password)
            self.fields[key] = edit
            cred_form.addRow(label, edit)
        save_row = QHBoxLayout()
        save_row.setSpacing(sp(8))
        save = QPushButton("Save keys")
        save.clicked.connect(self.save_env)
        clear = QPushButton("Clear saved keys")
        clear.clicked.connect(self.clear_env)
        self.env_msg = QLabel("")
        save_row.addWidget(save)
        save_row.addWidget(clear)
        save_row.addWidget(self.env_msg)
        save_row.addStretch(1)
        cred_form.addRow(save_row)
        root.addWidget(creds)

        logs = card("Launcher log")
        logs.setMinimumHeight(sp(180))
        lay = QVBoxLayout(logs)
        lay.setSpacing(sp(8))
        self.log = QPlainTextEdit()
        self.log.setReadOnly(True)
        self.log.setMaximumBlockCount(500)
        lay.addWidget(self.log)
        root.addWidget(logs)
        root.addStretch(1)

        scroll.setWidget(content)
        outer.addWidget(scroll)

        self.log_line.connect(self._append_log)
        self.status_ready.connect(self._apply_status)

    def _append_log(self, line: str) -> None:
        self.log.appendPlainText(line)

    def _emit(self, line: str) -> None:
        self.log_line.emit(line)

    def refresh_env(self) -> None:
        configured = env_configured()
        env = parse_env(read_env_file())
        for key, _label, secret in ENV_KEYS:
            edit = self.fields[key]
            if not edit.hasFocus():
                edit.clear()
            edit.setPlaceholderText("saved" if configured.get(key) else "not set")
            if not secret and configured.get(key):
                edit.setToolTip(env.get(key, ""))
            else:
                edit.setToolTip("")

    def save_env(self) -> None:
        updates: dict[str, str | None] = {}
        for key, _label, _secret in ENV_KEYS:
            value = self.fields[key].text().strip()
            if value:
                updates[key] = value
        if not updates:
            self.env_msg.setText("nothing to save")
            return
        update_env_file(updates)
        self.env_msg.setText("saved")
        self.refresh_env()
        self._emit("Saved AI environment variables to .env")

    def clear_env(self) -> None:
        update_env_file({key: None for key, _label, _secret in ENV_KEYS})
        self.env_msg.setText("cleared")
        self.refresh_env()
        self._emit("Cleared saved AI environment variables")

    def refresh_status(self) -> None:
        if self._status_running:
            return
        self._status_running = True
        threading.Thread(target=self._status_worker, daemon=True).start()

    def _status_worker(self) -> None:
        backend = check_backend()
        frontend = check_frontend()
        backend["managed"] = self._proc_running("backend")
        backend["pid"] = self.procs["backend"].pid if backend["managed"] else None
        frontend["managed"] = self._proc_running("frontend")
        frontend["pid"] = self.procs["frontend"].pid if frontend["managed"] else None
        self.status_ready.emit({"backend": backend, "frontend": frontend})

    def _proc_running(self, key: str) -> bool:
        proc = self.procs.get(key)
        return bool(proc and proc.poll() is None)

    def _apply_status(self, status: dict) -> None:
        self.status = status
        self._status_running = False
        b = status["backend"]
        f = status["frontend"]
        self.backend_label.setText(("running" if b["running"] else "stopped") + (" · managed" if b.get("managed") else ""))
        self.frontend_label.setText(("running" if f["running"] else "stopped") + (" · managed" if f.get("managed") else ""))
        self.backend_url.setText(b["url"])
        self.frontend_url.setText(f["url"])

    def _spawn(self, key: str, cmd: list[str]) -> None:
        # Inject keychain secrets into the child env — the server reads
        # process.env first, so these win over any plaintext .env leftovers.
        env = dict(os.environ)
        if keyring is not None:
            for k in SECRET_KEYS:
                try:
                    v = keyring.get_password(KEYRING_SERVICE, k)
                    if v:
                        env[k] = v
                except Exception:
                    pass
        proc = subprocess.Popen(
            cmd,
            cwd=ROOT,
            env=env,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            bufsize=1,
            start_new_session=True,
        )
        self.procs[key] = proc
        threading.Thread(target=self._read_proc, args=(key, proc), daemon=True).start()
        self._emit(f"[{key}] started pid {proc.pid}")

    def _read_proc(self, key: str, proc: subprocess.Popen[str]) -> None:
        assert proc.stdout is not None
        for line in proc.stdout:
            self._emit(f"[{key}] {line.rstrip()}")
        code = proc.poll()
        self._emit(f"[{key}] exited {code}")
        if self.procs.get(key) is proc:
            self.procs[key] = None

    def start(self, target: str) -> None:
        if target in {"backend", "both"} and not self.status["backend"]["running"]:
            node = shutil.which("node") or "node"
            self._spawn("backend", [node, "server/index.mjs"])
        if target in {"frontend", "both"} and not self.status["frontend"]["running"]:
            npm = shutil.which("npm") or "npm"
            self._spawn("frontend", [npm, "run", "dev", "--", "--host", "127.0.0.1", "--port", "5180", "--strictPort"])
        self.refresh_status()

    def launch_and_open(self) -> None:
        self.start("both")
        if self.status["frontend"]["running"]:
            self._open_frontend()
        else:
            QTimer.singleShot(2500, self._open_frontend)

    def _open_frontend(self) -> None:
        QDesktopServices.openUrl(QUrl(f"http://localhost:{FRONTEND_PORTS[0]}"))

    def _kill_proc(self, key: str) -> bool:
        proc = self.procs.get(key)
        if not proc or proc.poll() is not None:
            return False
        try:
            os.killpg(proc.pid, signal.SIGTERM)
        except Exception:
            try:
                proc.terminate()
            except Exception:
                pass
        self._emit(f"[{key}] stop requested")
        return True

    def _kill_port(self, port: int | None) -> bool:
        if not port:
            return False
        killed = False
        for pid in port_pids(port):
            try:
                os.kill(pid, signal.SIGTERM)
                killed = True
            except Exception:
                pass
        return killed

    def stop(self, target: str) -> None:
        if target in {"backend", "both"}:
            if not self._kill_proc("backend"):
                self._kill_port(BACKEND_PORT)
        if target in {"frontend", "both"}:
            port = self.status["frontend"].get("port")
            if not self._kill_proc("frontend"):
                self._kill_port(port)
        self.refresh_status()


def main() -> int:
    return run_widget(lambda shell: LauncherWidget(shell.ui), app_name="Manas Notes 2026", org="ManasNotes2026")


if __name__ == "__main__":
    raise SystemExit(main())
