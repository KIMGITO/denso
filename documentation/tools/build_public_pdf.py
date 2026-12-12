#!/usr/bin/env python3
"""Builds a PDF for each Markdown file in documentation/public/.

Output: documentation/public/pdf/<name>.pdf. The Markdown files are the masters.
Links between the documents are rewritten from .md to .pdf inside the PDFs.

Needs: Python 3 with the `markdown` package, and Google Chrome (headless).

  python3 documentation/tools/build_public_pdf.py
"""
import re
import sys
import tempfile
from pathlib import Path

import markdown

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_current_pdf as base  # reuses the CSS, Chrome lookup and print step

ROOT = base.ROOT
SRC = ROOT / "documentation" / "public"
OUT = SRC / "pdf"

LINK = re.compile(r'href="(\d\d-[a-z-]+|README)\.md(#[^"]*)?"')


def to_html(md_path: Path) -> str:
    text = md_path.read_text(encoding="utf-8")
    body = markdown.markdown(text, extensions=["tables", "fenced_code", "toc", "sane_lists"])
    body = LINK.sub(lambda m: f'href="{m.group(1)}.pdf{m.group(2) or ""}"', body)
    html = base.HTML_TEMPLATE.format(title=md_path.stem, css=base.CSS, body=body)
    return html.replace("<head>", f'<head><base href="{md_path.parent.as_uri()}/">', 1)


def main() -> int:
    OUT.mkdir(parents=True, exist_ok=True)
    browser = base.chrome()
    with tempfile.TemporaryDirectory() as tmp:
        for md in sorted(SRC.glob("*.md")):
            html = Path(tmp) / f"{md.stem}.html"
            html.write_text(to_html(md), encoding="utf-8")
            pdf = OUT / f"{md.stem}.pdf"
            base.print_pdf(browser, html, pdf)
            print(f"wrote {pdf.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
