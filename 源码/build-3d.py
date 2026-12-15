#!/usr/bin/env python3
"""把 3D 小样打包成可离线打开的 HTML。

- esbuild 打成 iife + minify（--charset=utf8 保证中文不被转义）
- 默认只产出 demo3d.html（主的这一份），改样式/内容时跑这个就行
- 要发布时加 --release：另外写 deploy/index.html
"""
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).parent          # 源码/
PROJECT = ROOT.parent                 # 项目根目录
SRC = ROOT / 'src' / 'demo3d.ts'
MAIN = PROJECT / 'demo3d.html'
RELEASE = [PROJECT / 'deploy' / 'index.html']
OUTPUTS = [MAIN, *RELEASE] if '--release' in sys.argv else [MAIN]

esbuild = ROOT / 'node_modules' / '.bin' / 'esbuild'
if not esbuild.exists():
    sys.exit('esbuild 不在 node_modules/.bin 里，先 npm i')

res = subprocess.run(
    [str(esbuild), str(SRC), '--bundle', '--format=iife', '--minify', '--charset=utf8',
     '--target=es2020', '--loader:.ts=ts'],
    capture_output=True, text=True,
)
if res.returncode != 0:
    sys.exit('esbuild 失败:\n' + res.stderr)

js = res.stdout
html = MAIN.read_text(encoding='utf-8')
# Keep the standalone page as the editable HTML shell. The bundled app script
# is always the last script element in this document.
script_start = html.rfind('<script>')
script_end = html.rfind('</script>')
if script_start < 0 or script_end < script_start:
    sys.exit(f'{MAIN.name} 里找不到内嵌主脚本')
script_end += len('</script>')
out = html[:script_start] + '<script>\n' + js + '\n</script>' + html[script_end:]

for target in OUTPUTS:
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(out, encoding='utf-8')
    print(f'OK {target.relative_to(PROJECT)}  {target.stat().st_size / 1024:.0f} KB')
