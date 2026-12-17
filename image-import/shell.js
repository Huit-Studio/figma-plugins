// Huit Image Import: the installed shell.
// It shows a small loader that fetches the current app (ui.html and main.js) from the
// Huit-Studio/figma-plugins repo, then runs it. If that fails, the copy built into this
// file runs instead, so the plugin always opens.
var SHELL = 1;
var BUILT_IN = '__BUILT_IN_VERSION__';
figma.showUI(__uiFiles__.loader, { width: 400, height: 570 });
var booted = false;
figma.ui.onmessage = function (msg) {
  if (booted || !msg || msg.type !== 'boot') return;
  booted = true;
  var ok = false;
  if (msg.main && msg.ui && (msg.minShell || 1) <= SHELL) {
    try { (new Function('figma', '__ui__', '__version__', msg.main))(figma, msg.ui, msg.label); ok = true; }
    catch (e) { ok = false; }
  }
  if (!ok) {
    var why = msg.main ? ((msg.minShell || 1) > SHELL ? ' · built-in copy. This update needs a new download of the plugin folder.' : ' · built-in copy, the update could not run') : ' · built-in copy, could not reach the update server';
    bundledMain(figma, __uiFiles__.app, 'v' + BUILT_IN + why);
  }
};
figma.ui.postMessage({ type: 'shell', shell: SHELL });
function bundledMain(figma, __ui__, __version__) {
/*__MAIN__*/
}
