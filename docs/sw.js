const name = "reedsplice-v1";
self.oninstall = (e) =>
  e.waitUntil(
    caches
      .open(name)
      .then((c) => c.addAll(["./", "index.html", "editor.js", "vosk.js"]))
      .then(() => self.skipWaiting()),
  );
self.onactivate = (e) => e.waitUntil(self.clients.claim());
self.onfetch = (e) => {
  const url = new URL(e.request.url);
  if (!url.href.startsWith(self.registration.scope)) return;
  e.respondWith(
    caches
      .open(name)
      .then(async (c) => (await c.match(e.request)) || fetch(e.request)),
  );
};
