"""Reduce webOS file opens on the way to the first grid. No private data."""
from pathlib import Path
import sys,re
root=Path(sys.argv[1])
s=Path('app/index.html').read_text()
def js(m):
 name=m.group(1)
 if name in ('access.js','kb.js'):return m.group(0)
 src=Path('app',name).read_text()
 if '</script' in src.lower():raise ValueError('unsafe script close in '+name)
 return '<script>\n'+src+'\n</script>'
def css(m):
 source=Path('app',m.group(1)).read_text()
 if '</style' in source.lower():raise ValueError('unsafe style close')
 return '<style>\n'+source+'\n</style>'
s=re.sub(r'<script src="([a-z]+\.js)"></script>',js,s)
s=re.sub(r'<link rel="stylesheet" href="([a-z]+\.css)">',css,s)
assert s.count('script src="')==2 and 'src="access.js"' in s
assert not (root/'access.js').exists()
(root/'index.html').write_text(s)

# Keep store data and optional panels outside the first-render parser path.
bundle=['collection.js','catalogue.js','shop.js','find.js']
(root/'panels.js').write_text('\n;\n'.join(Path('app',f).read_text() for f in bundle))
