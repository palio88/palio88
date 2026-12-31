# Video studio

Give Claude Code a talking-head recording and get back an edited short: silence and bad takes cut, word-timed
captions, text behind your head, motion graphics and colour grades. Speech recognition, person cutout and
rendering all run on the machine Claude Code runs on, with no paid API.

## Rough Cut, the desktop app

One screen: script, pictures, motion, sound, color and scenes around a live preview, over a layered timeline.

- **Script:** untick a line to cut it, or click the words to fix a subtitle. Pauses are gone from the start.
- **Subtitles:** size, height and highlight color, with an optional box around the word being spoken.
- **Charts:** bars, a line or one big number. Type one `label, number` per line.
- **Pictures and clips:** drop them in the window, click one to place it, drag it on the timeline to move it or its edge to stretch it.
- **Scenes:** choose what appears (words behind you, typing, card, chart, photo wall or ring). `S` splits at the playhead.
  **Split** puts you in a box with your head over its edge, beside a heading or chart. **Cut out** puts you in front of a
  moving backdrop: Night, Ember, Paper, Threads or your highlight color.
  Each scene can also punch in, push in slowly, or start with a flash, fade or zoom.
- **Motion, Sound, Color:** how things arrive, effects and music with levels, and six looks.
- **Reduce background noise** (under Sound) quiets steady hiss, hum and fans. It can't remove voices or barking.
- **Thumbnail** puts your words behind a cutout of you; drag either to move it. Saved in `Finished/`.
- **YouTube text** has Claude suggest titles, a description and chapters from the script.
- Wide recordings are reframed around the speaker when you choose Shorts or Square.
- **Notes:** write what you want in plain words ("under 45 seconds, upbeat, beach photo when I mention the trip").
  **Let Claude edit** follows them: it can cut lines, place pictures by file name, and set captions, motion and visuals,
  and it tells you what it couldn't do. It can't see the pictures, so give them clear names.
- **Let Claude edit** fills in visuals and sounds; one Undo takes it all back.
- Space plays, arrows step a frame, Delete removes the selected item, Cmd/Ctrl+Z undoes.

The preview and the finished video are drawn by the same code (`app/scene.js`). The one difference: where you
get cut out, the preview waits until you press **Show it now**, because that takes a while. On a computer without a
graphics card, expect a minute or more per such scene, both there and in the final video.

**Install** (once per computer, about 3 GB, no admin rights):

- **Mac:** open Terminal, type `bash ` with a space after it, drag `Install on Mac.command` into the window, press
  Return. Double-clicking also works if macOS allows it. The app lands in the Applications folder of your home folder.
- **Windows:** double-click `Install on Windows.bat`. If Windows warns you, choose More info, then Run anyway.
  You get a desktop shortcut.

**Share it:** install it on each computer, connect both to the same drive, and choose the same folder on first launch.
Everyone who can open that folder sees the same videos; nobody else can. The drive holds:

    Drop here/  one folder per video: the recording, pictures, clips, a song, notes
    Projects/   recordings, cuts and work in progress
    Finished/   finished videos, each with a .srt captions file for YouTube Studio

**Editing for someone else:** they copy a folder into `Drop here`, from any computer or phone that can reach the drive;
they don't need the app. It shows up under **Ready to edit** once it has finished copying. **Bring in** copies it into a
new video and leaves the originals alone. Files added later are offered as new files. Notes can be `.txt`, `.md`, `.rtf`
(TextEdit) or `.docx` (Word), not `.pages`.

Editing runs on the computer you are using, so the drive must be mounted as a normal folder (in Finder or File
Explorer). One computer at a time can work on a given video.

"Let Claude edit" uses the Claude Code installed and signed in on that computer, and sends it the transcript, your notes
and the names of your pictures, never the video or the pictures. Each person should use their own account. Everything else works without Claude.

To update, run the installer again. To remove it, delete the app and the `Rough Cut Engine` folder in
`~/Library/Application Support` (Mac) or `%LOCALAPPDATA%\Rough Cut` (Windows). Your videos are not touched.

## Use it from Claude Code

Start Claude Code in this repository and say:

> /edit-video Edit footage/my-clip.mov

Claude cuts it, shows you a storyboard, waits for your OK, then renders `projects/<name>/final.mp4`.
Open `projects/<name>/review.html` to play the rough cut and bring lines back.

## Set up without the app

Needs FFmpeg, Node 22.19+ and Python 3.10+ (on a Mac: `brew install ffmpeg node python`).

    cd video-studio && npm run setup

First use downloads the speech model from Hugging Face and the cutout model from GitHub. In a cloud session, the
environment's network must allow `huggingface.co` and `us.aws.cdn.hf.co`.

`footage/`, `projects/` and all renders are git-ignored.

## Built on

[HyperFrames](https://github.com/heygen-com/hyperframes), [faster-whisper](https://github.com/SYSTRAN/faster-whisper), FFmpeg,
[Paper Shaders](https://github.com/paper-design/shaders) for the moving backdrops (`backdrops.mjs`).
