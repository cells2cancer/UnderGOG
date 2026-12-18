'use strict';
module.exports = nativeImage => {
  // Cuts transparent margins off a logo. Returns null when the picture has no transparency at all.
  function trimLogo(png) {
    const im = nativeImage.createFromBuffer(png); if (im.isEmpty()) return png;
    const { width: w, height: h } = im.getSize(), b = im.toBitmap(); if (b.length !== w * h * 4) return png;
    let x0 = w, y0 = h, x1 = -1, y1 = -1, solid = 0;
    for (let y = 0, i = 3; y < h; y++) for (let x = 0; x < w; x++, i += 4) { const a = b[i]; if (a > 12) { if (a > 250) solid++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } }
    if (x1 < 0 || solid > w * h * 0.97) return null;
    return im.crop({ x: x0, y: y0, width: x1 - x0 + 1, height: y1 - y0 + 1 }).toPNG();
  }
  return trimLogo;
};
