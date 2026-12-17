# ✨ Altik's Memory Hall

A birthday website for Altik's 23rd birthday (December 18, 2026). It's a glowing memory hall: shelves of
coloured spheres that shake, crack and burst open to show a memory. There's also a Wish Vault with friends'
video wishes and a finale where a new core memory forms, which she can fill with photos from the day.

## How the site flows

1. **Intro**: "Happy Birthday, Altik" over a slowly turning helix of glowing spheres. The button starts the music.
2. **Page 1: Memory Hall**. Up to 6 rows of icy glass spheres on curved shelves. All photos and videos from
   `content/memories/` are mixed in a random-looking order, the same order on every visit. Drag or swipe
   sideways (or use the arrows) to turn the shelves. They loop endlessly, so after the last memory she's back
   at the first. New spheres pop in at the edges. Every 30 seconds all the spheres blink and briefly show
   their photo inside. Tap a sphere: it shakes, cracks and shatters, and the memory opens.
3. **Page 2: From your people**. Golden vases, one per friend. Tapping a vase knocks on it; each tap cracks
   it more, with light leaking through. On the 4th tap it breaks apart and the friend's video (or written
   wish) appears. Broken vases stay open, glowing, and can be opened again with one tap.
4. **Page 3: Finale**. Sparks of every colour stream together into a new golden memory sphere. It beats
   like a heart and bursts into "Happy Birthday, Altik". Then she can **upload her photos or videos from
   the day**. They fill the sphere and also appear on the memory wall as gold spheres.

Each page has a "Next" button at the bottom, the top bar switches between Memories and Wishes, and the
phone's back button works. The counter shows how many memories she has opened.

## Adding your content

```
content/
  config.json                    name, age, the finale dedication, titles
  letter.txt                     (optional) your personal letter, shown in the finale
  memories/
    little-altik/                photos/videos (jpg, png, heic, mp4, mov…)
    friends/                     you can use one folder, two, or more; they're all mixed together
      captions.txt               (optional)  photo3: The day we won the cup
  videos/
    Aruzhan.mp4                  the file name is the friend's name, shown under the vase
  wishes/
    Dana.txt                     a written wish; if Dana also has a video, the text appears under it
  music/
    anything.mp3                 background music (more than one file plays as a playlist)
    finale.mp3                   (optional) any file with "finale" in its name plays during the finale
```

- **Names**: a number prefix is removed from displayed names (`01-Dana.mp4` shows as "Dana"), so you can use it to order the vases.
- **How many**: the wall uses 1 row per ~5 memories (up to 6 rows). If there are fewer memories than the
  shelves can hold, some spheres repeat, so more photos means fewer repeats.
- **Captions**: put a `captions.txt` in the folder with lines like `photo3: words`. You don't need the file
  extension.
- **Signature**: set `"from": "Your name"` in `config.json` to sign the letter.

### Optimize before deploying (important)

Phone photos are 3–8 MB each and iPhone videos are HEVC `.mov`, which Chrome on Android can't play. Run:

```bash
pip install pillow pillow-heif     # pillow-heif only needed for iPhone .heic photos
python tools/optimize.py           # needs ffmpeg installed
```

It rotates and resizes photos, converts videos to `.mp4` that plays on any phone, and creates the small
thumbnails that glow inside the spheres. Originals are copied to `originals_backup/` first.

## Run locally

```bash
node server.js          # Node 18+, no npm install needed
# open http://localhost:3000   (add ?reset to clear your own "seen" progress while testing)
```

## Deploy on Render

1. Push this folder to a GitHub repo. Keep each file under 100 MB; the optimizer takes care of that.
2. On Render choose **New → Blueprint** and pick the repo. `render.yaml` sets up everything.
3. Send her the `https://….onrender.com` link.

**About her uploads:** they are saved on a persistent disk (`/var/data`). Render only provides disks on paid
instances (Starter, about $7 a month), which is what `render.yaml` uses. On the **free** plan everything
else works, but her uploads are **deleted every time the service restarts or sleeps**. Free services also take
about 30–50 seconds to wake up the first time she opens the link. If you use Free anyway, open the link
yourself a minute before sending it.

Note: anyone who has the link can see the site and upload to it, so share it only with her.
