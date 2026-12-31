const $ = (id) => document.getElementById(id),
  d = { cuts: [], words: [], duration: 0 };
let buffer, model, url;
const player = $("player");
let cuts = d.cuts.map((c) => [...c, true]),
  past = [],
  future = [];
const say = (s) => ($("status").textContent = s);
function edit(next) {
  past.push(cuts);
  future = [];
  cuts = next;
  draw();
}
$("undo").onclick = () => {
  future.push(cuts);
  cuts = past.pop();
  draw();
};
$("redo").onclick = () => {
  past.push(cuts);
  cuts = future.pop();
  draw();
};
$("restore").onclick = () => edit(cuts.map(([a, b, l]) => [a, b, l, false]));
function add(a, b, l) {
  if (!(a >= 0 && a < b && b <= d.duration))
    return say("Choose a range within the recording.");
  edit([...cuts, [a, b, l, true]].sort((x, y) => x[0] - y[0]));
}
$("add").onclick = () =>
  add($("start").valueAsNumber, $("end").valueAsNumber, "Manual");
const active = () => cuts.filter((c) => c[3]).map(([a, b]) => [a, b]);
function draw() {
  stop();
  say("");
  $("undo").disabled = !past.length;
  $("redo").disabled = !future.length;
  for (const id of ["words", "track", "list"]) $(id).replaceChildren();
  let pos = 0,
    total = 0;
  const ranges = active();
  for (const [a, b] of ranges) {
    total += Math.max(0, b - Math.max(a, pos));
    pos = Math.max(pos, b);
    let bar = document.createElement("i");
    bar.style.left = (a / d.duration) * 100 + "%";
    bar.style.width = ((b - a) / d.duration) * 100 + "%";
    $("track").append(bar);
  }
  $("summary").textContent =
    d.duration.toFixed(2) +
    "s source　→　" +
    (d.duration - total).toFixed(2) +
    "s estimated";
  cuts.forEach(([a, b, l, on], i) => {
    let el = document.createElement("button");
    el.textContent =
      (on ? "− Cut" : "✓ Keep") +
      "　" +
      l +
      "　" +
      a.toFixed(2) +
      " – " +
      b.toFixed(2);
    if (on) el.style.color = "#ffa28b";
    el.onclick = () => edit(cuts.map((c, j) => (j === i ? [a, b, l, !on] : c)));
    $("list").append(el);
  });
  if (!d.words.length)
    $("words").textContent =
      "No words available. Load a Vosk model for transcription.";
  let j = 0;
  for (const w of d.words) {
    while (j < ranges.length && ranges[j][1] <= w.start) j++;
    let el = document.createElement("button"),
      info = document.createElement("small");
    el.textContent = w.word;
    info.textContent =
      w.start.toFixed(2) + "s · " + Math.round(w.conf * 100) + "%";
    el.append(info);
    if (ranges[j]?.[0] < w.end) el.className = "cut";
    el.onclick = () => add(w.start, w.end, "Word");
    $("words").append(el);
  }
}
const path = new URL("english-015.tar.gz", location.href).href;
const ready = navigator.serviceWorker
  .register("./sw.js")
  .then(() => navigator.serviceWorker.ready);
