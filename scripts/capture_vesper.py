#!/usr/bin/env python3
"""
Headless real-WebGL capture harness for CharacterDojo Vesper overhaul.
Spawns a Vite dev server serving CharacterDojo, opens vesper-preview.html in
headless Microsoft Edge via Playwright, renders every comparison & verification view,
and builds side-by-side contact sheets alongside the supplied reference image.
"""

from __future__ import annotations

import os
import subprocess
import sys
import time
import urllib.request
from pathlib import Path
from PIL import Image, ImageDraw
from playwright.sync_api import sync_playwright

CHAR_DOJO = Path(__file__).resolve().parent.parent
OUT_DIR = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(
    r"C:\Users\hosse\.gemini\antigravity\brain\ac351296-1c6a-453e-9b5b-87f614874b04\scratch\renders_v1"
)
REF_IMG = Path(
    r"C:\Users\hosse\.gemini\antigravity\brain\ac351296-1c6a-453e-9b5b-87f614874b04\.user_uploaded\media_1798051878089_bc220979.jpg"
)
PORT = 5197
URL = f"http://127.0.0.1:{PORT}/vesper-preview.html"

DEFAULT_MODES = [
    "compare_existing_procedural",
    "compare_math_mannequin",
    "compare_mpfb_base_clay",
    "compare_mpfb_hybrid_clay",
    "vesper_ref_pose",
    "vesper_front",
    "vesper_three_quarter",
    "vesper_profile",
    "vesper_rear",
    "vesper_face_closeup",
    "vesper_hair_closeup",
    "vesper_clay_front",
    "vesper_clay_face",
    "vesper_walk_pose",
    "vesper_gameplay_dist",
]


def wait_for_server(timeout_s: float = 25.0) -> None:
    t0 = time.time()
    while time.time() - t0 < timeout_s:
        try:
            with urllib.request.urlopen(URL, timeout=2) as resp:
                if resp.status == 200:
                    return
        except Exception:
            time.sleep(0.4)
    raise RuntimeError(f"Timed out waiting for Vite server at {URL}")


def make_grid(paths_and_labels, out_path: Path, cols: int, cell_w: int = 560, cell_h: int = 480) -> None:
    rows = (len(paths_and_labels) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * cell_w, rows * cell_h), (12, 14, 20))
    draw = ImageDraw.Draw(sheet)
    for idx, (p, label) in enumerate(paths_and_labels):
        if not p.exists():
            continue
        im = Image.open(p).convert("RGB")
        im.thumbnail((cell_w, cell_h - 28), Image.Resampling.LANCZOS)
        r, c = divmod(idx, cols)
        ox = c * cell_w + (cell_w - im.width) // 2
        oy = r * cell_h + 26 + (cell_h - 26 - im.height) // 2
        sheet.paste(im, (ox, oy))
        draw.text((c * cell_w + 10, r * cell_h + 6), label, fill=(230, 236, 245))
    sheet.save(out_path)


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    modes = sys.argv[2:] if len(sys.argv) > 2 else DEFAULT_MODES

    print(f"Starting Vite dev server on port {PORT}...")
    vite_cmd = f'npx vite --port {PORT} --host 127.0.0.1 --strictPort'
    proc = subprocess.Popen(
        vite_cmd,
        cwd=str(CHAR_DOJO),
        shell=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    try:
        wait_for_server()
        print("Vite ready! Launching headless Edge WebGL...")
        with sync_playwright() as p:
            edge_path = r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
            launch_args = [
                "--use-gl=angle",
                "--use-angle=swiftshader",
                "--enable-unsafe-swiftshader",
                "--ignore-gpu-blocklist",
                "--disable-dev-shm-usage",
            ]
            browser = p.chromium.launch(
                executable_path=edge_path if os.path.exists(edge_path) else None,
                headless=True,
                args=launch_args,
            )
            page = browser.new_page(viewport={"width": 960, "height": 760})
            errors = []
            def on_err(e):
                msg = f"PAGEERROR: {e}"
                errors.append(msg)
                print(" ", msg, flush=True)
            def on_console(m):
                if m.type in ("error", "warning"):
                    msg = f"CONSOLE {m.type}: {m.text}"
                    errors.append(msg)
                    print(" ", msg, flush=True)
            page.on("pageerror", on_err)
            page.on("console", on_console)
            page.on("response", lambda r: print(f"  HTTP {r.status} {r.url}", flush=True) if r.status >= 400 and "favicon" not in r.url else None)
            page.on("requestfailed", lambda req: print(f"  REQFAIL {req.url}: {req.failure}", flush=True))

            page.goto(f"{URL}?mode={modes[0]}&headless=1", wait_until="domcontentloaded", timeout=30000)
            page.wait_for_function("() => (window.__VESPER_LAB__ && window.__VESPER_LAB__.ready === true) || (document.getElementById('label')?.textContent?.startsWith('ERROR:'))", timeout=60000)
            lbl = page.evaluate("() => document.getElementById('label')?.textContent || ''")
            if lbl.startswith("ERROR:"):
                print("LAB ERROR:", lbl, flush=True)
                sys.exit(1)

            for mode in modes:
                page.evaluate(f"() => window.__VESPER_LAB__.setView({mode!r})")
                page.wait_for_timeout(120)
                stats = page.evaluate("() => window.__VESPER_LAB__.getStats()")
                out_file = OUT_DIR / f"{mode}.png"
                page.screenshot(path=str(out_file))
                print(f"  Captured {mode}.png  stats={stats}")

            browser.close()
            if errors:
                print("--- Browser Errors ---")
                for e in errors[:20]:
                    print(" ", e)

        # Build comparison contact sheets
        cmp_items = [
            (OUT_DIR / "compare_existing_procedural.png", "1. Old Procedural (8543f95)"),
            (OUT_DIR / "compare_math_mannequin.png", "2. Pure Math Mannequin"),
            (OUT_DIR / "compare_mpfb_base_clay.png", "3. CC0 MPFB2 Base (Clay)"),
            (OUT_DIR / "compare_mpfb_hybrid_clay.png", "4. Hybrid MPFB2 + Morphs + CC1"),
        ]
        if any(p.exists() for p, _ in cmp_items):
            make_grid(cmp_items, OUT_DIR / "sheet_prototypes.png", cols=2, cell_w=640, cell_h=520)

        vesper_items = []
        if REF_IMG.exists():
            vesper_items.append((REF_IMG, "TARGET REFERENCE (Vesper)"))
        for m, lbl in [
            ("vesper_ref_pose", "Ref-Match Pose"),
            ("vesper_front", "Front"),
            ("vesper_three_quarter", "Three-Quarter"),
            ("vesper_profile", "Profile"),
            ("vesper_rear", "Rear"),
            ("vesper_face_closeup", "Face Close-Up"),
            ("vesper_hair_closeup", "Hair Close-Up"),
            ("vesper_clay_front", "Clay Front"),
            ("vesper_clay_face", "Clay Face (No Hair)"),
            ("vesper_walk_pose", "Walk Stride (LOD0)"),
            ("vesper_gameplay_dist", "Gameplay Dist (LOD0)"),
        ]:
            p = OUT_DIR / f"{m}.png"
            if p.exists():
                vesper_items.append((p, lbl))
        if vesper_items:
            make_grid(vesper_items, OUT_DIR / "sheet_vesper.png", cols=3, cell_w=540, cell_h=460)
        print(f"DONE! Sheets saved to {OUT_DIR}")
    finally:
        subprocess.run(f"taskkill /PID {proc.pid} /T /F", shell=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


if __name__ == "__main__":
    main()
