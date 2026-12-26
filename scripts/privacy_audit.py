#!/usr/bin/env python3
"""
Privacy & Open-Source Release Guard for Alpine for LG webOS.

Scans the working tree and git history for:
- Local OS user paths, personal emails, private LAN IPs, real MAC addresses
- Private keys, auth tokens, HomeKit pairing/access files, and compiled artifacts
- Private/personal apps and data that do not belong in the public open-source OS
- Optional custom blocklist terms via PRIVACY_BLOCKLIST env var (comma-separated)
  or a gitignored .privacy-blocklist.txt file (one term per line).

Exit code 0 = clean; Exit code 1 = violations found.
"""

from __future__ import annotations

import os
import re
import subprocess
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent

SKIP_DIRS = {".git", "node_modules", "__pycache__", "build", ".venv"}
VENDORED_PREFIXES = ("family/hap/",)

# Files/paths that must never exist in the working tree or git history
FORBIDDEN_PATH_PATTERNS = [
    re.compile(r"(^|/)cinema(/|$)", re.I),
    re.compile(r"(^|/)iptv(/|$)", re.I),
    re.compile(r"(^|/)atlas-(data|ui)(/|$)", re.I),
    re.compile(r"(^|/)(bulletins|provision-news|bulletin-test)\.js$", re.I),
    re.compile(r"(^|/)(outlets\.json|stations\.js|player-splash\.py)$", re.I),
    re.compile(r"(^|/)(access\.js|kb\.js|client_keys\.sqlite|local-shows\.json|recent\.json)$", re.I),
    re.compile(r"\.(pem|key|p12|pairing|ipk|m3u8?)$", re.I),
]

# Generic content rules (no personal identifiers hardcoded in this public script)
FORBIDDEN_CONTENT_RULES = [
    ("Local Windows user path", re.compile(r"[A-Za-z]:\\Users\\[^\\\s\"']+")),
    ("Local macOS user path", re.compile(r"/Users/[A-Za-z0-9._-]+/")),
    ("Private home LAN IP (192.168.x.x)", re.compile(r"\b192\.168\.\d{1,3}\.\d{1,3}\b")),
    ("Private key block", re.compile(r"-----BEGIN (RSA |EC |OPENSSH |)PRIVATE KEY-----")),
    ("Hardcoded auth header", re.compile(r"\bX-Authentication\s*:\s*[A-Za-z0-9+/=]{12,}")),
    ("Real MAC address", re.compile(r"\b(?!00:00:00:00:00:00)(?:[0-9a-fA-F]{2}:){5}[0-9a-fA-F]{2}\b")),
]

ALLOWLIST_PATTERNS = [
    re.compile(r"THIRD-PARTY-NOTICES\.txt$"),
    re.compile(r"scripts/privacy_audit\.py$"),
    re.compile(r"permanent/lib/telemetry\.js$"),
    re.compile(r"panel-src/assets/(icon|splash)\.svg$"),
]

ALLOWED_GIT_AUTHORS = {
    "rboy771 <172935822+rboy771@users.noreply.github.com>",
}


def load_custom_blocklist() -> list[re.Pattern[str]]:
    terms: list[str] = []
    env_val = os.environ.get("PRIVACY_BLOCKLIST", "").strip()
    if env_val:
        terms.extend(t.strip() for t in env_val.split(",") if t.strip())
    local_file = REPO_ROOT / ".privacy-blocklist.txt"
    if local_file.exists():
        for line in local_file.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if line and not line.startswith("#"):
                terms.append(line)
    return [re.compile(re.escape(t), re.I) for t in terms]


def is_allowlisted(rel_path: str) -> bool:
    norm = rel_path.replace("\\", "/")
    if any(norm.startswith(p) for p in VENDORED_PREFIXES):
        return True
    return any(p.search(norm) for p in ALLOWLIST_PATTERNS)


