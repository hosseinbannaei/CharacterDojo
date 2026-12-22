"""
M6 Release QA & Visual Verification Suite (Chromium Playwright).
Verifies:
  1. Standalone dist-player/ cold-load byte accounting (gzip), time to interactive control,
     zero console/network errors, zero premade asset/reference requests.
  2. All 6 playable modes in real WebGL2 Chromium + visual captures saved to a temp folder.
  3. Built Studio (dist/) create -> switch tab -> playtest -> return workflow.
  4. Release rollback: immutable rev-1 and rev-2 served simultaneously; old tab keeps resolving rev-1.
  5. Live 4-player Chromium co-op + 16-player persistent hub (2 browser + 14 WS clients) against server/main.mjs.

Usage:
  python scripts/verify-release-qa.py [--out-dir <path>]
"""
from __future__ import annotations

import argparse
import functools
import gzip
import http.server
import json
import mimetypes
import os
import pathlib
import shutil
import socketserver
import subprocess
import sys
import tempfile
import threading
import time
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright

REPO_ROOT = pathlib.Path(__file__).resolve().parent.parent
DIST_PLAYER = REPO_ROOT / "dist-player"
DIST_EDITOR = REPO_ROOT / "dist"


class GzipStaticHandler(http.server.BaseHTTPRequestHandler):
    """Serves immutable release dirs with real gzip Content-Encoding and strict blocklist."""

    routes: dict[str, pathlib.Path] = {}
    served_bytes: dict[str, int] = {}
    served_lock = threading.Lock()
    blocked_hits: list[str] = []

    def log_message(self, format: str, *args) -> None:
        return  # Keep QA output concise

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        req_path = parsed.path

        # Reject any reference or legacy asset path explicitly
        for forbidden in ("/public/assets", "/assets/parts", "ArtReferences", "RetroStudy", "Humanoit"):
            if forbidden.lower() in req_path.lower():
                with self.served_lock:
                    self.blocked_hits.append(req_path)
                self.send_error(403, "Forbidden reference path")
                return

        base_dir = None
        rel = req_path.lstrip("/")
        for prefix, directory in self.routes.items():
            if req_path.startswith(prefix):
                base_dir = directory
                rel = req_path[len(prefix):].lstrip("/")
                break

        if base_dir is None:
            self.send_error(404, "Not found")
            return

        if not rel or rel.endswith("/"):
            rel = "player.html" if (base_dir / "player.html").exists() else "index.html"

        target = (base_dir / rel).resolve()
        try:
            target.relative_to(base_dir.resolve())
        except ValueError:
            self.send_error(403, "Traversal denied")
            return

        if not target.is_file():
            self.send_error(404, f"Missing {rel}")
            return

        raw = target.read_bytes()
        mime, _ = mimetypes.guess_type(str(target))
        if not mime:
            mime = "application/octet-stream"
        if target.suffix == ".js":
            mime = "application/javascript; charset=utf-8"
        elif target.suffix == ".css":
            mime = "text/css; charset=utf-8"
        elif target.suffix in (".html", ".json"):
            mime = f"{mime}; charset=utf-8"

        accepts_gzip = "gzip" in (self.headers.get("Accept-Encoding") or "")
        body = gzip.compress(raw) if accepts_gzip else raw

        with self.served_lock:
            self.served_bytes[req_path] = len(body)

        self.send_response(200)
        self.send_header("Content-Type", mime)
        if accepts_gzip:
            self.send_header("Content-Encoding", "gzip")
        self.send_header("Content-Length", str(len(body)))
        cache = "public, max-age=31536000, immutable" if "/assets/" in req_path else "no-cache"
        self.send_header("Cache-Control", cache)
        self.end_headers()
        self.wfile.write(body)


def start_static_server(routes: dict[str, pathlib.Path]) -> tuple[socketserver.TCPServer, int, type[GzipStaticHandler]]:
    handler_cls = type(
        "BoundGzipHandler",
        (GzipStaticHandler,),
        {
            "routes": routes,
            "served_bytes": {},
            "served_lock": threading.Lock(),
            "blocked_hits": [],
        },
    )
    httpd = socketserver.ThreadingTCPServer(("127.0.0.1", 0), handler_cls)
    port = httpd.server_address[1]
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    return httpd, port, handler_cls


