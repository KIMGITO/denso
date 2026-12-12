#!/usr/bin/env python3
"""Builds editable Word files (.docx) from the Markdown masters in documentation/current/ and
documentation/public/, with the screenshots embedded. Output: <folder>/docx/<name>.docx.

Needs: Python 3 with `markdown`, and LibreOffice (soffice).   python3 documentation/tools/build_current_docx.py
"""
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

import markdown

ROOT = Path(__file__).resolve().parents[2]
FOLDERS = [ROOT / "documentation" / "current", ROOT / "documentation" / "public"]
CSS = ("body{font-family:Arial;font-size:10pt} h1{color:#7a4a00} h2{color:#1d1d1f} table{border-collapse:collapse}"
       " td,th{border:1px solid #bbb;padding:3px} th{background:#ffc83d} img{width:16cm}")


def main() -> int:
    soffice = shutil.which("soffice") or sys.exit("LibreOffice (soffice) is needed.")
    for folder in FOLDERS:
        out = folder / "docx"
        out.mkdir(exist_ok=True)
        with tempfile.TemporaryDirectory() as tmp:
            for md in sorted(folder.glob("*.md")):
                body = markdown.markdown(md.read_text(encoding="utf-8"), extensions=["tables", "fenced_code", "sane_lists"])
                body = re.sub(r'src="\.\./images/', f'src="{(ROOT / "documentation" / "images").as_uri()}/', body)
                html = Path(tmp) / f"{md.stem}.html"
                html.write_text(f'<!doctype html><html><head><meta charset="utf-8"><title>{md.stem}</title><style>{CSS}</style></head><body>{body}</body></html>', encoding="utf-8")
                subprocess.run([soffice, "--headless", "--convert-to", "docx:MS Word 2007 XML:UTF8", "--outdir", str(out), str(html)],
                               check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=300)
                print("wrote", (out / f"{md.stem}.docx").relative_to(ROOT))
    return 0


if __name__ == "__main__":
    sys.exit(main())
