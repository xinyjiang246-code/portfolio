#!/usr/bin/env python3
"""把 2D 单文件做成归档页：加一条 ARCHIVE 角标和回主站的链接。

读 eeeZora-双击打开.html，写 archive/index.html 和 deploy/archive/index.html。
"""
from pathlib import Path

ROOT = Path(__file__).parent
SRC = ROOT / 'eeeZora-双击打开.html'
OUTPUTS = [ROOT / 'archive' / 'index.html', ROOT / 'deploy' / 'archive' / 'index.html']

BAR = '''    <div id="archive-bar" style="position:fixed;left:14px;bottom:14px;z-index:9999;font:10px/1.45 'DM Mono','Courier New',monospace;letter-spacing:.12em;color:#e8dfd0;background:rgba(20,18,16,.8);border:1px solid rgba(232,223,208,.26);padding:9px 13px;max-width:calc(100vw - 28px);">
      ARCHIVE · 2025 版房间<br><a href="../" style="color:#f0c9a0;text-decoration:none">回到 3D 桌面 ↗</a>
    </div>
'''

src = SRC.read_text(encoding='utf-8')
src = src.replace(
    '<title>eeeZora — small things I notice, make, and test</title>',
    '<title>Archive · 一间会生长的房间（2025 版）</title>', 1)
if '</body>' not in src:
    raise SystemExit('找不到 </body>')
src = src.replace('</body>', BAR + '  </body>', 1)

for target in OUTPUTS:
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(src, encoding='utf-8')
    print(f'OK {target.relative_to(ROOT)}  {target.stat().st_size / 1024:.0f} KB')
