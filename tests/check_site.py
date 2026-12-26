"""Check local HTML routes, static assets and element anchors with stdlib only."""
from collections import Counter
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parents[1]

class Page(HTMLParser):
    def __init__(self):
        super().__init__()
        self.ids = []
        self.links = []
    def handle_starttag(self, tag, attrs):
        data = dict(attrs)
        if 'id' in data:
            self.ids.append(data['id'])
        for attr in ('href', 'src'):
            value = data.get(attr)
            if value:
                self.links.append(value)

def parse(path):
    page = Page()
    page.feed(path.read_text(encoding='utf-8'))
    return page

def main():
    pages = [p for p in ROOT.rglob('*.html') if '.git' not in p.parts]
    parsed = {p: parse(p) for p in pages}
    issues = []
    checks = 0
    for path, doc in parsed.items():
        for id_, count in Counter(doc.ids).items():
            if count > 1:
                issues.append(f'{path.relative_to(ROOT)} duplicate id {id_}')
        for raw in doc.links:
            url = urlsplit(raw)
            if url.scheme or url.netloc or raw.startswith('//'):
                continue
            if not url.path:
                resolved = path
            elif url.path.startswith('/'):
                resolved = ROOT / unquote(url.path.lstrip('/'))
            else:
                resolved = path.parent / unquote(url.path)
            resolved = resolved.resolve()
            if resolved.is_dir():
                resolved = resolved / 'index.html'
            checks += 1
            if not resolved.is_file():
                issues.append(f'{path.relative_to(ROOT)} missing {raw}')
                continue
            if url.fragment and resolved in parsed and unquote(url.fragment) not in parsed[resolved].ids:
                issues.append(f'{path.relative_to(ROOT)} missing anchor {raw}')
    print(f'{len(pages)} HTML pages, {checks} local references checked.')
    if issues:
        print('\n'.join(issues))
        raise SystemExit(1)

if __name__ == '__main__':
    main()
