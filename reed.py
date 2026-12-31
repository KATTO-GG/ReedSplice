"""ReedSplice local speech editor."""

import argparse, json, re, secrets, shutil, subprocess, tempfile, webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


def run(*args):
    return subprocess.check_output(args, text=True, stderr=subprocess.STDOUT)


def recognize(src, model):
    from vosk import Model, KaldiRecognizer

    rec = KaldiRecognizer(Model(str(model)), 16000)
    rec.SetWords(True)
    words = []
    with subprocess.Popen(
        [
            "ffmpeg",
            "-v",
            "error",
            "-i",
            src,
            "-vn",
            "-ac",
            "1",
            "-ar",
            "16000",
            "-f",
            "s16le",
            "-",
        ],
        stdout=subprocess.PIPE,
    ) as p:
        while chunk := p.stdout.read(16000):
            if rec.AcceptWaveform(chunk):
                words.extend(json.loads(rec.Result()).get("result", []))
        words.extend(json.loads(rec.FinalResult()).get("result", []))
        if p.wait():
            raise ValueError("Audio decoding failed")
    return words


def suggest(words, digest=False):
    cuts = []
    tokens = [w["word"].lower() for w in words]
    for i, token in enumerate(tokens):

        def mark(a, b, label):
            cuts.append([words[a]["start"], words[b - 1]["end"], label])

        if token in {"um", "uh", "uhh", "umm", "erm", "hmm", "ah"}:
            mark(i, i + 1, "Filler")
        for n in range(min(24, (len(words) - i) // 2), 0, -1):
            if tokens[i : i + n] == tokens[i + n : i + 2 * n]:
                mark(i, i + n, "Repeat")
                break
        for j in range(i + 3, min(i + 18, len(words) - 1)):
            if words[j]["start"] - words[i]["start"] > 10:
                break
            if (
                tokens[i : i + 2] == tokens[j : j + 2]
                and (not i or tokens[i - 1] != tokens[j - 1])
                and tokens[i : i + 2] != tokens[i + 2 : i + 4]
            ):
                mark(i, j, "Restart")
                break
    if digest:
        groups = []
        for w in words:
            if (
                not groups
                or w["start"] - groups[-1][-1]["end"] > 0.45
                or len(groups[-1]) >= 30
            ):
                groups.append([])
            groups[-1].append(w)

        def score(g):
            return len({w["word"] for w in g if len(w["word"]) > 3})

        for group in sorted(groups, key=score)[: len(groups) // 2]:
            cuts.append([group[0]["start"], group[-1]["end"], "Digest"])
    return cuts


def analyze(src, model, digest, db, gap):
    meta = json.loads(
        run(
            "ffprobe",
            "-v",
            "error",
            "-show_format",
            "-show_streams",
            "-of",
            "json",
            src,
        )
    )
    duration = float(meta["format"]["duration"])
    video = any(
        s["codec_type"] == "video" and not s["disposition"]["attached_pic"]
        for s in meta["streams"]
    )
    log = run(
        "ffmpeg",
        "-nostats",
        "-i",
        src,
        "-vn",
        "-af",
        f"silencedetect=n={db}dB:d={gap}",
        "-f",
        "null",
        "-",
    )
    cuts = [
        [max(0, float(a) + 0.12), float(b) - 0.12, "Pause"]
        for a, b in re.findall(r"silence_start: (\S+).*?silence_end: (\S+)", log, re.S)
    ]
    words = recognize(src, model) if model else []
    return dict(
        name=src.name,
        duration=duration,
        video=video,
        words=words,
        cuts=sorted(cuts + suggest(words, digest)),
    )


def keep(duration, cuts):
    pos = 0
    clips = []
    for a, b in sorted(cuts):
        if not 0 <= a < b <= duration + 0.1:
            raise ValueError("Check cut bounds")
        if a - pos >= 0.05:
            clips.append((pos, a))
        pos = max(pos, b)
    if duration - pos >= 0.05:
        clips.append((pos, duration))
    if not clips:
        raise ValueError("Restore some media first")
    return clips


def render(src, clips, video, dest):
    graph, pads = [], []
    for i, (a, b) in enumerate(clips):
        if video:
            graph.append(f"[0:V:0]trim={a}:{b},setpts=PTS-STARTPTS[v{i}]")
            pads.append(f"[v{i}]")
        graph.append(f"[0:a:0]atrim={a}:{b},asetpts=PTS-STARTPTS[a{i}]")
        pads.append(f"[a{i}]")
    graph.append("".join(pads) + f"concat=n={len(clips)}:v={int(video)}:a=1")
    with tempfile.TemporaryDirectory(dir=dest.parent) as tmp:
        script = Path(tmp) / "graph.txt"
        script.write_text(";".join(graph))
        opts = (
            [
                "-c:v",
                "libx264",
                "-preset",
                "veryfast",
                "-threads",
                "3",
                "-pix_fmt",
                "yuv420p",
                "-c:a",
                "aac",
            ]
            if video
            else ["-c:a", "pcm_s16le"]
        )
        run(
            "ffmpeg",
            "-v",
            "error",
            "-n",
            "-i",
            src,
            "-filter_complex_threads",
            "2",
            "-filter_complex_script",
            script,
            *opts,
            dest,
        )


def edl(clips):
    def tc(frame):
        return "%02d:%02d:%02d:%02d" % (
            frame // 90000,
            frame // 1500 % 60,
            frame // 25 % 60,
            frame % 25,
        )

    lines = ["TITLE: ReedSplice", "FCM: NON-DROP FRAME", ""]
    pos = 0
    for i, (a, b) in enumerate(clips, 1):
        x, y = round(a * 25), round(b * 25)
        lines.append(
            f"{i:03}  AX       AA/V  C        {tc(x)} {tc(y)} {tc(pos)} {tc(pos+y-x)}"
        )
        pos += y - x
    return "\n".join(lines) + "\n"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("file", type=Path)
    parser.add_argument("--model", type=Path)
    parser.add_argument("--digest", action="store_true")
    parser.add_argument("--db", type=float, default=-36)
    parser.add_argument("--gap", type=float, default=0.65)
    parser.add_argument("--no-browser", action="store_true")
    args = parser.parse_args()
    src = args.file.resolve(strict=True)
    if args.digest and not args.model:
        parser.error("Digest requires --model")
    data = analyze(src, args.model, args.digest, args.db, max(0.3, args.gap))
    root = "/" + secrets.token_urlsafe(24) + "/"
    ext = ".mp4" if data["video"] else ".wav"
    with tempfile.TemporaryDirectory(dir=src.parent) as folder:
        preview = Path(folder) / ("review" + ext)

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass

            def reply(self, body, mime="application/json", status=200):
                self.send_response(status)
                self.send_header("Content-Type", mime)
                self.send_header("Content-Length", str(len(body)))
                self.send_header("Cache-Control", "no-store")
                self.send_header("Referrer-Policy", "no-referrer")
                self.end_headers()
                self.wfile.write(body)

            def do_GET(self):
                if self.path == root:
                    self.reply(
                        Path(__file__).with_name("index.html").read_bytes(),
                        "text/html; charset=utf-8",
                    )
                elif self.path == root + "data":
                    self.reply(json.dumps(data).encode())
                elif self.path == root + "play" and preview.exists():
                    self.send_response(200)
                    self.send_header(
                        "Content-Type", "video/mp4" if data["video"] else "audio/wav"
                    )
                    self.send_header("Content-Length", str(preview.stat().st_size))
                    self.send_header("Cache-Control", "no-store")
                    self.end_headers()
                    with preview.open("rb") as f:
                        shutil.copyfileobj(f, self.wfile)
                else:
                    self.send_error(404)

            def do_POST(self):
                if (
                    self.path not in [root + x for x in ("preview", "export", "edl")]
                    or self.headers.get("Origin") != origin
                ):
                    return self.send_error(403)
                try:
                    clips = keep(
                        data["duration"],
                        json.loads(
                            self.rfile.read(int(self.headers["Content-Length"]))
                        ),
                    )
                    if self.path == root + "preview":
                        preview.unlink(missing_ok=True)
                        render(src, clips, data["video"], preview)
                        result = "Preview ready"
                    else:
                        suffix = ".edl" if self.path == root + "edl" else ext
                        dest = src.with_name(
                            src.stem + "-cut-" + secrets.token_hex(4) + suffix
                        )
                        if suffix == ".edl":
                            with dest.open("x") as f:
                                f.write(edl(clips))
                        else:
                            render(src, clips, data["video"], dest)
                        result = "Saved beside source • " + dest.name
                    self.reply(json.dumps(result).encode())
                except Exception as e:
                    self.reply(json.dumps(str(e)[-500:]).encode(), status=400)

        with ThreadingHTTPServer(("127.0.0.1", 0), Handler) as server:
            origin = "http://127.0.0.1:" + str(server.server_port)
            print(origin + root, flush=True)
            if not args.no_browser:
                webbrowser.open(origin + root)
            try:
                server.serve_forever()
            except KeyboardInterrupt:
                pass


if __name__ == "__main__":
    main()
