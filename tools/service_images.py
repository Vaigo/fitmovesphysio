#!/usr/bin/env python3
"""
Service images for Dr. Riya's Physiotherapy website, generated with Google Gemini.

Commands (run from the project folder):

  python tools/service_images.py generate              Generate every missing image with the Gemini API
         [--model MODEL_ID] [--only SLUG ...] [--force]
  python tools/service_images.py list-models           Show image-capable Gemini models your key can use
  python tools/service_images.py prompts [--missing]   Write tools/gemini-prompts.md for use in the Gemini app
                                                       (--missing: only images not made yet)
  python tools/service_images.py import FOLDER         Convert images you downloaded from the Gemini app
                                                       (named <slug>.png / .jpg / .webp) into the website
  python tools/service_images.py status                Show which images exist
  python tools/service_images.py sync-html             Show an <img> in index.html only where the file exists
                                                       (runs automatically after generate / import)

API key: set the GEMINI_API_KEY environment variable, or save the key (nothing else)
in a file called .gemini_api_key in your user folder (e.g. C:\\Users\\you\\.gemini_api_key).
The key is never printed or written anywhere by this script.

Needs: Python 3.9+ and Pillow (pip install pillow). No other packages.
"""
from __future__ import annotations

import argparse
import base64
import io
import json
import os
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
MANIFEST = ROOT / "tools" / "service-images.json"
RAW_DIR = ROOT / "tools" / "raw"
API = "https://generativelanguage.googleapis.com/v1beta"


# ---------------------------------------------------------------- helpers
def load_manifest() -> dict:
    return json.loads(MANIFEST.read_text(encoding="utf-8"))


def out_dir(manifest: dict, override: str | None = None) -> Path:
    return Path(override) if override else ROOT / manifest["output"]["dir"]


def full_prompt(manifest: dict, item: dict) -> str:
    return f"{item['scene']}\n\n{manifest['style']}"


def get_key() -> str:
    key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not key:
        f = Path.home() / ".gemini_api_key"
        if f.exists():
            key = f.read_text(encoding="utf-8").strip()
    if not key:
        sys.exit(
            "No Gemini API key found.\n"
            "  1. Create a key at https://aistudio.google.com/apikey\n"
            "  2. Either set GEMINI_API_KEY, or save the key alone in "
            f"{Path.home() / '.gemini_api_key'}\n"
        )
    return key


def api(method: str, path: str, key: str, body: dict | None = None, timeout: int = 240) -> dict:
    data = json.dumps(body).encode("utf-8") if body is not None else None
    req = urllib.request.Request(
        f"{API}/{path}",
        data=data,
        method=method,
        headers={"x-goog-api-key": key, "Content-Type": "application/json"},
    )
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return json.loads(r.read().decode("utf-8"))


def http_error_text(err: urllib.error.HTTPError) -> str:
    try:
        return json.loads(err.read().decode("utf-8")).get("error", {}).get("message", "")
    except Exception:  # noqa: BLE001
        return str(err)


def image_models(key: str) -> list[str]:
    models, token = [], ""
    while True:
        res = api("GET", f"models?pageSize=1000{'&pageToken=' + token if token else ''}", key)
        for m in res.get("models", []):
            name = m.get("name", "").removeprefix("models/")
            methods = m.get("supportedGenerationMethods", [])
            if "image" in name and "generateContent" in methods:
                models.append(name)
        token = res.get("nextPageToken", "")
        if not token:
            return models


def pick_model(models: list[str]) -> str | None:
    """Prefer the newest Flash image model, then Pro image, then anything image-capable."""
    for marker in ("flash-image", "pro-image", "image"):
        group = sorted(m for m in models if marker in m)
        stable = [m for m in group if "preview" not in m and "exp" not in m]
        if stable or group:
            return (stable or group)[-1]
    return None


