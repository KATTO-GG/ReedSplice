"""Developer smoke test. Requires Chromium, Playwright, FFmpeg with flite and a Vosk model."""

import os, hashlib, json, signal, subprocess, sys, tempfile, time
from pathlib import Path
from playwright.sync_api import sync_playwright
from reed import suggest, keep, run


def test_rules():
    words = [
        dict(word=w, start=i, end=i + 0.8)
        for i, w in enumerate("um we have blue we have green".split())
    ]
    assert suggest(words) == [[0, 0.8, "Filler"], [1, 3.8, "Restart"]]
    assert keep(8, [[1, 4], [3, 5]]) == [(0, 1), (5, 8)]


def check(folder, model, video):
    src = folder / ("speech.mp4" if video else "voice.wav")
    speech = "flite=text='Um. We can we can build a boat.':voice=slt[a];anullsrc=d=1.6[b];flite=text='We can build a boat. Today we sail across the lake.':voice=slt[c];[a][b][c]concat=n=3:v=0:a=1"
    run(
        "ffmpeg",
        "-loglevel",
        "error",
        *(["-f", "lavfi", "-i", "testsrc2=s=320x180:r=25"] if video else []),
        "-f",
        "lavfi",
        "-i",
        speech,
        *(
            ["-shortest", "-c:v", "libx264", "-threads", "2", "-c:a", "aac"]
            if video
            else []
        ),
        src
    )
    original = hashlib.sha256(src.read_bytes()).digest()
    start = time.monotonic()
    p = subprocess.Popen(
        [
            sys.executable,
            "reed.py",
            src,
            "--no-browser",
            *(["--model", model] if video else []),
        ],
        stdout=subprocess.PIPE,
        text=True,
    )
    try:
        url = p.stdout.readline().strip()
        print(src.name, "analysis", round(time.monotonic() - start, 2), flush=True)
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=os.getenv("CHROME"))
            page = browser.new_page()
            page.on("pageerror", lambda err: print(err))
            page.goto(url)
            page.wait_for_selector("#list button", timeout=5000)
            print(page.inner_text("#list"))
            assert "Pause" in page.inner_text("#list")
            if video:
                assert "Repeat" in page.inner_text("#list")
                print(page.inner_text("#words"))
            before = page.inner_text("#summary")
            page.click("#restore")
            assert page.inner_text("#summary") != before
            page.click("#undo")
            assert page.inner_text("#summary") == before
            for action in ["preview", "edl", "export"]:
                start = time.monotonic()
                with page.expect_response(url + action) as response:
                    page.click("#" + action)
                print(action, response.value.text(), round(time.monotonic() - start, 2))
                assert response.value.ok
                if action == "preview":
                    page.wait_for_function(
                        'document.querySelector("video").readyState>=1', timeout=5000
                    )
            browser.close()
        output = next(folder.glob(src.stem + "-cut-*" + src.suffix))
        run("ffmpeg", "-v", "error", "-xerror", "-i", output, "-f", "null", "-")
        info = json.loads(
            run(
                "ffprobe",
                "-v",
                "error",
                "-show_format",
                "-show_streams",
                "-of",
                "json",
                output,
            )
        )
        print(before, info["format"]["duration"])
        assert len(info["streams"]) == 1 + video
        assert (
            abs(
                float(info["format"]["duration"])
                - float(before.split("→")[1].split("s")[0])
            )
            < 0.15
        )
        assert hashlib.sha256(src.read_bytes()).digest() == original
    finally:
        p.send_signal(signal.SIGINT)
        p.wait(timeout=5)


if __name__ == "__main__":
    test_rules()
    with tempfile.TemporaryDirectory() as tmp:
        for video in [True, False]:
            check(Path(tmp), sys.argv[1], video)
