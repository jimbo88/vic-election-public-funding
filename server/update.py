import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
import datetime
from html.parser import HTMLParser
import json
import pathlib
import re
import subprocess
import time
from urllib.parse import urljoin, urlparse
from urllib.request import Request, urlopen

ROOT = pathlib.Path(__file__).resolve().parents[1]
OUT = ROOT / 'site/data/results.json'
BASE = 'https://www.vec.vic.gov.au'
INDEXES = {'assembly': BASE + '/results/2026-results/district-election-page',
           'council': BASE + '/results/2026-results/region-election-page'}
USER_AGENT = 'VictoriaFundingExplorer/1.0 (public election results dashboard)'

def log(message):
    timestamp = datetime.datetime.now().astimezone().strftime('%Y-%m-%d %H:%M:%S %Z')
    print(f'[{timestamp}] {message}', flush=True)

class Node:
    def __init__(self, tag='', attrs=()):
        self.tag, self.attrs, self.children = tag, dict(attrs), []
    def text(self):
        return ' '.join(''.join(x if isinstance(x, str) else ' ' + x.text() + ' ' for x in self.children).split())
    def descendants(self, tag=None):
        for c in self.children:
            if isinstance(c, Node):
                if tag is None or c.tag == tag: yield c
                yield from c.descendants(tag)

class Document(HTMLParser):
    VOID = {'area','base','br','col','embed','hr','img','input','link','meta','param','source','track','wbr'}
    def __init__(self, html):
        super().__init__(convert_charrefs=True); self.root = Node(); self.stack = [self.root]; self.feed(html)
    def handle_starttag(self, tag, attrs):
        node = Node(tag, attrs); self.stack[-1].children.append(node)
        if tag not in self.VOID: self.stack.append(node)
    def handle_startendtag(self, tag, attrs): self.handle_starttag(tag, attrs); self.handle_endtag(tag)
    def handle_endtag(self, tag):
        for i in range(len(self.stack)-1, 0, -1):
            if self.stack[i].tag == tag:
                del self.stack[i:]; break
    def handle_data(self, data): self.stack[-1].children.append(data)

def fetch(url):
    req = Request(url, headers={'User-Agent': USER_AGENT, 'Accept': 'text/html'})
    with urlopen(req, timeout=45) as response:
        if urlparse(response.url).hostname != 'www.vec.vic.gov.au':
            raise ValueError('Unexpected redirect from VEC')
        return response.read().decode(response.headers.get_content_charset() or 'utf-8', errors='strict')

def normal(name): return re.sub(r'\s+', ' ', name.strip()).casefold()
def expected_names(house):
    path = ROOT / ('site/data/state_' + house + '_2022.geojson')
    prop = 'district_label' if house == 'assembly' else 'region_label'
    return {normal(f['properties'][prop]) for f in json.loads(path.read_text(encoding='utf-8'))['features']}

def discover(html, house):
    kind = 'district' if house == 'assembly' else 'region'
    found = {}
    for link in Document(html).root.descendants('a'):
        if kind != link.attrs.get('data-area-type') or 'results-area-link' not in link.attrs.get('class', '').split(): continue
        name, href = link.attrs.get('data-area-name', '').strip(), link.attrs.get('href', '')
        url = urljoin(BASE, href)
        if not name or urlparse(url).hostname != 'www.vec.vic.gov.au' or not urlparse(url).path.startswith('/results/2026-results/'):
            raise ValueError('Invalid electorate link on ' + house + ' index')
        key = normal(name)
        if key in found and found[key][1] != url: raise ValueError('Conflicting links for ' + name)
        found[key] = (name, url)
    expected = expected_names(house)
    if set(found) != expected:
        raise ValueError(f'{house} index does not match mapped boundaries: missing {sorted(expected-set(found))}, extra {sorted(set(found)-expected)}')
    return list(found.values())

def integer(value):
    value = value.strip().replace(',', '')
    if not re.fullmatch(r'\d+', value): raise ValueError('Invalid vote count: ' + value)
    return int(value)