async function cached() {
  const c = await caches.open("reedsplice-v1");
  if (await c.match(path))
    $("cache").textContent = "✓ English model cached on this device";
  return c;
}
cached().catch(() =>
  say("Storage unavailable. Disable speech to use pause detection."),
);
async function transcribe(samples) {
  await ready;
  const cache = await cached();
  if (!(await cache.match(path))) {
    say("Downloading English model…");
    await cache.add(path);
    await cached();
  }
  say("Loading local speech engine…");
  model ??= await Vosk.createModel(path);
  const rec = new model.KaldiRecognizer(16000);
  rec.setWords(true);
  let words = [],
    pos = 0;
  return new Promise((resolve, reject) => {
    rec.on("error", (e) => reject(Error(e.error)));
    function step(e) {
      if (e?.result?.result) words.push(...e.result.result);
      if (pos > samples.length) {
        rec.remove();
        resolve(words);
        return;
      }
      if (pos === samples.length) {
        pos++;
        rec.retrieveFinalResult();
        return;
      }
      say("Transcribing · " + Math.floor((100 * pos) / samples.length) + "%");
      const end = Math.min(pos + 8000, samples.length);
      rec.acceptWaveformFloat(samples.subarray(pos, end), 16000);
      pos = end;
    }
    rec.on("result", step);
    rec.on("partialresult", step);
    step();
  });
}
function suggest(x, w) {
  let out = [],
    start = null;
  for (let i = 0; i <= x.length; i += 320) {
    let power = 0;
    for (let j = i; j < i + 320 && j < x.length; j++) power += x[j] * x[j];
    if (power / 320 < 0.00025) start ??= i;
    if (start !== null && (power / 320 >= 0.00025 || i + 320 >= x.length)) {
      if (i - start > 10400)
        out.push([start / 16000 + 0.12, i / 16000 - 0.12, "Pause", true]);
      start = null;
    }
  }
  const t = w.map((v) => v.word);
  const mark = (i, j, label) =>
    out.push([w[i].start, w[j - 1].end, label, true]);
  let groups = [];
  for (let i = 0; i < w.length; i++) {
    if (/^(um+|uh+|erm|hmm|ah)$/.test(t[i])) mark(i, i + 1, "Filler");
    for (let n = Math.min(24, Math.floor((w.length - i) / 2)); n; n--) {
      if (
        t[i] === t[i + n] &&
        t.slice(i, i + n).every((v, k) => v === t[i + n + k])
      ) {
        mark(i, i + n, "Repeat");
        break;
      }
    }
    for (
      let j = i + 3;
      j < Math.min(i + 18, w.length - 1) && w[j].start - w[i].start < 10;
      j++
    ) {
      if (
        t[i] === t[j] &&
        t[i + 1] === t[j + 1] &&
        (!i || t[i - 1] !== t[j - 1]) &&
        (t[i] !== t[i + 2] || t[i + 1] !== t[i + 3])
      ) {
        mark(i, j, "Restart");
        break;
      }
    }
    if (!i || w[i].start - w[i - 1].end > 0.45 || groups.at(-1).length >= 30)
      groups.push([]);
    groups.at(-1).push(i);
  }
  if ($("digest").checked) {
    const score = (g) =>
      new Set(g.map((i) => t[i]).filter((v) => v.length > 3)).size;
    for (const g of groups
      .sort((a, b) => score(a) - score(b))
      .slice(0, groups.length >> 1))
      mark(g[0], g.at(-1) + 1, "Digest");
  }
  return out.sort((a, b) => a[0] - b[0]);
}
$("analyze").onclick = async () => {
  const file = $("file").files[0];
  if (!file) return say("Choose a recording first.");
  if ($("digest").checked && !$("speech").checked)
    return say("Enable English speech for digest.");
  $("analyze").disabled = true;
  $("workspace").hidden = true;
  player.pause();
  try {
    say("Decoding audio…");
    const ctx = new OfflineAudioContext(1, 1, 16000);
    buffer = await ctx.decodeAudioData(await file.arrayBuffer());
    const mono = new Float32Array(buffer.length);
    for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
      const x = buffer.getChannelData(ch);
      for (let i = 0; i < x.length; i++)
        mono[i] += x[i] / buffer.numberOfChannels;
    }
    d.duration = buffer.duration;
    d.words = $("speech").checked ? await transcribe(mono) : [];
    cuts = suggest(mono, d.words);
    past = [];
    future = [];
    if (url) URL.revokeObjectURL(url);
    player.src = url = URL.createObjectURL(file);
    player.hidden = false;
    $("webm").hidden =
      !file.type.startsWith("video/") ||
      !player.captureStream ||
      !window.MediaRecorder;
    $("title").textContent = file.name;
    $("workspace").hidden = false;
    draw();
  } catch (e) {
    say(
      "Analysis failed. Try a browser-compatible WAV or WebM, or disable speech. " +
        e,
    );
  } finally {
    $("analyze").disabled = false;
  }
};
function clips() {
  let pos = 0,
    out = [];
  for (const [a, b] of active()) {
    if (a - pos > 0.01) out.push([pos, a]);
    pos = Math.max(pos, b);
  }
  if (d.duration - pos > 0.01) out.push([pos, d.duration]);
  if (!out.length) throw Error("Restore some media first.");
  return out;
}
function save(blob, ext) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "ReedSplice-cut." + ext;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
$("export").onclick = () => {
  try {
    const ranges = clips().map((r) => r.map((v) => Math.round(v * 16000)));
    const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) =>
      buffer.getChannelData(i),
    );
    const stride = channels.length * 2,
      size = stride * ranges.reduce((n, [a, b]) => n + b - a, 0);
    const view = new DataView(new ArrayBuffer(44 + size));
    const tag = (p, s) =>
      [...s].forEach((v, i) => view.setUint8(p + i, v.charCodeAt(0)));
    const u = (p, v) => view.setUint32(p, v, true),
      h = (p, v) => view.setUint16(p, v, true);
    tag(0, "RIFF");
    u(4, 36 + size);
    tag(8, "WAVEfmt ");
    u(16, 16);
    h(20, 1);
    h(22, channels.length);
    u(24, 16000);
    u(28, 16000 * stride);
    h(32, stride);
    h(34, 16);
    tag(36, "data");
    u(40, size);
    let p = 44;
    for (const [a, b] of ranges)
      for (let i = a; i < b; i++)
        for (const x of channels) {
          view.setInt16(p, 32767 * Math.max(-1, Math.min(1, x[i])), true);
          p += 2;
        }
    save(new Blob([view.buffer], { type: "audio/wav" }), "wav");
  } catch (e) {
    say(e.message);
  }
};
$("edl").onclick = () => {
  const tc = (f) =>
    [
      Math.floor(f / 90000),
      Math.floor(f / 1500) % 60,
      Math.floor(f / 25) % 60,
      f % 25,
    ]
      .map((n) => String(n).padStart(2, "0"))
      .join(":");
  let pos = 0;
  try {
    const lines = clips().map(([a, b], i) => {
      const x = Math.round(a * 25),
        y = Math.round(b * 25);
      const line =
        String(i + 1).padStart(3, "0") +
        "  AX       AA/V  C        " +
        [x, y, pos, pos + y - x].map(tc).join(" ");
      pos += y - x;
      return line;
    });
    save(
      new Blob([
        "TITLE: ReedSplice\nFCM: NON-DROP FRAME\n\n" + lines.join("\n") + "\n",
      ]),
      "edl",
    );
  } catch (e) {
    say(e.message);
  }
};
let playing = false,
  recorder;
