"""Build the offline GH2 number-sequence catalogue from OEIS names.gz and stripped.gz."""
import base64
import gzip
import json
from pathlib import Path
import sys

def records(path):
    with gzip.open(path, 'rt', encoding='utf-8') as src:
        for line in src:
            if line.startswith('A'):
                key, text = line.rstrip('\r\n').split(' ', 1)
                yield int(key[1:]), text.strip()

def encode(rows):
    raw = json.dumps(rows, ensure_ascii=False, separators=(',', ':')).encode()
    return base64.b64encode(gzip.compress(raw, compresslevel=6, mtime=0)).decode('ascii')

if __name__ == '__main__':
    names, terms, out = map(Path, sys.argv[1:])
    count = 0
    chunks, rows = [], {}
    terms_iter = iter(records(terms))
    data = next(terms_iter, None)
    indexed = 0
    for idx, title in records(names):
        if data and data[0] < idx:
            raise ValueError('Sequence terms have no corresponding title.')
        values = ''
        if data and idx == data[0]:
            values = data[1].strip(',')
            data = next(terms_iter, None)
            indexed += 1
        while len(chunks) < idx // 1000:
            chunks.append(encode(rows))
            rows = {}
        rows[idx] = [title, values]
        count += 1
    if data is not None:
        raise ValueError('Sequence terms have no corresponding title.')
    chunks.append(encode(rows))
    out.write_text(json.dumps(chunks, separators=(',', ':')) + '\n')
    print(count, 'titles,', indexed, 'sequences with terms, through', idx, 'in', len(chunks), 'blocks')
