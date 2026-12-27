"""Draws the animations and leaves them ready to publish.

    python build.py                      the four: docs/img/<name>.webp for a README, and out/<name>.mp4 for a video
    python build.py secret-vote-es       only that one
    python build.py --draft secret-vote  quick and without publishing anything, to look at while you work

It also leaves out/<name>.png, with one picture for every two seconds. Look at it before you publish.
"""
import argparse
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
OUT, IMAGES = HERE / "out", HERE.parent / "img"
SCENES = {"sponsor-dollar": "SponsorDollar", "secret-vote": "SecretVote"}
QUALITY = {"sponsor-dollar": 78, "secret-vote": 90}  # as much as fits in the limit
LIMIT = 2_500_000  # bytes: a README has to open quickly
LOSSLESS = ["--video-codec", "libx264rgb", "--pixel-format", "rgb24", "--encoder-option", "crf=0", "--encoder-option", "preset=veryfast"]
# The colors that every player expects from a video in high definition.
HD_COLORS = ["-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p,setparams=colorspace=bt709:color_primaries=bt709:color_trc=bt709"]


def run(*command):
    subprocess.run([str(part) for part in command], cwd=HERE, check=True)


def ffmpeg(source, *options, start=()):
    run("ffmpeg", "-v", "error", "-y", *start, "-i", source, *options)


def film(name, language, size, fps):
    """Manim keeps every pixel, so that what is published has been compressed only once."""
    file = f"{name}-{language}-{fps}"
    settings = ["-r", size, "--fps", fps, *LOSSLESS, "-v", "WARNING", "--progress_bar", "none", "--media_dir", OUT / "media", "-o", file]
    run(sys.executable, "-m", "manim", "render", *settings, f"{name.replace('-', '_')}.py", SCENES[name] + language.capitalize())
    return next((OUT / "media").rglob(f"{file}.mp4"))


def publish(name, language, draft):
    full = f"{name}-{language}"
    small = film(name, language, "1000,562", 10 if draft else 25)
    ffmpeg(small, "-vf", "fps=1/2:round=down,scale=640:-1,tile=3x5:padding=6:color=white", "-frames:v", 1, OUT / f"{full}.png")
    if draft:
        ffmpeg(small, *HD_COLORS, OUT / f"{full}.mp4")
        return
    image = IMAGES / f"{full}.webp"
    ffmpeg(small, "-c:v", "libwebp_anim", "-quality", QUALITY[name], "-compression_level", 6, "-loop", 0, image)
    weight = image.stat().st_size
    if weight > LIMIT:
        sys.exit(f"{image} weighs {weight:,} bytes, and the limit is {LIMIT:,}. Lower its quality")
    print(f"{full}.webp: {weight:,} bytes")
    # The last picture on its own, for whoever asked their system for less movement.
    ffmpeg(small, "-frames:v", 1, "-c:v", "libwebp", "-quality", 90, IMAGES / f"{full}-still.webp", start=["-sseof", "-0.2"])
    big = film(name, language, "1920,1080", 60)
    # Four threads: with one for each core, a laptop needs more than a gigabyte.
    x264 = ["-c:v", "libx264", "-preset", "medium", "-tune", "animation", "-crf", 18, "-threads", 4]
    ffmpeg(big, *HD_COLORS, *x264, "-movflags", "+faststart", OUT / f"{full}.mp4")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("which", nargs="*", help="a name, with or without its language")
    parser.add_argument("--draft", action="store_true", help="quick, and only in out/")
    options = parser.parse_args()
    names = {f"{name}-{language}": (name, language) for name in SCENES for language in ("en", "es")}
    wanted = {full: pair for full, pair in names.items() if not options.which or full in options.which or pair[0] in options.which}
    if not wanted:
        parser.error(f"choose from {', '.join(names)}")
    OUT.mkdir(exist_ok=True)
    for pair in wanted.values():
        publish(*pair, options.draft)
