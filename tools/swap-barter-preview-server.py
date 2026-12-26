#!/usr/bin/env python3
"""Local preview server for Swap Shop Barter. Serves the site and sandbox /api/swap routes."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
import os
import uuid
from datetime import datetime, timedelta, timezone
from urllib.parse import urlparse

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
PORT = int(os.environ.get('PORT', '8765'))


def money(n):
    return round(float(n or 0) + 1e-9, 2)


def preview_rates(body):
    # Keep the same shape as the browser estimator; the page also falls back locally.
    from math import floor
    def zip3(z):
        s = ''.join(ch for ch in str(z or '') if ch.isdigit())
        return int(s[:3]) if len(s) >= 3 else 0

    def zone(a, b):
        za, zb = zip3(a), zip3(b)
        if not za or not zb:
            return 5
        d = abs(za - zb)
        if d == 0: return 1
        if d < 20: return 2
        if d < 50: return 3
        if d < 120: return 4
        if d < 250: return 5
        if d < 450: return 6
        if d < 700: return 7
        return 8

    parcel = body.get('parcel') or {}
    declared = float(body.get('declaredValue') or 0)
    z = zone(body.get('fromZip'), body.get('toZip'))
    wt = max(float(parcel.get('weightLb') or 0), (float(parcel.get('lengthIn') or 0) * float(parcel.get('widthIn') or 0) * float(parcel.get('heightIn') or 0)) / 139, 0.25)
    ins = money(max(1.5, declared * 0.0125)) if declared > 0 else 0
    sig = 3.75 if declared >= 500 else 0
    options = []

    def add(i, carrier, service, base, days):
        options.append({
            'id': i, 'carrier': carrier, 'service': service, 'days': days,
            'eta': f"{days} business day" + ('' if days == 1 else 's'),
            'base': money(base), 'insurance': ins, 'signature': sig,
            'price': money(base + ins + sig), 'tracked': True, 'insured': True,
            'signatureRequired': sig > 0, 'preview': True
        })

    if zip3(body.get('fromZip')) and zip3(body.get('fromZip')) == zip3(body.get('toZip')):
        options.append({'id': 'local-pickup', 'carrier': 'Local', 'service': 'Local pickup or in-person exchange',
                        'days': 0, 'eta': 'Arrange with the other trader', 'base': 0, 'insurance': 0, 'signature': 0,
                        'price': 0, 'tracked': False, 'insured': False, 'signatureRequired': False, 'preview': True})
    add('usps-ground', 'USPS', 'Ground Advantage', 4.85 + z * 0.72 + wt * 0.95, 2 + min(z, 5))
    add('usps-priority', 'USPS', 'Priority Mail', 8.4 + z * 1.05 + wt * 1.35, 1 + min(z, 3))
    add('ups-ground', 'UPS', 'Ground', 9.15 + z * 0.88 + wt * 1.12, 1 + min(z, 5))
    add('ups-2day', 'UPS', '2nd Day Air', 18.5 + z * 2.1 + wt * 2.4, 2)
    add('fedex-ground', 'FedEx', 'Ground', 9.4 + z * 0.9 + wt * 1.15, 1 + min(z, 5))
    add('fedex-home', 'FedEx', 'Home Delivery', 10.1 + z * 0.95 + wt * 1.18, 1 + min(z, 5))
    options.sort(key=lambda o: o['price'])
    now = datetime.now(timezone.utc)
    return {
        'source': 'preview', 'provider': 'preview-estimator',
        'fromZip': body.get('fromZip'), 'toZip': body.get('toZip'), 'zone': z,
        'billableWeightLb': money(wt),
        'quotedAt': now.isoformat(),
        'expiresAt': (now + timedelta(hours=48)).isoformat(),
        'options': options
    }


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def _json(self, obj, status=200):
        data = json.dumps(obj).encode()
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Robots-Tag', 'noindex, noarchive')
        self.send_header('Content-Length', str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def _body(self):
        n = int(self.headers.get('Content-Length') or 0)
        raw = self.rfile.read(n) if n else b'{}'
        return json.loads(raw.decode() or '{}')

    def do_GET(self):
        path = urlparse(self.path).path
        if path == '/api/swap/health':
            return self._json({'ok': True, 'mode': 'preview', 'shippo': False, 'escrow': False})
        return super().do_GET()

    def _headers_extra(self):
        self.send_header('X-Robots-Tag', 'noindex, noarchive')
        self.send_header('Access-Control-Allow-Origin', 'http://127.0.0.1:8765')

    def do_POST(self):
        path = urlparse(self.path).path
        body = self._body()
        if path == '/api/swap/rates':
            return self._json(preview_rates(body))
        if path == '/api/swap/labels':
            return self._json({'source': 'preview', 'labelId': 'preview-' + uuid.uuid4().hex[:8], 'tracking': 'PREVIEW123'})
        if path == '/api/swap/webhooks/tracking':
            return self._json({'received': True})
        if path == '/api/swap/chat':
            return self._json({'ok': True, 'stored': True})
        if path == '/api/swap/messages':
            envl = body.get('envelope') or {}
            if body.get('plaintext') or envl.get('plaintext'):
                return self._json({'error': 'plaintext rejected'}, 400)
            if not envl.get('ciphertext') or not envl.get('iv'):
                return self._json({'error': 'ciphertext required'}, 400)
            return self._json({'stored': True, 'ciphertextOnly': True, 'id': 'msg-' + uuid.uuid4().hex[:8]})
        if path.startswith('/api/swap/escrow'):
            return self._json({'error': 'Swap Shop does not operate escrow'}, 410)
        return self._json({'error': 'not found'}, 404)

    def log_message(self, fmt, *args):
        print('[preview]', fmt % args)


if __name__ == '__main__':
    os.chdir(ROOT)
    httpd = ThreadingHTTPServer(('127.0.0.1', PORT), Handler)
    print(f'Swap Shop Barter preview: http://127.0.0.1:{PORT}/swap-shop/barter/')
    httpd.serve_forever()
