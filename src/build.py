"""Assemble sound-plate.html (one self-contained file) from the parts in this folder."""
import json
from pathlib import Path
here = Path(__file__).resolve().parent
r = lambda f: (here / f).read_text(encoding='utf-8')
code = ('const MODES=' + r('modes.json') + ';\nconst WORKER=' + json.dumps(r('worker.js')).replace('</', '<\\/') + ';\n'
        + r('gpu.js') + r('app.js'))
(here.parent / 'sound-plate.html').write_text(r('page.html').replace('/*CODE*/', code), encoding='utf-8', newline='\n')
