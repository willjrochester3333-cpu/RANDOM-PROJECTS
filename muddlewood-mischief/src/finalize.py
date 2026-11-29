"""Post-process the PDFs for KDP:
 - set each page's MediaBox to the EXACT size (Chromium rounds page sizes to 1/300 inch)
 - check every page for transparency (soft masks / alpha < 1) and fonts are embedded
Usage: python3 src/finalize.py output   (needs pypdf)
"""
import sys, os, json, glob
from pypdf import PdfReader, PdfWriter
from pypdf.generic import RectangleObject

TRIM, BLEED, PAPER = 8.5, 0.125, 0.002347

def exact_size(path, npages):
    name = os.path.basename(path)
    if name.endswith('-interior.pdf'):
        return (TRIM + BLEED) * 72, (TRIM + 2 * BLEED) * 72
    if name.endswith('-ebook.pdf'):
        return TRIM * 72, TRIM * 72
    if name.endswith('-cover.pdf'):
        interior = path.replace('-cover.pdf', '-interior.pdf')
        pages = len(PdfReader(interior).pages)
        w = (2 * BLEED + 2 * TRIM + pages * PAPER) * 72
        return w, (TRIM + 2 * BLEED) * 72
    return None

def transparency_issues(reader):
    issues = []
    for i, page in enumerate(reader.pages):
        res = page.get('/Resources') or {}
        gs = res.get('/ExtGState') or {}
        for k, v in gs.items():
            v = v.get_object()
            for key in ('/CA', '/ca'):
                if key in v and float(v[key]) < 0.999:
                    issues.append(f'page {i+1}: {k} {key}={v[key]}')
            if '/SMask' in v and str(v['/SMask']) != '/None':
                issues.append(f'page {i+1}: {k} has SMask')
        xo = res.get('/XObject') or {}
        for k, v in xo.items():
            v = v.get_object()
            if '/SMask' in v:
                issues.append(f'page {i+1}: image {k} has SMask')
    return issues

def fonts(reader):
    out = set()
    unembedded = set()
    for page in reader.pages:
        res = page.get('/Resources') or {}
        for k, f in (res.get('/Font') or {}).items():
            f = f.get_object()
            name = str(f.get('/BaseFont', f.get('/Subtype')))
            out.add(name)
            if f.get('/Subtype') == '/Type3':
                continue
            desc = f.get('/FontDescriptor')
            if f.get('/Subtype') == '/Type0':
                desc = f['/DescendantFonts'][0].get_object().get('/FontDescriptor')
            if desc is not None:
                desc = desc.get_object()
                if not any(x in desc for x in ('/FontFile', '/FontFile2', '/FontFile3')):
                    unembedded.add(name)
    return sorted(out), sorted(unembedded)

report = {}
for path in sorted(glob.glob(os.path.join(sys.argv[1], '**', '*.pdf'), recursive=True)):
    r = PdfReader(path)
    size = exact_size(path, len(r.pages))
    w = PdfWriter(clone_from=r)
    if size:
        for p in w.pages:
            box = RectangleObject([0, 0, round(size[0], 4), round(size[1], 4)])
            p.mediabox = box
            p.cropbox = box
    w.compress_identical_objects()
    with open(path, 'wb') as fh:
        w.write(fh)
    r2 = PdfReader(path)
    fl, unemb = fonts(r2)
    mb = r2.pages[0].mediabox
    report[os.path.relpath(path, sys.argv[1])] = {
        'pages': len(r2.pages),
        'size_in': [round(float(mb.width) / 72, 4), round(float(mb.height) / 72, 4)],
        'transparency_issues': transparency_issues(r2),
        'unembedded_fonts': unemb,
        'fonts': sorted(set(f.split('+')[-1] for f in fl)),
        'bytes': os.path.getsize(path),
    }
print(json.dumps(report, indent=1))
with open(os.path.join(sys.argv[1], 'pdf-check.json'), 'w') as fh:
    json.dump(report, fh, indent=1)
