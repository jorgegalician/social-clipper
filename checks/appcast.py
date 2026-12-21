"""Check the signed feed describes exactly the archive we intend to release."""
import sys
import xml.etree.ElementTree as ET
from pathlib import Path

xml, archive, prefix, version, number = sys.argv[1:]
sparkle = '{http://www.andymatuschak.org/xml-namespaces/sparkle}'
channel = ET.parse(xml).getroot().find('channel')
item, = channel.findall('item')
enclosure, = item.findall('enclosure')
expected = {
    'version': number,
    'shortVersionString': version,
    'minimumSystemVersion': '15.0',
}
for field, value in expected.items():
    if item.findtext(sparkle + field) != value:
        raise SystemExit(f'Wrong {field} in update feed')
if channel.findtext(sparkle + 'bundleIdentifier') != 'local.amiga.SocialClipper':
    raise SystemExit('Wrong bundle identifier in update feed')
if enclosure.get('url') != prefix + Path(archive).name or int(enclosure.get('length')) != Path(archive).stat().st_size:
    raise SystemExit('Wrong download URL or size in update feed')
print(enclosure.attrib[sparkle + 'edSignature'])
