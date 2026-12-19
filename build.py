"""Build both unpacked-extension archives with Python 3, without network access."""
import json
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parent
SHARED = ROOT / 'extension'
FILES = ('contacts.js', 'report.js', 'panel.js', 'exceljs.min.js', 'EXCELJS-LICENSE.txt')


def build(browser):
    manifest = json.loads((SHARED / 'manifest.json').read_text(encoding='utf-8'))
    files = {name: (SHARED / name).read_bytes() for name in FILES}
    if browser == 'chrome':
        manifest.pop('browser_specific_settings')
        manifest['minimum_chrome_version'] = '140'
        manifest['background'] = {'service_worker': 'service-worker.js'}
        files['service-worker.js'] = (ROOT / 'chrome' / 'service-worker.js').read_bytes()
    else:
        files['background.js'] = (SHARED / 'background.js').read_bytes()
    files['manifest.json'] = (json.dumps(manifest, ensure_ascii=False, indent=2) + '\n').encode()
    version = manifest['version'].removesuffix('.0')
    target = ROOT / 'dist' / f'2gis-{browser}-{version}.zip'
    target.parent.mkdir(exist_ok=True)
    with ZipFile(target, 'w') as archive:
        for name, data in sorted(files.items()):
            entry = ZipInfo(name, (2026, 1, 1, 0, 0, 0))
            entry.external_attr = 0o100644 << 16
            archive.writestr(entry, data, compress_type=ZIP_DEFLATED, compresslevel=9)
    print(target.relative_to(ROOT))


if __name__ == '__main__':
    for target_browser in ('chrome', 'firefox'):
        build(target_browser)
