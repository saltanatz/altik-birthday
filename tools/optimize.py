#!/usr/bin/env python3
"""
Prepare media for the website (run before deploying):

  python tools/optimize.py            # uses ./content
  python tools/optimize.py /path/to/content

What it does
  * photos  -> auto-rotated, max 1920px, JPEG (HEIC/PNG/WEBP converted); originals backed up
  * videos  -> H.264/AAC .mp4 (plays on every phone), shorter side <= 720px, fast-start;
               only re-encoded if needed (not H.264, not .mp4, or bigger than 40 MB)
  * thumbs  -> small JPEGs in content/.thumbs/ that glow inside the spheres
  * then rebuilds manifest.json (tools/build_manifest.py)

Needs: Pillow (pip install pillow), ffmpeg on PATH. Optional: pillow-heif for iPhone .heic photos.
Originals are copied to ./originals_backup/ before anything is replaced.
"""
import json
import shutil
import subprocess
import sys
from pathlib import Path

from PIL import Image, ImageOps

try:
    from pillow_heif import register_heif_opener  # type: ignore

    register_heif_opener()
except Exception:  # noqa: BLE001
    pass

ROOT = Path(__file__).resolve().parent.parent
CONTENT = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else ROOT / "content"
BACKUP = CONTENT.parent / "originals_backup"
THUMBS = CONTENT / ".thumbs"
IMG_EXT = {".jpg", ".jpeg", ".png", ".webp", ".heic", ".heif", ".avif", ".gif"}
VID_EXT = {".mp4", ".mov", ".m4v", ".webm", ".avi", ".mkv", ".3gp"}
MAX_SIDE = 1920
THUMB = 320
VIDEO_MAX_MB = 40


def backup(p: Path):
    dst = BACKUP / p.relative_to(CONTENT)
    if not dst.exists():
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(p, dst)


def thumb_path(p: Path) -> Path:
    return THUMBS / p.parent.relative_to(CONTENT) / (p.stem + ".jpg")


def do_image(p: Path):
    ext = p.suffix.lower()
    if ext == ".gif":
        return
    with Image.open(p) as im0:
        exif_rot = im0.getexif().get(0x0112, 1) not in (1, None)
        im = ImageOps.exif_transpose(im0)
        if im.mode in ("RGBA", "LA", "P"):
            im = im.convert("RGBA")
            bg = Image.new("RGB", im.size, (36, 16, 80))
            bg.paste(im, mask=im.split()[-1])
            im = bg
        else:
            im = im.convert("RGB")
        big = max(im.size) > MAX_SIDE or p.stat().st_size > 1_500_000
        out = p.with_suffix(".jpg")
        if big or exif_rot or ext not in (".jpg", ".jpeg"):
            backup(p)
            im.thumbnail((MAX_SIDE, MAX_SIDE), Image.LANCZOS)
            im.save(out, "JPEG", quality=84, progressive=True, optimize=True)
            if out != p:
                p.unlink()
            print(f"  photo  {p.relative_to(CONTENT)} -> {out.name} {im.size[0]}x{im.size[1]}")
        t = thumb_path(out)
        t.parent.mkdir(parents=True, exist_ok=True)
        im.thumbnail((THUMB, THUMB), Image.LANCZOS)
        im.save(t, "JPEG", quality=78)


def probe(p: Path):
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=codec_name",
                        "-of", "json", str(p)], capture_output=True, text=True)
    try:
        return json.loads(r.stdout)["streams"][0]["codec_name"]
    except Exception:  # noqa: BLE001
        return None


def do_video(p: Path):
    codec = probe(p)
    mb = p.stat().st_size / 1e6
    out = p.with_suffix(".mp4")
    if codec != "h264" or p.suffix.lower() != ".mp4" or mb > VIDEO_MAX_MB:
        backup(p)
        tmp = p.with_name(p.stem + ".tmp.mp4")
        vf = "scale='if(gt(iw,ih),-2,min(720,iw))':'if(gt(iw,ih),min(720,ih),-2)'"
        cmd = ["ffmpeg", "-loglevel", "error", "-y", "-i", str(p), "-vf", vf, "-c:v", "libx264", "-preset", "medium",
               "-crf", "24", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", str(tmp)]
        print(f"  video  {p.relative_to(CONTENT)} ({codec}, {mb:.0f} MB) -> encoding…")
        subprocess.run(cmd, check=True)
        p.unlink()
        tmp.rename(out)
        print(f"         -> {out.name} {out.stat().st_size / 1e6:.1f} MB")
    t = thumb_path(out)
    t.parent.mkdir(parents=True, exist_ok=True)
    for ss in ("1", "0"):
        subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-ss", ss, "-i", str(out), "-frames:v", "1",
                        "-vf", f"scale={THUMB}:-2", str(t)])
        if t.exists():
            break


def main():
    if not CONTENT.is_dir():
        sys.exit(f"no content folder at {CONTENT}")
    print(f"Optimizing {CONTENT}")
    for folder in [*sorted((CONTENT / "memories").glob("*/")), CONTENT / "videos"]:
        if not folder.is_dir():
            continue
        for p in sorted(folder.iterdir()):
            if p.name.startswith(".") or not p.is_file():
                continue
            ext = p.suffix.lower()
            try:
                if ext in IMG_EXT:
                    do_image(p)
                elif ext in VID_EXT:
                    do_video(p)
            except Exception as e:  # noqa: BLE001
                print(f"  !! could not process {p.relative_to(CONTENT)}: {e}")
    print("Done ✨")
    import runpy  # refresh manifest.json so the page knows about the new files
    runpy.run_path(str(Path(__file__).with_name("build_manifest.py")), run_name="__main__")


if __name__ == "__main__":
    main()