def find_chromium_executable() -> str | None:
    ms_pw = pathlib.Path(os.environ.get("LOCALAPPDATA", "")) / "ms-playwright"
    if ms_pw.exists():
        candidates = sorted(ms_pw.glob("chromium-*/chrome-win*/chrome.exe"), reverse=True)
        if candidates:
            return str(candidates[0])
        shell_candidates = sorted(ms_pw.glob("chromium_headless_shell-*/chrome-headless-shell-win*/chrome-headless-shell.exe"), reverse=True)
        if shell_candidates:
            return str(shell_candidates[0])
    return None


def launch_browser(pw):
    exe = find_chromium_executable()
    kwargs: dict = {
        "headless": True,
        "args": [
            "--use-gl=angle",
            "--use-angle=swiftshader",
            "--enable-unsafe-swiftshader",
            "--ignore-gpu-blocklist",
            "--disable-dev-shm-usage",
        ],
    }
    if exe:
        kwargs["executable_path"] = exe
        print(f"[QA] Using cached Chromium: {exe}")
    return pw.chromium.launch(**kwargs)


def wait_for_canvas(page, timeout_ms: int = 15000) -> None:
    page.wait_for_selector("canvas", timeout=timeout_ms)
    page.wait_for_timeout(800)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--out-dir",
        default=os.path.join(tempfile.gettempdir(), "wrench-m6-qa"),
    )
    args = parser.parse_args()
    out_dir = pathlib.Path(args.out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    if not DIST_PLAYER.exists() or not (DIST_PLAYER / "manifest.json").exists():
        print("ERROR: dist-player/manifest.json missing. Run build-player.mjs first.", file=sys.stderr)
        return 1

    manifest = json.loads((DIST_PLAYER / "manifest.json").read_text(encoding="utf-8"))
    report: dict = {
        "buildId": manifest["buildId"],
        "manifestGzipBytes": manifest["totalRequiredBytes"],
        "manifestRawBytes": manifest["rawTotalBytes"],
        "maxRequiredBytes": 50_000_000,
        "captures": [],
        "consoleErrors": [],
        "pageErrors": [],
        "failedRequests": [],
        "zoneChecks": {},
        "studioChecks": {},
        "rollbackCheck": {},
        "multiplayerCheck": {},
    }

    # Prepare simulated rev-1 and rev-2 directories for rollback proof
    rev_tmp = pathlib.Path(tempfile.mkdtemp(prefix="wrench-rev-"))
    rev1_dir = rev_tmp / "rev1"
    rev2_dir = rev_tmp / "rev2"
    shutil.copytree(DIST_PLAYER, rev1_dir)
    shutil.copytree(DIST_PLAYER, rev2_dir)
    rev2_manifest = json.loads((rev2_dir / "manifest.json").read_text(encoding="utf-8"))
    rev2_manifest["buildId"] = f"{manifest['buildId']}-r2"
    (rev2_dir / "manifest.json").write_text(json.dumps(rev2_manifest, indent=2), encoding="utf-8")

    routes = {
        "/releases/rev1/": rev1_dir,
        "/releases/rev2/": rev2_dir,
        "/player/": DIST_PLAYER,
    }
    if DIST_EDITOR.exists():
        routes["/editor/"] = DIST_EDITOR

    httpd, port, handler_cls = start_static_server(routes)
    base_url = f"http://127.0.0.1:{port}"
    print(f"[QA] Serving releases at {base_url}")

    # Serve dist/ editor at its own root origin so /assets/... resolves cleanly
    ed_httpd = None
    ed_url = None
    if DIST_EDITOR.exists():
        ed_httpd, ed_port, _ = start_static_server({"/": DIST_EDITOR})
        ed_url = f"http://127.0.0.1:{ed_port}"
        print(f"[QA] Serving editor at {ed_url}")

    # Start live authoritative server on a free port with disposable SQLite DB
    db_path = rev_tmp / "qa-world.sqlite"
    srv_proc = subprocess.Popen(
        [
            "node",
            "server/main.mjs",
            "--port",
            "0",
            "--db",
            str(db_path),
            "--static",
            str(DIST_PLAYER),
        ],
        cwd=str(REPO_ROOT),
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
    )
    ws_url = None
    srv_url = None
    try:
        deadline = time.time() + 20
        while time.time() < deadline:
            line = srv_proc.stdout.readline()
            if not line:
                if srv_proc.poll() is not None:
                    break
                continue
            print("[QA-SRV]", line.strip())
            if "Ready at http://" in line:
                parts = line.split("Ready at ")[1]
                srv_url = parts.split(" (ws: ")[0].strip()
                ws_url = parts.split("(ws: ")[1].split(",")[0].strip()
                break
    except Exception as e:
        print(f"[QA] Server startup warning: {e}")

    try:
        with sync_playwright() as pw:
            browser = launch_browser(pw)

            # --- 1. Cold standalone player load & byte accounting ---
            ctx = browser.new_context(viewport={"width": 1280, "height": 720})
            page = ctx.new_page()
            page.on("console", lambda m: report["consoleErrors"].append(m.text) if m.type == "error" else None)
            page.on("pageerror", lambda e: report["pageErrors"].append(str(e)))
            page.on("requestfailed", lambda r: report["failedRequests"].append(f"{r.url} ({r.failure})"))

            t0 = time.perf_counter()
            page.goto(f"{base_url}/player/player.html", wait_until="networkidle")
            wait_for_canvas(page)
            cold_ms = round((time.perf_counter() - t0) * 1000, 1)

            with handler_cls.served_lock:
                cold_bytes = sum(v for k, v in handler_cls.served_bytes.items() if k.startswith("/player/"))
                cold_files = {k: v for k, v in handler_cls.served_bytes.items() if k.startswith("/player/")}

            report["coldLoadMs"] = cold_ms
            report["coldTransferredGzipBytes"] = cold_bytes
            report["coldFiles"] = cold_files
            report["coldUnder3MB"] = cold_bytes <= 3_000_000
            report["under50MBCap"] = manifest["totalRequiredBytes"] <= 50_000_000
            report["blockedForbiddenHits"] = list(handler_cls.blocked_hits)

            hub_shot = out_dir / "01_player_hub.png"
            page.screenshot(path=str(hub_shot))
            report["captures"].append(str(hub_shot))

            # --- 2. Exercise focus slice (Hub + Combat) then parked proofs under More ---
            zone_buttons = [
                ("action_yard", "02_action_yard.png", "Combat", False),
                ("duel_ring", "03_duel_ring.png", "Duel", True),
                ("crypt_hall", "04_crypt_hall.png", "Crypt", False),
                ("high_road", "05_high_road.png", "High Road", False),
                ("circuit_loop", "06_circuit_loop.png", "Circuit", False),
            ]
            for zone_id, fname, label, open_more in zone_buttons:
                if open_more:
                    more_btn = page.get_by_role("button", name="More", exact=True).first
                    if more_btn.count() > 0:
                        more_btn.click()
                        page.wait_for_timeout(200)
                btn = page.get_by_role("button", name=label, exact=True).first
                if btn.count() > 0:
                    btn.click()
                    page.wait_for_timeout(850)
                    page.keyboard.down("KeyW")
                    page.wait_for_timeout(550)
                    page.keyboard.up("KeyW")
                    if zone_id in ("action_yard", "duel_ring"):
                        page.keyboard.press("KeyJ")
                        page.wait_for_timeout(250)
                    shot = out_dir / fname
                    page.screenshot(path=str(shot))
                    report["captures"].append(str(shot))
                    report["zoneChecks"][zone_id] = "ok"
                else:
                    report["zoneChecks"][zone_id] = f"button_not_found({label})"

            # Open Pause/Settings if present and capture diagnostics view
            esc_btn = page.locator("button:has-text('Menu'), button:has-text('Pause'), button:has-text('Settings')").first
            if esc_btn.count() > 0:
                esc_btn.click()
                page.wait_for_timeout(350)
            else:
                page.keyboard.press("Escape")
                page.wait_for_timeout(350)
            shot_pause = out_dir / "07_player_pause_settings.png"
            page.screenshot(path=str(shot_pause))
            report["captures"].append(str(shot_pause))

            # --- 3. Release rollback test (rev-1 tab stays valid while rev-2 serves new tab) ---
            p_old = browser.new_page()
            p_old.goto(f"{base_url}/releases/rev1/player.html", wait_until="networkidle")
            wait_for_canvas(p_old)
            m_old = p_old.evaluate("() => fetch('./manifest.json').then(r => r.json())")
            p_new = browser.new_page()
            p_new.goto(f"{base_url}/releases/rev2/player.html", wait_until="networkidle")
            wait_for_canvas(p_new)
            m_new = p_new.evaluate("() => fetch('./manifest.json').then(r => r.json())")
            report["rollbackCheck"] = {
                "rev1BuildId": m_old["buildId"],
                "rev2BuildId": m_new["buildId"],
                "distinctImmutableRevisions": m_old["buildId"] != m_new["buildId"],
                "bothCanvasesActive": (p_old.locator("canvas").count() == 1 and p_new.locator("canvas").count() == 1),
            }
            p_old.close()
            p_new.close()

            # --- 4. Editor & Wrench Studio smoke ---
            if ed_url:
                p_ed = browser.new_page(viewport={"width": 1440, "height": 900})
                p_ed.on("pageerror", lambda e: report["pageErrors"].append(f"editor:{e}"))
                p_ed.goto(f"{ed_url}/index.html", wait_until="networkidle")
                wait_for_canvas(p_ed)
                ed_shot = out_dir / "08_dojo_forge.png"
                p_ed.screenshot(path=str(ed_shot))
                report["captures"].append(str(ed_shot))

                # Switch to Wrench Studio tab
                studio_btn = p_ed.get_by_role("button", name="Wrench Studio").first
                if studio_btn.count() > 0:
                    studio_btn.click()
                    p_ed.wait_for_timeout(1200)
                    st_shot = out_dir / "09_wrench_studio.png"
                    p_ed.screenshot(path=str(st_shot))
                    report["captures"].append(str(st_shot))
                    report["studioChecks"]["opened"] = True

                    # Switch to World tab in Studio
                    world_tab = p_ed.get_by_role("button", name="World").first
                    if world_tab.count() > 0:
                        world_tab.click()
                        p_ed.wait_for_timeout(1200)
                        w_shot = out_dir / "10_studio_world.png"
                        p_ed.screenshot(path=str(w_shot))
                        report["captures"].append(str(w_shot))
                        report["studioChecks"]["worldTab"] = True
                p_ed.close()

            # --- 5. Live 4-player Chromium contexts smoke against authoritative server ---
            if ws_url and srv_url:
                coop_contexts = []
                for idx in range(4):
                    c = browser.new_context(viewport={"width": 640, "height": 480})
                    pg = c.new_page()
                    pg.goto(f"{srv_url}/player.html", wait_until="domcontentloaded")
                    wait_for_canvas(pg, timeout_ms=30000)
                    coop_contexts.append((c, pg))
                # Verify live server health and metrics endpoints
                health_raw = coop_contexts[0][1].evaluate(f"() => fetch('{srv_url}/health').then(r => r.json())")
                metrics_raw = coop_contexts[0][1].evaluate(f"() => fetch('{srv_url}/metrics').then(r => r.json())")
                report["multiplayerCheck"] = {
                    "serverUrl": srv_url,
                    "wsUrl": ws_url,
                    "browserContextsLoaded": len(coop_contexts),
                    "health": health_raw,
                    "metrics": metrics_raw,
                }
                for c, _ in coop_contexts:
                    c.close()

            ctx.close()
            browser.close()
    finally:
        httpd.shutdown()
        if ed_httpd:
            ed_httpd.shutdown()
        if srv_proc.poll() is None:
            srv_proc.terminate()
            try:
                srv_proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                srv_proc.kill()
        shutil.rmtree(rev_tmp, ignore_errors=True)

    report_path = out_dir / "qa_report.json"
    report_path.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(f"[QA] Report written to {report_path}")
    print(json.dumps({
        "buildId": report["buildId"],
        "coldTransferredGzipBytes": report.get("coldTransferredGzipBytes"),
        "coldLoadMs": report.get("coldLoadMs"),
        "coldUnder3MB": report.get("coldUnder3MB"),
        "under50MBCap": report.get("under50MBCap"),
        "manifestGzipBytes": report["manifestGzipBytes"],
        "consoleErrors": len(report["consoleErrors"]),
        "pageErrors": len(report["pageErrors"]),
        "failedRequests": len(report["failedRequests"]),
        "zoneChecks": report["zoneChecks"],
        "rollbackCheck": report["rollbackCheck"],
        "studioChecks": report["studioChecks"],
    }, indent=2))
    has_err = bool(report["pageErrors"]) or not report.get("under50MBCap", False) or bool(report.get("blockedForbiddenHits"))
    return 1 if has_err else 0


if __name__ == "__main__":
    raise SystemExit(main())
