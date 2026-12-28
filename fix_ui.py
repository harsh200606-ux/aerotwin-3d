import re
from pathlib import Path

def patch(path, changes):
    file = Path(path)
    text = file.read_text(encoding="utf-8")
    backup = Path(path + ".bak")
    if not backup.exists():
        backup.write_text(text, encoding="utf-8")
    for name, pattern, new in changes:
        text, n = re.subn(pattern, lambda m: new, text, flags=re.DOTALL)
        print(f"{name}: {'done' if n else 'NOT FOUND'}")
    file.write_text(text, encoding="utf-8")

patch("frontend/src/App.tsx", [
    ("legend", r'<div className="legend-scale".*?</div>',
     '<span className="panel-meta">HPC tints amber, then red, as predicted RUL falls</span>'),
    ("end RUL label", r"Final RUL \{", "True end RUL {"),
    ("header dot", r"style=\{\{ backgroundColor: status\.color \}\}",
     'style={{ backgroundColor: now ? status.color : "#64748b" }}'),
])

patch("frontend/src/TurbofanTwin.tsx", [
    ("hover label", r'<div className="text-\[11px\] text-slate-300">.*?</div>',
     """<div>
              {healthMap[activeLabel] === undefined
                ? "Not assessed"
                : `Health Index: ${Math.round(healthMap[activeLabel]! * 100)}% (interpreted)`}
            </div>"""),
])