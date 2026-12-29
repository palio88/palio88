"""Installs Rough Cut for the current user. Run through "Install on Mac.command" or "Install on Windows.bat".

No admin rights: Python, Node, FFmpeg and Electron all go in one private folder.
"""
import json, os, plistlib, shutil, subprocess, sys
from pathlib import Path

SRC, HOME, MAC, WIN = Path(__file__).resolve().parent, Path.home(), sys.platform == "darwin", os.name == "nt"
BASE = (HOME / "Library/Application Support/Rough Cut Engine" if MAC else
        Path(os.environ["LOCALAPPDATA"]) / "Rough Cut" if WIN else HOME / ".local/share/rough-cut")
ENGINE = BASE / "engine"
VENV = ENGINE / ".venv"
PY = VENV / ("Scripts/python.exe" if WIN else "bin/python")
ENV = {**os.environ, "DO_NOT_TRACK": "1", "NODE_USE_ENV_PROXY": "1", "HF_HUB_DISABLE_XET": "1", "PYTHONUTF8": "1"}


def step(n, text):
    print(f"\n[{n}/6] {text}", flush=True)


def run(*cmd, **kw):
    subprocess.run([str(c) for c in cmd], check=True, env=ENV, **kw)


def main():
    uv = os.environ.get("UV") or shutil.which("uv")
    step(1, "Copying Rough Cut")
    ENGINE.mkdir(parents=True, exist_ok=True)
    for f in ("studio.py", "transcribe.py", "package.json", "package-lock.json", "requirements.txt"):
        shutil.copy(SRC / f, ENGINE / f)
    shutil.copytree(SRC / "app", ENGINE / "app", dirs_exist_ok=True)

    step(2, "Installing the speech tools")
    run(uv, "venv", "--allow-existing", "--python", "3.12", VENV)
    run(uv, "pip", "install", "--python", PY, "-r", ENGINE / "requirements.txt", "nodejs-wheel-binaries>=22.19,<23", "numpy")
    pkg = Path(subprocess.check_output([str(PY), "-c", "import nodejs_wheel; print(nodejs_wheel.__path__[0])"], text=True).strip())
    node = next(p for p in (pkg / "bin/node", pkg / "node.exe") if p.exists())
    npm = next(pkg.rglob("npm/bin/npm-cli.js"))
    # HyperFrames also calls `npm` by name, so put small launchers next to node.
    tools = ENGINE / "tools"
    tools.mkdir(exist_ok=True)
    for name, js in (("npm", npm), ("npx", npm.with_name("npx-cli.js"))):
        if WIN:
            (tools / f"{name}.cmd").write_text(f'@"{node}" "{js}" %*\r\n')
        else:
            (tools / name).write_text(f'#!/bin/sh\nexec "{node}" "{js}" "$@"\n')
            (tools / name).chmod(0o755)
    ENV["PATH"] = os.pathsep.join([str(tools), str(node.parent), ENV.get("PATH", "")])

    step(3, "Installing the video tools (the longest step)")
    run(node, npm, "ci", "--no-audit", "--no-fund", cwd=ENGINE)
    nm = ENGINE / "node_modules"
    which = lambda m: subprocess.check_output([str(node), "-p", f"const x=require('{m}');x.path||x"], cwd=ENGINE, text=True).strip()
    ffmpeg, ffprobe = Path(which("ffmpeg-static")), Path(which("ffprobe-static"))
    if not ffmpeg.exists():
        sys.exit("FFmpeg did not download. Check your internet connection and run this again.")
    paths = [str(tools), str(node.parent), str(ffmpeg.parent), str(ffprobe.parent)]
    (ENGINE / "paths.json").write_text(json.dumps(paths))
    ENV["PATH"] = os.pathsep.join(paths + [os.environ.get("PATH", "")])

    step(4, "Downloading the speech and picture models")
    run(PY, "-c", "from faster_whisper import WhisperModel; WhisperModel('small.en', device='cpu', compute_type='int8')")
    run(node, nm / "hyperframes/bin/hyperframes.mjs", "browser", "ensure")
    blank = ENGINE / "warmup.png"
    run(ffmpeg, "-v", "error", "-y", "-f", "lavfi", "-i", "color=gray:s=320x320", "-frames:v", "1", blank)
    run(node, nm / "hyperframes/bin/hyperframes.mjs", "remove-background", blank, "-o", ENGINE / "warmup-out.png")

    step(5, "Building the app")
    edir = BASE / "electron"
    edir.mkdir(exist_ok=True)
    (edir / "package.json").write_text('{"private":true}')
    run(node, npm, "install", "electron@45.8.2", "--no-audit", "--no-fund", cwd=edir)
    dist = edir / "node_modules/electron/dist"
    if not dist.exists():
        run(node, edir / "node_modules/electron/install.js")

    def put_app(res):
        shutil.copytree(SRC / "app", res / "app", dirs_exist_ok=True)
        (res / "app/engine.json").write_text(json.dumps({"engine": str(ENGINE)}))

    if MAC:
        target = HOME / "Applications/Rough Cut.app"
        target.parent.mkdir(exist_ok=True)
        if target.exists():
            shutil.rmtree(target)  # an earlier install of this same app
        shutil.copytree(dist / "Electron.app", target, symlinks=True)
        put_app(target / "Contents/Resources")
        shutil.copy(SRC / "app/icon.icns", target / "Contents/Resources/electron.icns")
        plist = target / "Contents/Info.plist"
        info = plistlib.loads(plist.read_bytes())
        info.update(CFBundleName="Rough Cut", CFBundleDisplayName="Rough Cut", CFBundleIdentifier="local.roughcut.app",
                    NSNetworkVolumesUsageDescription="Rough Cut keeps your videos on your shared drive.",
                    NSRemovableVolumesUsageDescription="Rough Cut can keep your videos on an external drive.")
        plist.write_bytes(plistlib.dumps(info))
        run("codesign", "--force", "--deep", "--sign", "-", target)
        opener = ["open", str(target)]
    elif WIN:
        target = BASE / "app"
        shutil.copytree(dist, target, dirs_exist_ok=True)
        put_app(target / "resources")
        exe = target / "Rough Cut.exe"
        shutil.copy(target / "electron.exe", exe)
        ps = "$s=New-Object -ComObject WScript.Shell;foreach($d in 'Desktop','Programs'){" \
             "$l=$s.CreateShortcut((Join-Path $s.SpecialFolders.Item($d) 'Rough Cut.lnk'));$l.TargetPath=$env:RC_EXE;" \
             "$l.IconLocation=$env:RC_ICO;$l.Save()}"
        ENV.update(RC_EXE=str(exe), RC_ICO=str(target / "resources/app/icon.ico"))
        run("powershell", "-NoProfile", "-Command", ps)
        opener = [str(exe)]
    else:
        target = BASE / "app"
        shutil.copytree(dist, target, dirs_exist_ok=True)
        put_app(target / "resources")
        opener = [str(target / "electron")]

    step(6, "Checking everything works")
    run(PY, ENGINE / "studio.py", "doctor")
    print(f"\nDone. Rough Cut is installed: {target}")
    if "--no-open" not in sys.argv:
        subprocess.Popen(opener, start_new_session=True)


if __name__ == "__main__":
    try:
        main()
    except subprocess.CalledProcessError as e:
        sys.exit(f"\nThat step failed ({e.returncode}). Check your internet connection and run the installer again; it picks up where it left off.")