def check_working_tree(custom_pats: list[re.Pattern[str]]) -> list[str]:
    issues: list[str] = []
    for root, dirs, files in os.walk(REPO_ROOT):
        dirs[:] = [d for d in dirs if d not in SKIP_DIRS]
        for fname in files:
            fpath = Path(root) / fname
            rel = fpath.relative_to(REPO_ROOT).as_posix()
            if rel == ".privacy-blocklist.txt":
                continue

            for pat in FORBIDDEN_PATH_PATTERNS:
                if pat.search(rel):
                    issues.append(f"[FORBIDDEN PATH] {rel}")

            if is_allowlisted(rel):
                continue

            try:
                data = fpath.read_bytes()
            except OSError as e:
                issues.append(f"[READ ERROR] {rel}: {e}")
                continue

            if b"\x00" in data[:4096]:
                continue

            text = data.decode("utf-8", errors="replace")
            for lineno, line in enumerate(text.splitlines(), 1):
                for label, pat in FORBIDDEN_CONTENT_RULES:
                    if pat.search(line):
                        issues.append(f"[{label}] {rel}:{lineno}: {line.strip()[:120]}")
                for cpat in custom_pats:
                    if cpat.search(line):
                        issues.append(f"[BLOCKLIST MATCH] {rel}:{lineno}")
    return issues


def check_git_history(custom_pats: list[re.Pattern[str]]) -> list[str]:
    issues: list[str] = []
    if not (REPO_ROOT / ".git").exists():
        return issues

    res = subprocess.run(
        ["git", "log", "--all", "--format=%h|%an <%ae>|%cn <%ce>|%s"],
        cwd=REPO_ROOT,
        capture_output=True,
        text=True,
        check=False,
    )
    if res.returncode == 0:
        for line in res.stdout.splitlines():
            parts = line.split("|", 3)
            if len(parts) < 4:
                continue
            sha, author, committer, subj = parts
            if author not in ALLOWED_GIT_AUTHORS:
                issues.append(f"[GIT AUTHOR] commit {sha}: {author} ({subj})")
            if committer not in ALLOWED_GIT_AUTHORS:
                issues.append(f"[GIT COMMITTER] commit {sha}: {committer} ({subj})")
            if re.search(r"\b(iptv|cinema|private news)\b", subj, re.I):
                issues.append(f"[GIT COMMIT MSG] commit {sha}: {subj}")
            for cpat in custom_pats:
                if cpat.search(f"{author} {committer} {subj}"):
                    issues.append(f"[GIT BLOCKLIST MATCH] commit {sha}")

    res_files = subprocess.run(
        ["git", "log", "--all", "--pretty=format:", "--name-only"],
        cwd=REPO_ROOT,
        capture_output=True,
        text=True,
        check=False,
    )
    if res_files.returncode == 0:
        seen = set()
        for rel in res_files.stdout.splitlines():
            rel = rel.strip()
            if not rel or rel in seen:
                continue
            seen.add(rel)
            for pat in FORBIDDEN_PATH_PATTERNS:
                if pat.search(rel):
                    issues.append(f"[GIT HISTORY FORBIDDEN FILE] {rel}")
                    break

    return issues


def main() -> int:
    check_history = "--working-tree-only" not in sys.argv
    custom_pats = load_custom_blocklist()
    wt_issues = check_working_tree(custom_pats)
    hist_issues = check_git_history(custom_pats) if check_history else []

    if not wt_issues and not hist_issues:
        scope = "Working tree and git history" if check_history else "Working tree"
        print(f"PASS: {scope} passed privacy & open-source audit.")
        return 0

    if wt_issues:
        print(f"FAIL: {len(wt_issues)} working-tree issue(s) found:")
        for item in wt_issues:
            print(" ", item)
    if hist_issues:
        print(f"FAIL: {len(hist_issues)} git-history issue(s) found:")
        for item in hist_issues:
            print(" ", item)
    return 1


if __name__ == "__main__":
    sys.exit(main())