def parse_page(html, house, name, url):
    root = Document(html).root
    titles = [normal(n.text()) for n in root.descendants('h1')]
    allowed_titles = {normal(name + ' results')}
    # The VEC's North-Eastern Metropolitan link currently uses this title.
    if house == 'council' and normal(name) == 'north-eastern metropolitan region':
        allowed_titles.add(normal('North-Eastern Victoria Region results'))
    if len(titles) != 1 or titles[0] not in allowed_titles: raise ValueError(name + ': page title does not match electorate')
    headings = [n for n in root.descendants('h2') if normal(n.text()) == 'first preference results']
    if len(headings) != 1: raise ValueError(name + ': expected one first preference section')
    # The first results table after the section heading is the first-preference table.
    nodes = list(root.descendants())
    start = nodes.index(headings[0]); tables = [n for n in nodes[start+1:] if n.tag == 'table']
    if not tables: raise ValueError(name + ': missing first preference table')
    table = tables[0]
    headers = [normal(n.text()) for n in table.descendants('th')]
    wanted = ['candidate', 'party', '1st pref. votes'] if house == 'assembly' else ['group name', 'total votes counted']
    if any(x not in headers for x in wanted): raise ValueError(name + ': unexpected first preference columns: ' + repr(headers))
    formal_values = []
    for container in root.descendants('div'):
        if 'statistics-container' not in container.attrs.get('class', '').split(): continue
        for item in container.descendants('li'):
            ps = list(item.descendants('p'))
            if len(ps) >= 2 and normal(ps[0].text()).rstrip(':') == 'formal votes': formal_values.append(integer(ps[1].text()))
    if len(formal_values) != 1: raise ValueError(name + ': missing or duplicate formal vote total')
    formal = formal_values[0]; rows = []
    for tr in table.descendants('tr'):
        cells = [c.text() for c in tr.children if isinstance(c, Node) and c.tag == 'td']
        if not cells: continue
        if len(cells) != len(headers): raise ValueError(name + ': unexpected table row')
        votes = integer(cells[headers.index(wanted[-1])])
        if house == 'assembly':
            candidate = cells[headers.index('candidate')]; party = cells[headers.index('party')] or 'Independent'
            if not candidate: raise ValueError(name + ': missing candidate')
        else:
            party = cells[headers.index('group name')]; candidate = party
            if not party: raise ValueError(name + ': missing group name')
        rows.append({'name': candidate, 'party': party, 'votes': votes, 'percent': votes / formal * 100 if formal else 0})
    if not rows: raise ValueError(name + ': no first preference rows')
    if sum(r['votes'] for r in rows) > formal: raise ValueError(name + ': first preferences exceed formal votes')
    updated = next((n.text().partition('Last updated:')[2].strip() for n in root.descendants('p') if 'Last updated:' in n.text()), None)
    return {'name': name, 'formal': formal, 'updated': updated, 'url': url, 'rows': sorted(rows, key=lambda x: -x['votes'])}

def collect():
    houses = {}
    prior = json.loads(OUT.read_text(encoding='utf-8')) if OUT.exists() else {}
    if prior.get('sample'): prior = {}
    for house, index in INDEXES.items():
        entries = discover(fetch(index), house); contests = []
        with ThreadPoolExecutor(max_workers=4) as executor:
            pending = {executor.submit(fetch, url): (name, url) for name, url in entries}
            for future in as_completed(pending):
                name, url = pending[future]
                try: contests.append(parse_page(future.result(), house, name, url))
                except Exception as error:
                    log(f'{name}: {error}')
                    previous = next((c for c in prior.get('houses', {}).get(house, {}).get('contests', []) if normal(c['name']) == normal(name) and c.get('rows')), None)
                    if previous:
                        previous = dict(previous); previous['stale'] = True; contests.append(previous)
                    else:
                        contests.append({'name': name, 'url': url, 'unavailable': True, 'rows': []})
        houses[house] = {'contests': sorted(contests, key=lambda c: c['name'])}
        log(f'{house}: {len(contests)} pages parsed')
    return {'generatedAt': datetime.datetime.now(datetime.timezone.utc).isoformat(), 'sample': False, 'source': 'VEC public results pages', 'houses': houses}

def publish(data, push):
    old = json.loads(OUT.read_text(encoding='utf-8')) if OUT.exists() else None
    if old: old['generatedAt'] = data['generatedAt']
    changed = old != data
    if changed:
        OUT.parent.mkdir(parents=True, exist_ok=True)
        tmp = OUT.with_suffix('.tmp'); tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2)+'\n', encoding='utf-8'); tmp.replace(OUT)
    if push: sync_git()
    log('Updated results' if changed else 'No changes')

def sync_git():
    # Include tracked edits, new files and deletions, respecting .gitignore.
    subprocess.run(['git', 'add', '-A'], cwd=ROOT, check=True)
    dirty = subprocess.run(['git', 'diff', '--cached', '--quiet', '--exit-code'], cwd=ROOT).returncode
    if dirty == 1:
        subprocess.run(['git', 'commit', '-m', 'Update dashboard and VEC results'], cwd=ROOT, check=True)
    elif dirty != 0:
        raise RuntimeError('Unable to inspect staged Git changes')
    subprocess.run(['git', 'push'], cwd=ROOT, check=True)

def main():
    parser = argparse.ArgumentParser(description='Collect public VEC 2026 results pages')
    parser.add_argument('--interval', type=int, default=300); parser.add_argument('--once', action='store_true'); parser.add_argument('--push', action='store_true')
    args = parser.parse_args()
    if args.interval < 60: parser.error('Interval must be at least 60 seconds')
    while True:
        started = time.monotonic()
        try: publish(collect(), args.push)
        except Exception as error:
            log(f'Update failed: {error}')
            if args.push:
                try: sync_git()
                except Exception as sync_error: log(f'Git sync failed: {sync_error}')
            if args.once: raise
        if args.once: break
        time.sleep(max(0, args.interval - (time.monotonic() - started)))

if __name__ == '__main__': main()
