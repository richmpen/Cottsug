"""Extracts the layered Photoshop documents that are embedded inside the
designer's PDF exports (Photoshop "PDF with editing capabilities").

The PDFs carry the full layer stack in /PieceInfo/AdobePhotoshop/Private ->
StandardImageFileData(2). That blob is the PSD/PSB "layer info" section without
the file header, so we wrap it into a valid PSD/PSB and open it with psd-tools.
"""
import os
import re
import struct
import tempfile

import pymupdf
from psd_tools import PSDImage

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE = os.path.join(tempfile.gettempdir(), 'cottsug-psd-cache')


def _find_private(doc):
    page = doc[0]
    obj = doc.xref_object(page.xref)
    m = re.search(r'/Private (\d+) 0 R', obj)
    priv = doc.xref_object(int(m.group(1)))
    comp = int(re.search(r'/CompositeImage (\d+) 0 R', priv).group(1))
    res = int(re.search(r'/ImageResources (\d+) 0 R', priv).group(1))
    data = int(re.search(r'/StandardImageFileData2? (\d+) 0 R', priv).group(1))
    return comp, res, data


def extract(pdf_name, out_name):
    os.makedirs(CACHE, exist_ok=True)
    out_path = os.path.join(CACHE, out_name)
    src = os.path.join(ROOT, pdf_name)
    if os.path.exists(out_path) and os.path.getmtime(out_path) > os.path.getmtime(src):
        return PSDImage.open(out_path)

    doc = pymupdf.open(src)
    comp, res_x, data_x = _find_private(doc)
    cobj = doc.xref_object(comp)
    W = int(re.search(r'/Width (\d+)', cobj).group(1))
    H = int(re.search(r'/Height (\d+)', cobj).group(1))
    res = doc.xref_stream(res_x)
    data = doc.xref_stream(data_x)
    assert data[:8] == b'8BIMLayr', 'unexpected Photoshop private data'

    # PSB stores the 'Layr' block length in 8 bytes, PSD in 4 bytes.
    l4 = struct.unpack('>I', data[8:12])[0]
    is_psb = (l4 == 0)
    if is_psb:
        L = struct.unpack('>Q', data[8:16])[0]
        layer_info, rest = data[16:16 + L], data[16 + L:]
    else:
        L = l4
        layer_info, rest = data[12:12 + L], data[12 + L:]
    if len(layer_info) % 2:
        layer_info += bytes(1)

    with open(out_path, 'wb') as f:
        f.write(b'8BPS' + struct.pack('>H', 2 if is_psb else 1) + bytes(6))
        f.write(struct.pack('>HIIHH', 3, H, W, 8, 3))
        f.write(struct.pack('>I', 0))                      # color mode data
        f.write(struct.pack('>I', len(res)) + res)         # image resources
        if is_psb:
            body = struct.pack('>Q', len(layer_info)) + layer_info + struct.pack('>I', 0) + rest
            f.write(struct.pack('>Q', len(body)) + body)
        else:
            body = struct.pack('>I', len(layer_info)) + layer_info + struct.pack('>I', 0) + rest
            f.write(struct.pack('>I', len(body)) + body)
        f.write(struct.pack('>H', 0))                      # raw composite (unused)
        blank = bytes(W * H)
        for _ in range(3):
            f.write(blank)
    return PSDImage.open(out_path)


def site():
    return extract('сайт.pdf', 'site.psb')


def terms():
    return extract('условия.pdf', 'terms.psd')
