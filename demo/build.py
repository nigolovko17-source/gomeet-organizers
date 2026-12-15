#!/usr/bin/env python3
"""Publishable static shell around a verified GoMeet Web export."""

import argparse
import hashlib
import json
from pathlib import Path
import re
import shutil

ROOT = Path(__file__).resolve().parent
SITE = ROOT.parent
ASSETS = ('_expo', 'assets', 'fonts', 'licenses', 'ui-badges-r24', 'ui-badges-r26',
          'ui-motion-r7', 'ui-motion-r8', 'favicon.svg', 'launch-shell.css', 'integrator-ticket-paper-r1.png')
ROUTES = (
    '', 'profile', 'organizer/events', 'organizer/summary', 'organizer/scan', 'organizer/event-setup',
    'organizer/workspace', 'organizer/workspace/documents', 'organizer/workspace/settings',
    'organizer/onboarding', 'organizer/refunds', 'create', 'entry', 'team', 'settings', 'account',
    'invite', 'explore', 'messages', 'tickets', 'notifications', 'about', 'profile/edit',
    'OrgEvents', 'OrgSummary', 'OrgScan',
)
POLICY = "; ".join((
    "default-src 'self'", "script-src 'self' 'wasm-unsafe-eval'",
    "style-src 'self' 'unsafe-inline'", "font-src 'self' data:", "img-src 'self' data: blob:",
    "media-src 'self' data: blob:", "connect-src 'self'", "worker-src 'none'", "frame-src 'none'",
    "form-action 'none'", "object-src 'none'", "base-uri 'none'",
))


def sha256(file):
    return hashlib.sha256(file.read_bytes()).hexdigest()


def write_html(path, html):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(html, encoding='utf-8')


def build(export, release):
    manifest_path = export / 'build-manifest.json'
    manifest = json.loads(manifest_path.read_text())
    for record in manifest['files']:
        file = export / record['path']
        if not file.is_file() or file.stat().st_size != record['bytes'] or sha256(file) != record['sha256']:
            raise ValueError(f'Export manifest mismatch for {file}')

    index = (export / 'index.html').read_text()
    script_pattern = r'<script src="(/_expo/static/js/web/index-[a-f0-9]+\.js)" defer></script>'
    app_script = re.search(script_pattern, index)
    if not app_script:
        raise ValueError('Expected a single Expo app entry script')
    app_url = app_script[1]
    if not any('/' + record['path'] == app_url for record in manifest['files']):
        raise ValueError('Expo app entry is missing from the export manifest')

    for name in ASSETS:
        source, target = export / name, SITE / name
        if source.is_dir():
            shutil.copytree(source, target, dirs_exist_ok=True)
        else:
            shutil.copy2(source, target)

    photos = {}
    for name in ('no-sleep-club', 'midas-room-crowd', 'midas-room-dance', 'cocktail-light', 'opera-night'):
        photo, = (export / 'assets/assets/events').glob(f'{name}.*.jpg')
        photos[name] = {'url': '/' + photo.relative_to(export).as_posix(), 'bytes': photo.stat().st_size}
    (ROOT / 'event-assets.js').write_text('export const eventAssets = ' + json.dumps(photos, indent=2) + ';\n')

    shell = (ROOT / 'shell.html').read_text().replace('__APP_SCRIPT__', app_url)
    index = index.replace('lang="en"', 'lang="ru"').replace('<head>', f'''<head>
    <meta http-equiv="Content-Security-Policy" content="{POLICY}">
    <meta name="referrer" content="no-referrer">
    <meta name="robots" content="noindex">
    <link rel="stylesheet" href="/demo/shell.css?v={release}">
    <script type="module" src="/demo/start.js?v={release}"></script>''', 1)
    index = index.replace('<title>GOMEET</title>', '<title>GoMeet · Демо кабинета организатора</title>')
    index = index.replace('You need to enable JavaScript to run this app.', 'Включите JavaScript, чтобы открыть демо GoMeet.')
    index = index.replace('<div id="root"></div>', shell + '\n    <div id="root"></div>', 1)
    index = re.sub(r'^ +'+script_pattern+r'\n', '', index, count=1, flags=re.MULTILINE)

    fixture_source = (ROOT / 'entry-fixture.js').read_text()
    ids = re.findall(r"^  (?:main|prior|empty): '([0-9a-f-]{36})',", fixture_source, re.MULTILINE)
    if len(ids) != 3:
        raise ValueError('Expected three demo events')
    event_routes = [
        f'{route}/{event_id}{suffix}'
        for event_id in ids
        for route, suffix in (('event', ''), ('organizer/event', ''), ('organizer/event', '/guests'))
    ]
    for route in (*ROUTES, *event_routes):
        write_html(SITE / route / 'index.html', index)
    write_html(SITE / '404.html', index)
    record = {
        'webRelease': release,
        'webSource': manifest['sourceSnapshot']['treeSha256'],
        'exportManifestSha256': sha256(manifest_path),
        'appScript': app_url,
        'appSha256': sha256(SITE / app_url.lstrip('/')),
    }
    (ROOT / 'version.json').write_text(json.dumps(record, indent=2) + '\n')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('export', type=Path)
    parser.add_argument('release', help='Published GoMeet Web version for the export')
    args = parser.parse_args()
    if not re.fullmatch(r'[0-9a-f]{12,64}', args.release):
        parser.error('release must be the hexadecimal GoMeet Web version')
    build(args.export.resolve(), args.release)
