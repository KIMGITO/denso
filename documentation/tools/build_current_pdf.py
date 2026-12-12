#!/usr/bin/env python3
"""Builds PDFs from the Markdown masters in documentation/current/.

Output: documentation/current/pdf/<name>.pdf, one per document, plus the
generated reference tables. The Markdown files stay the source of truth.

Needs: Python 3 with the `markdown` package, and Google Chrome (headless).

  python3 documentation/tools/build_current_pdf.py
"""
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

import markdown

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "documentation" / "current"
OUT = SRC / "pdf"

CSS = """
@page { size: A4; margin: 18mm 16mm 18mm 16mm; }
body { font-family: "DejaVu Sans", Arial, sans-serif; font-size: 10pt; line-height: 1.45; color: #1d1d1f; }
h1 { font-size: 20pt; color: #7a4a00; border-bottom: 3px solid #ffc83d; padding-bottom: 4px; margin-top: 0; }
h2 { font-size: 14pt; color: #1d1d1f; border-bottom: 1px solid #d8d8d8; padding-bottom: 3px; margin-top: 22px; page-break-after: avoid; }
h3 { font-size: 11.5pt; color: #333; margin-top: 16px; page-break-after: avoid; }
p, li { orphans: 3; widows: 3; }
table { border-collapse: collapse; width: 100%; margin: 8px 0 14px 0; font-size: 8.8pt; page-break-inside: auto; }
tr { page-break-inside: avoid; }
th { background: #1d1d1f; color: #ffc83d; text-align: left; padding: 5px 6px; }
td { border-bottom: 1px solid #e3e3e3; padding: 4px 6px; vertical-align: top; }
code { font-family: "DejaVu Sans Mono", monospace; font-size: 8.6pt; background: #f4f4f4; padding: 0 3px; border-radius: 2px; }
pre { background: #f4f4f4; padding: 8px; font-size: 8.4pt; white-space: pre-wrap; page-break-inside: avoid; }
blockquote { border-left: 4px solid #ffc83d; background: #fff8e1; margin: 10px 0; padding: 6px 10px; }
a { color: #7a4a00; text-decoration: none; }
img { max-width: 100%; max-height: 105mm; border: 1px solid #d8d8d8; border-radius: 4px; display: block; margin: 6px auto 2px; }
p:has(> img) { page-break-inside: avoid; page-break-after: avoid; margin-bottom: 0; }
p:has(> img) + p { text-align: center; font-size: 8.5pt; color: #666; margin-top: 0; }
"""

HTML_TEMPLATE = """<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>{title}</title>
<style>{css}</style></head><body>{body}</body></html>"""


def to_html(md_path: Path) -> str:
    text = md_path.read_text(encoding="utf-8")
    body = markdown.markdown(text, extensions=["tables", "fenced_code", "toc", "sane_lists"])
    html = HTML_TEMPLATE.format(title=md_path.stem, css=CSS, body=body)
    # The HTML is written to a temp folder; <base> lets ../images/... resolve from the Markdown folder.
    return html.replace("<head>", f'<head><base href="{md_path.parent.as_uri()}/">', 1)


def chrome() -> str:
    for name in ("google-chrome", "chromium", "chromium-browser"):
        path = shutil.which(name)
        if path:
            return path
    sys.exit("Google Chrome (or Chromium) is needed for PDF output.")


def print_pdf(browser: str, html_file: Path, pdf_file: Path) -> None:
    cmd = [
        browser, "--headless", "--disable-gpu", "--no-sandbox", "--no-pdf-header-footer",
        f"--print-to-pdf={pdf_file}", html_file.as_uri(),
    ]
    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=180)


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    browser = chrome()
    sources = sorted(SRC.glob("*.md")) + sorted((SRC / "generated").glob("*.md"))
    with tempfile.TemporaryDirectory() as tmp:
        for md in sources:
            html = Path(tmp) / f"{md.parent.name}-{md.stem}.html"
            html.write_text(to_html(md), encoding="utf-8")
            name = md.stem if md.parent == SRC else f"generated-{md.stem}"
            pdf = OUT / f"{name}.pdf"
            print_pdf(browser, html, pdf)
            print(f"wrote {pdf.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
