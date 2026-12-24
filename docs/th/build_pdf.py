"""md -> html -> pdf (Edge headless). usage: build_pdf.py in.md out.pdf "title" """
import subprocess, sys, tempfile, pathlib, markdown

src, out, title = sys.argv[1], sys.argv[2], sys.argv[3]
body = markdown.markdown(
    pathlib.Path(src).read_text(encoding="utf-8"),
    extensions=["tables", "fenced_code", "sane_lists"],
)
import re
_code = re.compile(r"(<pre>.*?</pre>)", re.S)
_id = re.compile(r"\b((?:K|R|OD|RDB|CT|TS)-\d+(?:\.\d+)?)\b")
body = "".join(seg if seg.startswith("<pre>") else _id.sub(r'<span class="nb">\1</span>', seg) for seg in _code.split(body))
css = """
.nb { white-space: nowrap; }
@page { size: A4; margin: 18mm 16mm; }
body { font-family: 'Leelawadee UI','Tahoma',sans-serif; font-size: 10.5pt; line-height: 1.55; color: #1a1a1a; }
h1 { font-size: 20pt; border-bottom: 2px solid #333; padding-bottom: 4px; }
h2 { font-size: 15pt; margin-top: 22px; border-bottom: 1px solid #bbb; padding-bottom: 2px; page-break-after: avoid; }
h3 { font-size: 12.5pt; margin-top: 16px; page-break-after: avoid; }
table { border-collapse: collapse; width: 100%; margin: 8px 0; font-size: 9.5pt; page-break-inside: auto; }
tr { page-break-inside: avoid; }
th, td { border: 1px solid #999; padding: 4px 6px; vertical-align: top; text-align: left; }
th { background: #eceff3; }
code { font-family: Consolas,'Courier New',monospace; font-size: 9pt; background: #f2f2f2; padding: 0 2px; }
pre { background: #f5f5f5; border: 1px solid #ddd; padding: 8px; white-space: pre-wrap; word-break: break-word; page-break-inside: avoid; }
pre code { background: none; }
"""
html = f"<!doctype html><html lang='th'><head><meta charset='utf-8'><title>{title}</title><style>{css}</style></head><body>{body}</body></html>"
tmp = pathlib.Path(tempfile.mkdtemp()) / "doc.html"
tmp.write_text(html, encoding="utf-8")
edge = r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
subprocess.run([edge, "--headless=new", "--disable-gpu", "--no-pdf-header-footer",
                f"--print-to-pdf={out}", tmp.as_uri()], check=True, timeout=180)
print("wrote", out)
