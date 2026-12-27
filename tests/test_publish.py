"""Release safety checks. No external writes or live GitHub credentials."""
import io
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch, MagicMock

import publish as p


class PublishingTests(unittest.TestCase):
    def test_versions(self):
        for request, expected in [('patch','1.9.10'), ('minor','1.10.0'), ('major','2.0.0'), ('3.2.1','3.2.1')]:
            self.assertEqual(p.bump('1.9.9', request), expected)
        for bad in ['1.9.9', '1.8.9', '1.01.0', '1.0', 'v2.0.0', '2.0.0-beta', '../release']:
            with self.assertRaises(ValueError):
                p.bump('1.9.9', bad)

    def test_feed_must_match_latest(self):
        xml = f"""<rss xmlns:sparkle="{p.NS[1:-1]}"><channel>
          <sparkle:bundleIdentifier>local.amiga.SocialClipper</sparkle:bundleIdentifier>
          <item><sparkle:version>17</sparkle:version>
          <sparkle:shortVersionString>1.3.2</sparkle:shortVersionString></item></channel></rss>"""
        self.assertEqual(p.feed_version(io.StringIO(xml), 'v1.3.2'), ('1.3.2', 17))
        with self.assertRaises(ValueError):
            p.feed_version(io.StringIO(xml), 'v1.3.3')

    def test_checkout_guard(self):
        refs = 'abc refs/heads/main\nold refs/tags/v1.0.0'
        for branch, status, remote in [('feature','',refs), ('main',' M src/app/main.swift',refs),
                                       ('main','',refs.replace('abc','other')),
                                       ('main','',refs+'\nother refs/tags/v1.0.1')]:
            with patch.object(p,'output',side_effect=[p.URL,remote,'abc',branch,status]), \
                 patch.object(p.subprocess,'run'), self.assertRaises(ValueError):
                p.preflight('abc','v1.0.0','v1.0.1',False)

    def test_empty_notes_stop_the_release(self):
        with tempfile.TemporaryDirectory() as tmp:
            notes = Path(tmp)/'notes.txt'
            notes.write_text('- Clearer labels\n')
            self.assertEqual(p.read_notes(notes), '- Clearer labels')
            notes.write_text(' \n')
            with self.assertRaises(ValueError):
                p.read_notes(notes)

    def test_partial_verification_never_publishes(self):
        for status, line in [(0,'PARTIAL'), (1,p.SUCCESS)]:
            proc = MagicMock(stdout=[line])
            proc.wait.return_value = status
            with patch.object(p.subprocess,'Popen') as launch, patch('builtins.print'), self.assertRaises(ValueError):
                launch.return_value.__enter__.return_value = proc
                p.verify_checkout()

    def test_only_matching_draft_can_go_live(self):
        with tempfile.TemporaryDirectory() as tmp:
            file = Path(tmp)/'asset'
            file.write_bytes(b'local')
            draft = dict(isDraft=True, tagName='v2.0.0', targetCommitish='abc',
                         assets=[dict(name=file.name,digest=p.digest(file))])
            for change in [dict(assets=[]), dict(targetCommitish='other'), dict(isDraft=False),
                           dict(assets=[dict(name=file.name,digest='corrupt')]), {}]:
                with patch.object(p,'gh',side_effect=['draft',json.dumps(draft | change),'live']) as gh, \
                     patch.object(p,'latest',return_value={'tagName':'v1.0.0'}), \
                     patch.object(p,'preflight'), patch.object(p,'check_live') as check, patch('builtins.print'):
                    def run():
                        p.publish('abc','v1.0.0','v2.0.0',[file],file,Path(tmp))
                    if change:
                        self.assertRaises(ValueError, run)
                        check.assert_not_called()
                    else:
                        run()
                        check.assert_called_once()
                    self.assertEqual([call.args[0] for call in gh.call_args_list],
                                     ['create','view'] + ([] if change else ['edit']))
