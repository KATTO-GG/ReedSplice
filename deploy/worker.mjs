// Only proxy public application assets. Never forward client headers or bodies.
const assets = new Set(['/', '/index.html', '/editor.js', '/sw.js', '/vosk.js',
  '/english-015.tar.gz', '/NOTICE.txt', '/Apache.txt', '/LICENSE.txt'])
export default {
  async fetch(request) {
    const path = new URL(request.url).pathname
    if (!['GET', 'HEAD'].includes(request.method)) return new Response(null, {status:405})
    if (!assets.has(path)) return new Response(null, {status:404})
    return fetch('https://katto-gg.github.io/ReedSplice' + path, {
      method: request.method, redirect: 'manual'
    })
  }
}
