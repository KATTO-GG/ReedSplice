# ReedSplice

**[Open the browser editor](https://katto-gg.github.io/ReedSplice/)** in current desktop Chrome or Edge. Choose a browser-decodable recording and select Analyze. First use downloads a 40 MB English model if speech is checked. Allow time for loading and additional space for the unpacked model. The service worker caches the app and model locally. The speech engine also uses IndexedDB. After the cached message and successful analysis you can reload offline. Each origin has separate storage. Clearing site data, private browsing or browser eviction can remove it. Your recording and transcript stay in memory.

Play edit skips cuts during playback. The built-in player controls also allow original playback. Save WAV produces 16 kHz PCM. Save WebM is experimental real-time capture in supported browsers. Keep the tab visible, do not seek or pause, and expect timing differences around joins. Stopping early saves a partial recording. EDL export uses 25 fps. Use desktop FFmpeg below for precise renders, unsupported codecs or large files. The web app decodes the entire source in memory.

The docs directory is a standalone static deployment for HTTPS or localhost. It includes Apache-licensed vosk-browser 0.0.8 and the independently licensed English model repacked as tar.gz. See [browser notices](docs/NOTICE.txt). Desktop dependencies remain separate. For local testing run `python -m http.server 8000 --directory docs` and visit http://localhost:8000/. Bump the service worker cache version after app changes.

A local, single-recording editor for spoken audio and video. Review suggested cuts in a browser, restore any suggestion, cut individual words or enter a time range. No account, usage counter, hosted inference, or GPU required. Original ReedSplice code is source-available under MIT + NO CLAUDE (MITNC-1.0). Third-party components retain their own licenses; previously distributed MIT copies retain their granted rights.

## Windows quick start

1. Extract the source ZIP onto a roomy drive. Put recordings in a writable folder with space for a preview and a separate export. Avoid a nearly full system drive.
2. Install [64-bit Python](https://www.python.org/downloads/windows/) with the py launcher (3.11 or 3.12 recommended) and [FFmpeg](https://ffmpeg.org/download.html#build-windows) with libx264. Add its bin folder to PATH. Check `py -3 --version`, `ffmpeg -version` and `ffprobe -version` in a new terminal.
3. For English speech recognition, double-click **Setup.cmd** once online. It places the virtual environment, pip temporary files and a verified 40 MB model download under this folder. Allow several hundred MB for setup and extracted files. Skip this step for silence and manual editing.
4. Drag a recording onto **Edit.cmd**. Choose C for cleanup or D for digest when prompted. Wait for the browser to open. If needed, copy the terminal URL into your browser on this computer.
5. Review orange cuts. Click a suggestion to toggle it. Overlaps remain cut until all covering suggestions are restored. Render preview to check the current edit, then export. Each export gets a unique name beside the source. Keep the terminal open until finished. Ctrl+C stops the local server and normally removes the preview. Closing abruptly may leave a temporary folder beside the source.

Edits live in the tab. Reloading resets them. Keep the private loopback URL to yourself. Use trusted local files with current media tools. No internet is needed after setup.

## Command line

Python 3.10+ with ffmpeg and ffprobe on PATH. Run from this folder.

```sh
python reed.py recording.wav --db -36 --gap 0.65
# Optional, in a virtual environment
python -m pip install vosk==0.3.45
# Download and unzip the English model linked below first
python reed.py interview.mp4 --model vosk-model-small-en-us-0.15
python reed.py interview.mp4 --model vosk-model-small-en-us-0.15 --digest
```

Silence detection keeps 120 ms at either edge. Raise the dB threshold toward zero for background noise. Speech analysis streams 16 kHz mono into Vosk. Word labels show source seconds and recognizer confidence. English filler matching, adjacent repeated phrases and nearby repeated openings produce suggestions. Digest additionally drops half the pause-separated groups (up to 30 words each) ranked by distinct longer words. This rough selection can lose important meaning. Check every edit.

## Limits

- One source, first audio track and first ordinary video stream. Use synchronized zero-based sources with even frame dimensions. MP4 H.264/AAC or PCM WAV output. No multicam, project persistence, subtitle preservation, breath classifier or color workflow.
- Preview renders the full edited recording. The FFmpeg graph scales with cut count. Long files with many cuts can be slow or memory intensive. No application time quota. Very short remnants under 50 ms are discarded. Frame rounding can change durations. Hard joins can click.
- Experimental CMX-style EDL assumes 25 fps, zero source timecode, AX reel and AA/V events. Relink manually. Audio-only events may need adjustment. No FCPXML. Premiere and Resolve import unverified.
- Windows launchers and laptop performance unverified. Tests ran on Linux.

## Reproduce the smoke test

Install Playwright for Python, run `python -m playwright install chromium` or point CHROME at a Chromium executable. Use FFmpeg with flite and libx264 and the Vosk environment above. Run `python smoke.py vosk-model-small-en-us-0.15` on Linux. The test synthesizes a hesitant boat narration, repeats a phrase, inserts silence and generates test video. It exercises the real CLI and browser, restore and undo, preview metadata, EDL and media export, decoding, duration and source hashes.

One cloud run on an AMD EPYC 7763 with headless Chromium took 2.80 s to analyze 8.64 s of MP4 including model load. Export took 0.24 s and produced 5.32 s. Silence-only WAV analysis took 0.26 s for 6.91 s and produced 5.13 s. Tiny synthetic examples only. The recognizer heard “um” as “and” and missed that filler. The filler rule was checked separately with known words. No listening-quality or real-world accuracy claim.

## Third-party notices

Dependencies are acquired separately. [Vosk API](https://github.com/alphacep/vosk-api) and [vosk-model-small-en-us-0.15](https://alphacephei.com/vosk/models/vosk-model-small-en-us-0.15.zip) are Apache 2.0 per the [model catalog](https://alphacephei.com/vosk/models). Setup compares SHA-256 against the archive observed during development. [FFmpeg](https://ffmpeg.org/legal.html) licensing depends on the build, generally GPL with libx264. [Python](https://docs.python.org/3/license.html) uses the PSF license. [Playwright](https://github.com/microsoft/playwright-python) is Apache 2.0 and only used in testing. No desktop binaries or recordings included.

Workflow research used the public [Pleofon manual](https://pleofon.ai/manual) and [terms](https://pleofon.ai/terms). Independent implementation. No affiliation or use of proprietary code, models or services.

## Site owner only

PublishDomain.cmd runs Wrangler with Node.js LTS and requires a Cloudflare account controlling the configured domain. The optional Worker serves the public GitHub Pages assets under a second origin. It accepts GET and HEAD for a fixed list of static files. Visitors do not need to install or run this script. Forks should update the origin, domain and Worker name first.
