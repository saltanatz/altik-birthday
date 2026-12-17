#!/usr/bin/env python3
"""
Write manifest.json: the list of everything inside content/ that the page shows.

GitHub Pages only serves files (it can't look inside folders), so run this every time
you add, remove or rename something in content/, then commit manifest.json too:

  python3 tools/build_manifest.py

No extra packages needed (plain Python 3).
"""
import json
import re
import sys
import unicodedata
from pathlib import Path
from urllib.parse import quote

ROOT = Path(__file__).resolve().parent.parent
CONTENT = ROOT / "content"
OUT = ROOT / "manifest.json"

IMAGE_EXT = {".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif"}
VIDEO_EXT = {".mp4", ".m4v", ".webm", ".mov"}
AUDIO_EXT = {".mp3", ".m4a", ".aac", ".ogg", ".wav"}
TEXT_EXT = {".txt", ".md"}


def nfc(s: str) -> str:  # macOS writes names decomposed (й = и + ˘); URLs must match git's bytes
    return unicodedata.normalize("NFC", s)


def kind_of(p: Path):
    e = p.suffix.lower()
    if e in IMAGE_EXT:
        return "image"
    if e in VIDEO_EXT:
        return "video"
    if e in AUDIO_EXT:
        return "audio"
    if e in TEXT_EXT:
        return "text"
    return None


def natural(s: str):
    return [int(t) if t.isdigit() else t.casefold() for t in re.split(r"(\d+)", s)]


def files(d: Path):
    if not d.is_dir():
        return []
    return sorted((p for p in d.iterdir() if p.is_file() and not p.name.startswith(".")), key=lambda p: natural(p.name))


def dirs(d: Path):
    if not d.is_dir():
        return []
    return sorted((p for p in d.iterdir() if p.is_dir() and not p.name.startswith(".")), key=lambda p: natural(p.name))


def url(*parts: str) -> str:
    return "content/" + "/".join(quote(nfc(x), safe="") for x in parts)


def pretty(p: Path) -> str:  # "03 - Dana_K.mp4" -> "Dana K"
    return nfc(re.sub(r"^\d+\s*[-_.)]\s*", "", p.stem).replace("_", " ").strip())


def read_text(p: Path):
    try:
        return p.read_text(encoding="utf-8-sig").strip() or None
    except OSError:
        return None


def thumb(*parts: str):
    *dirparts, name = parts
    stem = Path(name).stem + ".jpg"
    return url(".thumbs", *dirparts, stem) if (CONTENT / ".thumbs" / Path(*dirparts) / stem).exists() else None


def captions(text):
    out = {}
    for line in (text or "").splitlines():
        m = re.match(r"^\s*([^:|#][^:|]*?)\s*[:|]\s*(.+)$", line)
        if m:
            out[Path(m.group(1).strip()).stem.lower()] = m.group(2).strip()
    return out


def main():
    if not CONTENT.is_dir():
        sys.exit(f"no content folder at {CONTENT}")
    cfg = {}
    if (CONTENT / "config.json").exists():
        try:
            cfg = json.loads(read_text(CONTENT / "config.json") or "{}")
        except json.JSONDecodeError as e:
            sys.exit(f"content/config.json is not valid JSON: {e}")

    shelves = []
    for d in dirs(CONTENT / "memories"):
        caps = captions(read_text(d / "captions.txt"))
        items = []
        for f in files(d):
            k = kind_of(f)
            if k not in ("image", "video"):
                continue
            items.append({"type": k, "src": url("memories", d.name, f.name), "thumb": thumb("memories", d.name, f.name),
                          "caption": caps.get(f.stem.lower(), "")})
        shelves.append({"id": nfc(d.name), "title": "", "items": items})

    wishes = []
    for f in files(CONTENT / "wishes"):
        if kind_of(f) != "text" or f.name.lower().startswith("readme"):
            continue
        t = read_text(f)
        if t:
            wishes.append({"from": pretty(f), "text": t})

    videos = [{"name": pretty(f), "src": url("videos", f.name), "thumb": thumb("videos", f.name)}
              for f in files(CONTENT / "videos") if kind_of(f) == "video"]

    music = [{"src": url("music", f.name), "finale": "finale" in f.name.lower()}
             for f in files(CONTENT / "music") if kind_of(f) == "audio"]

    manifest = {
        "name": cfg.get("name", "Altik"),
        "age": cfg.get("age", 23),
        "birthday": cfg.get("birthday", "2026-12-18"),
        "from": cfg.get("from", ""),
        "dedication": cfg.get("dedication", ""),
        "vault": cfg.get("vault", {}),
        "shelves": shelves,
        "wishes": wishes,
        "videos": videos,
        "music": music,
        "letter": read_text(CONTENT / "letter.txt"),
        "uploads": [],
    }
    OUT.write_text(json.dumps(manifest, ensure_ascii=False, indent=1), encoding="utf-8")

    big = [p for p in CONTENT.rglob("*") if p.is_file() and p.stat().st_size > 95_000_000]
    n_mem = sum(len(s["items"]) for s in shelves)
    print(f"manifest.json: {n_mem} memories, {len(videos)} videos, {len(wishes)} written wishes, {len(music)} songs")
    for p in big:
        print(f"  !! {p.relative_to(ROOT)} is {p.stat().st_size / 1e6:.0f} MB; GitHub refuses files over 100 MB. Run tools/optimize.py")
    heic = [p for p in CONTENT.rglob("*") if p.suffix.lower() in {".heic", ".heif", ".mov"} and ".thumbs" not in p.parts]
    for p in heic:
        print(f"  !! {p.relative_to(ROOT)} won't show in most browsers. Run tools/optimize.py")


if __name__ == "__main__":
    main()
