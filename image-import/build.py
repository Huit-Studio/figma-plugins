"""Rebuilds the installable folder (plugin/) from the app (app/).

Run after changing app/main.js or app/ui.html, so the built-in copy matches:
    python3 image-import/build.py
People who already have the plugin do not need the new folder: they get app/ from
the main branch the next time they run it.
"""
import json, pathlib
here = pathlib.Path(__file__).parent
main = (here / 'app' / 'main.js').read_text(encoding='utf-8')
version = json.loads((here / 'app' / 'version.json').read_text(encoding='utf-8'))['version']
shell = (here / 'shell.js').read_text(encoding='utf-8')
assert '/*__MAIN__*/' in shell
(here / 'plugin' / 'code.js').write_text(shell.replace('__BUILT_IN_VERSION__', version).replace('/*__MAIN__*/', main), encoding='utf-8')
(here / 'plugin' / 'ui.html').write_text((here / 'app' / 'ui.html').read_text(encoding='utf-8'), encoding='utf-8')
print('built plugin/ at', version)
