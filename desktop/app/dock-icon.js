// The icon's wigwags flash for as long as the program is open: the Dock icon on a Mac, the taskbar's on Windows.
// Each lamp comes on about 48 times a minute, the rate of the real runway guard lights (45 to 50).
const path = require('path');
const HALF = 625;      // milliseconds a lamp is lit
module.exports = function wigwag(show, nativeImage) {
  const [a, b] = ['wig-a.png', 'wig-b.png'].map(f => nativeImage.createFromPath(path.join(__dirname, f)));
  if (a.isEmpty() || b.isEmpty()) return () => { };
  let n = 0; const id = setInterval(() => { n ^= 1; try { show(n ? b : a); } catch (e) { clearInterval(id); } }, HALF);
  return () => { clearInterval(id); try { show(a); } catch (e) { } };      // it ends on the icon itself
};
