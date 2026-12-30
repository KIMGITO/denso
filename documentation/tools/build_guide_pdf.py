#!/usr/bin/env python3
"""Builds the styled field guides in documentation/current/guides/ as PDFs.

Output: documentation/current/pdf/guides/<name>.pdf, one per guide. The Markdown files are the
masters; this only gives them a printed look (cover, coloured tables, notes, chips, flows).

Needs: Python 3 with the `markdown` package, Google Chrome (headless), and the Inter font.

  python3 documentation/tools/build_guide_pdf.py
"""
import sys
import tempfile
from pathlib import Path

import markdown

from build_current_pdf import chrome, print_pdf

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "documentation" / "current" / "guides"
OUT = ROOT / "documentation" / "current" / "pdf" / "guides"

CSS = """
@page { size: A4; margin: 16mm 15mm 16mm 15mm; }
* { box-sizing: border-box; }
body { font-family: "Inter", "DejaVu Sans", Arial, sans-serif; font-size: 9.6pt; line-height: 1.5;
       color: #1f2328; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
b, strong { font-weight: 650; color: #111; }
em { color: #444; }

/* Cover */
.cover { background: #1f2328; color: #fff; border-radius: 10px; padding: 26mm 14mm 14mm; margin-bottom: 8mm;
         border-bottom: 6px solid #f2a900; }
.cover h1 { font-size: 34pt; line-height: 1.05; margin: 2mm 0 5mm; color: #fff; font-weight: 800;
            letter-spacing: -0.5pt; border: 0; padding: 0; }
.cover .kicker { color: #f2a900; font-weight: 700; font-size: 10pt; letter-spacing: 1.5pt; margin: 0; }
.cover .lead { font-size: 13pt; line-height: 1.4; color: #e8e8e8; margin: 0 0 8mm; max-width: 150mm; }
.cover .meta { font-size: 8.4pt; color: #b8b8b8; margin: 0; border-top: 1px solid #444; padding-top: 3mm; }

/* Headings */
h2 { font-size: 17pt; font-weight: 800; color: #1f2328; margin: 9mm 0 3mm; padding-bottom: 2mm;
     border-bottom: 3px solid #f2a900; page-break-after: avoid; letter-spacing: -0.2pt; }
h3 { font-size: 11.5pt; font-weight: 700; color: #7a4a00; margin: 6mm 0 2mm; page-break-after: avoid;
     text-decoration: underline; text-decoration-color: #f2c94c; text-decoration-thickness: 2px;
     text-underline-offset: 3px; }
p { margin: 1.6mm 0 2.6mm; orphans: 3; widows: 3; }
h2 + p, h3 + p { margin-top: 1mm; }

/* Tables */
table { border-collapse: separate; border-spacing: 0; width: 100%; margin: 2mm 0 5mm; font-size: 8.9pt;
        border: 1px solid #e2ddd2; border-radius: 6px; overflow: hidden; page-break-inside: auto; }
tr { page-break-inside: avoid; }
th { background: #fff4d6; color: #5c3a00; text-align: left; padding: 2.2mm 2.6mm; font-weight: 700;
     border-bottom: 2px solid #f2a900; }
td { padding: 2mm 2.6mm; vertical-align: top; border-bottom: 1px solid #eee9df; }
tr:last-child td { border-bottom: 0; }
tr:nth-child(even) td { background: #fbfaf7; }
td:first-child { width: 30%; }
td:first-child strong, td:first-child b { color: #1f2328; }

code { font-family: "DejaVu Sans Mono", monospace; font-size: 8pt; background: #f2efe8; color: #5c3a00;
       padding: 0.2mm 1.2mm; border-radius: 3px; }

/* Notes */
.callout { border-radius: 6px; padding: 3mm 4mm; margin: 3mm 0 5mm; page-break-inside: avoid; border-left: 5px solid; }
.callout p { margin: 1mm 0; }
.callout ol, .callout ul { margin: 1mm 0 0; padding-left: 5mm; }
.callout li { margin: 0.8mm 0; }
.callout > p:first-child strong { font-size: 10pt; }
.callout.key  { background: #fff8e1; border-color: #f2a900; }
.callout.note { background: #eef5fb; border-color: #3b82c4; }
.callout.tip  { background: #ecf7ef; border-color: #2f9e57; }

/* Flows */
.flow { background: #f7f6f2; border: 1px solid #e2ddd2; border-radius: 6px; padding: 3mm 4mm; margin: 3mm 0 5mm;
        line-height: 2.3; page-break-inside: avoid; }
.flow p { margin: 0.5mm 0; }
.flow > p:first-child { line-height: 1.4; margin-bottom: 1.5mm; }
.step { display: inline-block; background: #fff; border: 1px solid #d9d2c3; border-radius: 20px;
        padding: 0.4mm 3mm; line-height: 1.5; font-size: 8.8pt; }

/* Status chips */
.chip { display: inline-block; border-radius: 20px; padding: 0.2mm 2.6mm; font-size: 8pt; font-weight: 650; }
.chip.green { background: #dcf3e4; color: #186a3b; }
.chip.blue  { background: #dcebf8; color: #1d5a8c; }
.chip.grey  { background: #ecebe7; color: #4b4b4b; }
.chip.red   { background: #fbe1e1; color: #a32020; }

.pagebreak { page-break-after: always; }
.foot { font-size: 7.6pt; color: #777; border-top: 1px solid #ddd; padding-top: 2mm; margin-top: 8mm; }
"""

HTML_TEMPLATE = """<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>{title}</title>
<style>{css}</style></head><body>{body}</body></html>"""


def to_html(md_path: Path) -> str:
    text = md_path.read_text(encoding="utf-8")
    body = markdown.markdown(text, extensions=["tables", "md_in_html", "attr_list", "sane_lists"])
    title = next((line[2:].strip() for line in text.splitlines() if line.startswith("# ")), md_path.stem)
    html = HTML_TEMPLATE.format(title=title, css=CSS, body=body)
    return html.replace("<head>", f'<head><base href="{md_path.parent.as_uri()}/">', 1)


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    browser = chrome()
    with tempfile.TemporaryDirectory() as tmp:
        for md in sorted(SRC.glob("*.md")):
            html = Path(tmp) / f"{md.stem}.html"
            html.write_text(to_html(md), encoding="utf-8")
            pdf = OUT / f"{md.stem}.pdf"
            print_pdf(browser, html, pdf)
            print(f"wrote {pdf.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
