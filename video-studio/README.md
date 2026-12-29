# Video studio

Give Claude Code a talking-head recording and get back an edited short: silence and bad takes cut, word-timed
captions, text behind your head, motion graphics and colour grades. Speech recognition, person cutout and
rendering all run on the machine Claude Code runs on, with no paid API.

## Use it

Start Claude Code in this repository and say:

> /edit-video Edit footage/my-clip.mov

Claude cuts it, shows you a storyboard, waits for your OK, then renders `projects/<name>/final.mp4`.
Open `projects/<name>/review.html` to play the rough cut and bring lines back.

## Set up

Needs FFmpeg, Node 22.19+ and Python 3.10+ (on a Mac: `brew install ffmpeg node python`).

    cd video-studio && npm run setup

First use downloads the speech model from Hugging Face and the cutout model from GitHub. In a cloud session, the
environment's network must allow `huggingface.co` and `us.aws.cdn.hf.co`.

`footage/`, `projects/` and all renders are git-ignored.

## Built on

[HyperFrames](https://github.com/heygen-com/hyperframes), [faster-whisper](https://github.com/SYSTRAN/faster-whisper), FFmpeg.
