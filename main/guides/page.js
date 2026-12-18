(function () {
  'use strict';
  var D = document, secs = [].slice.call(D.querySelectorAll('main>section')), menu = D.getElementById('menu'), q = D.getElementById('q'), hits = D.getElementById('hits'), text = null;
  D.body.classList.add('js');
  function owner(id) { var e = id && D.getElementById(id); return e ? e.closest('main>section') : null; }
  secs.forEach(function (s, i) {
    var a = secs[i - 1], b = secs[i + 1], n = D.createElement('div'); n.className = 'next';
    function to(x, l, r) { var e = D.createElement('a'); if (x) { e.href = '#' + x.id; e.textContent = l + x.dataset.t + r; } return e; }
    n.append(to(a, '← ', ''), to(b, '', ' →')); s.append(n);
  });
  function show() {
    var id = ''; try { id = decodeURIComponent(location.hash.slice(1)); } catch (e) {}
    var s = owner(id) || secs[0];
    secs.forEach(function (x) { x.classList.toggle('on', x === s); });
    [].forEach.call(menu.querySelectorAll('a'), function (a) { var on = a.getAttribute('href') === '#' + s.id; a.classList.toggle('on', on); if (on) { var li = a.closest('#menu>li'); [].forEach.call(menu.children, function (l) { l.classList.toggle('open', l === li); }); a.scrollIntoView({ block: 'nearest' }); } });
    var e = id && id !== s.id && D.getElementById(id); if (e) e.scrollIntoView(); else if (started) window.scrollTo(0, Math.min(window.scrollY, D.querySelector('.wrap').offsetTop));
    started = true;
  }
  var started = false; window.addEventListener('hashchange', show); show();
  function words() { return text || (text = secs.map(function (s) { return { s: s, t: s.textContent.replace(/\s+/g, ' ') }; })); }
  function mark(el, w) {
    [].forEach.call(D.querySelectorAll('main mark'), function (m) { m.replaceWith(m.textContent); }); if (!w) return;
    var it = D.createTreeWalker(el, NodeFilter.SHOW_TEXT), n, l = [], first = null; while ((n = it.nextNode())) if (n.data.toLowerCase().indexOf(w) >= 0) l.push(n);
    l.slice(0, 200).forEach(function (n) { var i = n.data.toLowerCase().indexOf(w), r = n.splitText(i); r.splitText(w.length); var m = D.createElement('mark'); m.textContent = r.data; r.replaceWith(m); first = first || m; });
    if (first) first.scrollIntoView({ block: 'center' });
  }
  function find() {
    var w = q.value.trim().toLowerCase(); hits.textContent = ''; hits.hidden = !w; menu.hidden = !!w; if (!w) { mark(null, ''); return; }
    var l = words().map(function (x) { var t = x.t.toLowerCase(), n = t.split(w).length - 1; return { x: x, n: n, r: (x.s.dataset.t.toLowerCase().indexOf(w) >= 0 ? 1000 : 0) + n, at: t.indexOf(w, x.s.dataset.t.length) }; }).filter(function (h) { return h.n; }).sort(function (a, b) { return b.r - a.r; }).slice(0, 60);
    if (!l.length) { var p = D.createElement('p'); p.textContent = 'Nothing found. Try a shorter word.'; hits.append(p); }
    l.forEach(function (h) {
      var a = D.createElement('a'), s = D.createElement('small'), f = Math.max(0, h.at - 35); a.href = '#' + h.x.s.id; a.textContent = h.x.s.dataset.t;
      if (h.at >= 0) { var m = D.createElement('mark'); m.textContent = h.x.t.slice(h.at, h.at + w.length); s.append((f ? '…' : '') + h.x.t.slice(f, h.at), m, h.x.t.slice(h.at + w.length, h.at + w.length + 60) + '…'); }
      a.append(s); a.addEventListener('click', function () { setTimeout(function () { mark(h.x.s, w); }, 30); }); hits.append(a);
    });
  }
  var t; q.addEventListener('input', function () { clearTimeout(t); t = setTimeout(find, 160); });
  D.addEventListener('keydown', function (e) { if ((e.ctrlKey && e.key.toLowerCase() === 'f') || (e.key === '/' && D.activeElement !== q)) { e.preventDefault(); q.focus(); q.select(); } if (e.key === 'Escape') { var b = D.getElementById('big'); if (b) b.remove(); } });
  D.addEventListener('click', function (e) {
    var b = D.getElementById('big'); if (b) { b.remove(); return; }
    var i = e.target; if (i.tagName !== 'IMG' || i.closest('.it,a,.cover') || i.classList.contains('cover') || i.naturalWidth < 60) return;
    b = D.createElement('button'); b.id = 'big'; b.setAttribute('aria-label', 'Close picture'); var c = D.createElement('img'); c.src = i.src; c.alt = i.alt; b.append(c); D.body.append(b); b.focus();
  });
})();
