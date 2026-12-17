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
   the day**. They fill the sphere and also appear on the memory wall as gold spheres (saved in her browser).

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

### After adding or changing files (important)

GitHub Pages only serves files, so the page reads its list of photos, videos, wishes and songs from
`manifest.json`. Rebuild it whenever you add, remove or rename something in `content/`:

```bash
python3 tools/build_manifest.py    # plain Python 3, nothing to install
```

New phone photos and videos should be optimized first (this also rebuilds the manifest):

```bash
pip install pillow pillow-heif     # pillow-heif only needed for iPhone .heic photos
python3 tools/optimize.py          # needs ffmpeg installed
```

It rotates and resizes photos, converts videos to `.mp4` that plays on any phone (also bringing each file
under GitHub's 100 MB limit), and creates the small thumbnails that glow inside the spheres. Originals are
copied to `originals_backup/` first, which is not uploaded to GitHub.

## Run locally

```bash
python3 -m http.server 8000
# open http://localhost:8000   (add ?reset to clear your own "seen" progress while testing)
```

## Deploy on GitHub Pages

1. Push this folder to the GitHub repo (`main` branch).
2. On GitHub: **Settings → Pages → Build and deployment → Source: Deploy from a branch → Branch: `main`,
   folder `/ (root)` → Save**.
3. About a minute later the site is at `https://saltanatz.github.io/altik-birthday/`. Every push updates it.

`.nojekyll` must stay in the root: without it GitHub hides `content/.thumbs`, the sphere previews.

If the repo or account name changes, update the two `saltanatz.github.io/altik-birthday` links in
`index.html` (`og:image`, `og:url`) so the link preview image still shows in messengers.

**About her uploads:** GitHub Pages has no server, so the photos she adds in the finale are saved **in her
browser on that device**. They stay after reloads and show up on the wall, but they aren't sent anywhere and
won't appear on other devices.

**Privacy:** the site is public to anyone with the link (and, on a free account, the repo must be public
for Pages to work, so the photos can be seen on GitHub too).