def save_web_image(src: bytes | Path, dest: Path, manifest: dict) -> int:
    """Centre-crop to the card's aspect ratio, resize and save as WebP. Returns bytes written."""
    w, h, q = manifest["output"]["width"], manifest["output"]["height"], manifest["output"]["quality"]
    img = Image.open(io.BytesIO(src) if isinstance(src, bytes) else src).convert("RGB")
    target = w / h
    iw, ih = img.size
    if iw / ih > target:  # too wide → trim sides
        nw = round(ih * target)
        img = img.crop(((iw - nw) // 2, 0, (iw - nw) // 2 + nw, ih))
    else:  # too tall → trim top/bottom (keep slightly more of the top)
        nh = round(iw / target)
        top = max(0, round((ih - nh) * 0.4))
        img = img.crop((0, top, iw, top + nh))
    img = img.resize((w, h), Image.LANCZOS)
    dest.parent.mkdir(parents=True, exist_ok=True)
    img.save(dest, "WEBP", quality=q, method=6)
    return dest.stat().st_size


def sync_html(manifest: dict) -> None:
    """Make index.html show an <img> only for services whose image file exists (no empty slots)."""
    import html
    import re

    page = ROOT / "index.html"
    s = page.read_text(encoding="utf-8")
    dest_dir = out_dir(manifest)
    added = removed = 0
    for item in manifest["images"]:
        pat = re.compile(
            r'(<article class="service-card" data-service="' + re.escape(item["service"]) + r'"[^>]*>\n)'
            r'(?P<ind>[ \t]*)(?P<img><img class="service-img"[^>]*>\n[ \t]*)?<h4>'
        )
        m = pat.search(s)
        if not m:
            print(f"  ! card not found in index.html: {item['service']}")
            continue
        exists = (dest_dir / f"{item['slug']}.webp").exists()
        ind = m.group("ind")
        if exists and not m.group("img"):
            tag = (f'<img class="service-img" src="images/services/{item["slug"]}.webp" width="800" height="500" '
                   f'loading="lazy" decoding="async" alt="{html.escape(item["alt"], quote=True)}">')
            s = s[:m.start()] + m.group(1) + ind + tag + "\n" + ind + "<h4>" + s[m.end():]
            added += 1
        elif not exists and m.group("img"):
            s = s[:m.start()] + m.group(1) + ind + "<h4>" + s[m.end():]
            removed += 1
    page.write_text(s, encoding="utf-8")
    print(f"index.html: {added} image tag(s) added, {removed} removed.")


# ---------------------------------------------------------------- commands
def cmd_sync_html(_args) -> None:
    sync_html(load_manifest())


def cmd_list_models(_args) -> None:
    key = get_key()
    models = image_models(key)
    if not models:
        print("Your key has no image-generation models available. Check billing in Google AI Studio.")
        return
    print("Image-capable models:\n  " + "\n  ".join(models))
    print(f"\nThe generate command will use: {pick_model(models)}  (override with --model)")


def generate_one(key: str, model: str, prompt: str, aspect: str) -> bytes:
    body = {
        "contents": [{"role": "user", "parts": [{"text": prompt}]}],
        "generationConfig": {"responseModalities": ["TEXT", "IMAGE"], "imageConfig": {"aspectRatio": aspect}},
    }
    for attempt in range(4):
        try:
            res = api("POST", f"models/{model}:generateContent", key, body)
            break
        except urllib.error.HTTPError as e:
            msg = http_error_text(e)
            if e.code == 400 and "imageConfig" in body["generationConfig"] and (
                "imageConfig" in msg or "image_config" in msg or "aspect" in msg.lower()
            ):
                body["generationConfig"].pop("imageConfig")  # older models: aspect ratio via prompt only
                continue
            if e.code in (429, 500, 502, 503, 504) and attempt < 3:
                wait = 10 * (attempt + 1)
                print(f"    HTTP {e.code}, retrying in {wait}s…")
                time.sleep(wait)
                continue
            raise RuntimeError(f"HTTP {e.code}: {msg}") from None
    else:
        raise RuntimeError("gave up after retries")

    for cand in res.get("candidates", []):
        for part in (cand.get("content") or {}).get("parts", []):
            inline = part.get("inlineData") or part.get("inline_data")
            if inline and inline.get("data"):
                return base64.b64decode(inline["data"])
    reason = (res.get("candidates") or [{}])[0].get("finishReason") or res.get("promptFeedback", {})
    raise RuntimeError(f"no image returned ({reason})")


def cmd_generate(args) -> None:
    manifest = load_manifest()
    key = get_key()
    model = args.model
    if not model:
        model = pick_model(image_models(key))
        if not model:
            sys.exit("No image-generation model available for this key (see: list-models).")
    print(f"Model: {model}")
    dest_dir = out_dir(manifest, args.out)
    items = [i for i in manifest["images"] if not args.only or i["slug"] in args.only]
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    done = failed = skipped = 0
    for n, item in enumerate(items, 1):
        dest = dest_dir / f"{item['slug']}.webp"
        if dest.exists() and not args.force:
            skipped += 1
            continue
        print(f"[{n}/{len(items)}] {item['slug']} …", flush=True)
        try:
            raw = generate_one(key, model, full_prompt(manifest, item), manifest["aspectRatio"])
            (RAW_DIR / f"{item['slug']}.png").write_bytes(raw)
            size = save_web_image(raw, dest, manifest)
            print(f"    saved {dest.relative_to(ROOT) if dest.is_relative_to(ROOT) else dest} ({size // 1024} KB)")
            done += 1
        except Exception as e:  # noqa: BLE001
            print(f"    FAILED: {e}")
            failed += 1
        time.sleep(2)
    print(f"\nGenerated {done}, skipped {skipped} existing, failed {failed}.")
    if failed:
        print("Re-run the same command to retry only the missing ones.")
    if not args.out:
        sync_html(manifest)


def cmd_prompts(args) -> None:
    manifest = load_manifest()
    missing_only = getattr(args, "missing", False)
    dest_dir = out_dir(manifest)
    items = [(i, it) for i, it in enumerate(manifest["images"], 1)
             if not (missing_only and (dest_dir / f"{it['slug']}.webp").exists())]
    lines = [
        "# Gemini prompts for service images",
        "",
        "Paste each prompt into Gemini (gemini.google.com or Google AI Studio), download the image,",
        "and save it with the file name shown, e.g. `back-pain-slip-disc-sciatica.png`, all in one folder.",
        "Then run: `python tools/service_images.py import <that-folder>`",
        "",
    ]
    for i, item in items:
        lines += [f"## {i}. {item['service']}", "", f"File name: `{item['slug']}.png`", "", "```text",
                  full_prompt(manifest, item) + " Landscape 3:2 aspect ratio.", "```", ""]
    path = ROOT / "tools" / ("gemini-prompts-missing.md" if missing_only else "gemini-prompts.md")
    path.write_text("\n".join(lines), encoding="utf-8")
    print(f"Wrote {path.relative_to(ROOT)} ({len(items)} prompts)")


def cmd_import(args) -> None:
    manifest = load_manifest()
    src_dir = Path(args.folder)
    dest_dir = out_dir(manifest, args.out)
    found = missing = 0
    for item in manifest["images"]:
        src = next((p for ext in ("png", "jpg", "jpeg", "webp")
                    if (p := src_dir / f"{item['slug']}.{ext}").exists()), None)
        if not src:
            missing += 1
            continue
        size = save_web_image(src, dest_dir / f"{item['slug']}.webp", manifest)
        print(f"  {item['slug']}.webp ({size // 1024} KB)")
        found += 1
    print(f"\nImported {found}; {missing} not found in {src_dir}.")
    if not args.out:
        sync_html(manifest)


def cmd_status(args) -> None:
    manifest = load_manifest()
    dest_dir = out_dir(manifest, args.out)
    have = [i["slug"] for i in manifest["images"] if (dest_dir / f"{i['slug']}.webp").exists()]
    print(f"{len(have)}/{len(manifest['images'])} service images present in {dest_dir}")
    for i in manifest["images"]:
        print(f"  [{'x' if i['slug'] in have else ' '}] {i['slug']}")


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)
    g = sub.add_parser("generate")
    g.add_argument("--model")
    g.add_argument("--only", nargs="+", metavar="SLUG")
    g.add_argument("--force", action="store_true", help="regenerate even if the image exists")
    g.add_argument("--out", help=argparse.SUPPRESS)
    sub.add_parser("list-models")
    pr = sub.add_parser("prompts")
    pr.add_argument("--missing", action="store_true",
                    help="only images not made yet (writes tools/gemini-prompts-missing.md)")
    i = sub.add_parser("import")
    i.add_argument("folder")
    i.add_argument("--out", help=argparse.SUPPRESS)
    s = sub.add_parser("status")
    s.add_argument("--out", help=argparse.SUPPRESS)
    sub.add_parser("sync-html", help="add/remove <img> tags in index.html to match the image files")
    args = p.parse_args()
    {"generate": cmd_generate, "list-models": cmd_list_models, "prompts": cmd_prompts,
     "import": cmd_import, "status": cmd_status, "sync-html": cmd_sync_html}[args.cmd](args)


if __name__ == "__main__":
    main()