function stop() {
  playing = false;
  player.pause();
  if (recorder?.state === "recording") recorder.stop();
  $("preview").textContent = "▶ Play edit";
}
function tick() {
  if (!playing) return;
  if (player.ended || player.currentTime >= d.duration) {
    stop();
    return;
  }
  if (!player.seeking) {
    const range = active().find(
      ([a, b]) => player.currentTime >= a && player.currentTime < b,
    );
    if (range) player.currentTime = range[1];
  }
  requestAnimationFrame(tick);
}
async function play(record) {
  if (playing) {
    stop();
    return;
  }
  try {
    player.currentTime = clips()[0][0];
    await player.play();
    if (record) {
      const parts = [];
      recorder = new MediaRecorder(player.captureStream(), {
        mimeType: "video/webm",
      });
      recorder.ondataavailable = (e) => parts.push(e.data);
      recorder.onstop = () => {
        save(new Blob(parts, { type: "video/webm" }), "webm");
        say("Recording saved");
      };
      recorder.start();
      say("Recording in real time. Keep this tab visible.");
    }
    playing = true;
    $("preview").textContent = "Stop";
    tick();
  } catch (e) {
    stop();
    say(e.message);
  }
}
player.onended = stop;
$("preview").onclick = () => play(false);
$("webm").onclick = () => play(true);
