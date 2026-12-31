---
name: edit-video
description: Edit a talking-head recording into a finished short video - cut silence and bad takes, storyboard, captions, motion graphics, colour grade, render. Use when the user gives footage to edit, asks for a reel/TikTok/short, or wants to change or re-render one.
---

# Edit a video

Work in `video-studio/`. Run `python3 studio.py doctor` first; if anything is missing, `npm run setup`.
To work on videos from the Rough Cut app, set `STUDIO_LIBRARY` to its shared folder; projects are then in
`$STUDIO_LIBRARY/Projects`. `suggest <name>` is the app's "Let Claude edit"; you can style scenes yourself instead.
Never commit footage, `projects/` or renders: the repository may be public.

1. **Import.** `python3 studio.py new <name> <footage>` (`--format portrait|landscape|square`).
   It removes silence, transcribes locally and flags likely retakes.
2. **Rough cut.** Read the printed lines. Set `keep: false` in `projects/<name>/edit.json` for missed false
   starts and bad takes (keep the last good take). To cut inside a line, split its segment in two at word times
   from `words.json`, giving each a unique `id`. Run `cut <name>`. Tell the user what you cut and point them to
   `projects/<name>/review.html`; they may reply `keep 1,3,4`, which is `cut <name> --keep 1,3,4`.
3. **Storyboard, then stop.** Edit `projects/<name>/storyboard.json`, run `board <name>`, show the table and
   wait for the user's OK before rendering. Vary the visuals and leave some scenes plain.
4. **Render.** `render <name>`. Look at frames from every scene
   (`ffmpeg -ss T -i final.mp4 -frames:v 1 x.jpg`) for overlap, cropped text and a covered face before you
   deliver `projects/<name>/final.mp4`. Only changed scenes re-render; `--scene <id>` does one.

## Storyboard fields

Top level, besides `scenes`:

| Field | Values |
|---|---|
| `captions`, `accent`, `cap_size`, `cap_place` | true/false; `#rrggbb`; `s` `m` `l`; `low` `middle` |
| `cap_style` | `pill` puts a box around the spoken word; omit for colored words |
| `backdrop` | behind `split` and `cutout`: `night` `ember` `paper` `threads` `accent` |
| `motion` | `ease` soft/snappy/smooth/bouncy, `rise` px, `blur` px, `speed` seconds, `enter` rise/words/pop/wipe |
| `pool`, `photos` | picture files; placed ones as `{id, file, at, dur, style}` with style full/card/side |
| `fx` | `{id, kind, at}`: whoosh, pop, boom, beat, ding, click |
| `clean` | true reduces steady background noise (hiss, hum, fans) |
| `music`, `levels` | one file; `voice` `music` `fx` in percent |

Clips work anywhere in `photos`, not in `wall`/`ring`. Add files with `asset <name> <files>` (or `--music <file>`); it prints the paths to use. Times are seconds of the cut.

`publish <name>` drafts YouTube titles, description and chapters into `publish.json`; `still <name> --at <seconds of the
recording>` saves a frame and a cutout of the speaker in `thumbnail/`.

If the project has a `notes.txt`, it holds what the person wants from the edit: follow it, and say what you couldn't do.

Scenes: A scene runs until the next one's `start`,
in seconds of the cut; the first starts at 0. Line starts up with `cut-words.json`.

| Field | Values |
|---|---|
| `id` | unique; letters, digits, `-`, `_` |
| `visual` | `none`, `behind` (big `text` behind the person, 1-3 words), `prompt` (`text` types into a bar), `card` (`text` + `subtext`), `chart` (below), `wall` (3x3 images), `ring` (rotating images) |
| `layout` | `split` (speaker in a box; `text` is the heading, or put a chart or card beside them) or `cutout` (speaker over the backdrop). Omit for full screen. Slow to render, so use on a few scenes |
| `chart`, `data`, `unit` | `bars` (1-6), `line` (up to 24) or `number` (1); `[{"label": "May", "value": 12}]`; `$`, `%`. `text` is the title. Use only numbers from the recording or the user |
| `y` | for `behind`: top of the text, in % of frame height (default 9). Look at a frame and set it so the head overlaps the lower part of the text |
| `zoom` | `punch` (closer on a key line) or `push` (slow) |
| `enter` | `flash`, `dip` or `zoom`; omit for a straight cut |
| `images` | paths inside the project folder, for `wall`/`ring`; omitted = the pool, or frames from this video |
| `grade` | `golden`, `moody`, `cool`, `vivid`, `mono` or null; `reveal: true` wipes it on |
| `exit` | `throw` flings the frame off screen |
| `captions` | `false` hides captions in this scene |

For a look not listed, extend `app/scene.js`, which draws both the app preview and the render. For alternate hooks, make one project per hook.
