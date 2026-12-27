"""Exercise a real log stream with a disposable Git history."""
from pathlib import Path
from subprocess import run
from tempfile import TemporaryDirectory
import sys

script = Path(__file__).resolve().parents[1] / 'assets/guides/release-notes.fres'
runner = sys.argv[1] if len(sys.argv) > 1 else 'fres'

def draft(history, *title):
    return run([runner, '--allow', 'terminal', str(script), *title],
               input=history, capture_output=True, check=True, text=True).stdout.rstrip()

with TemporaryDirectory() as root:
    def git(*args):
        return run(['git', '-c', 'user.name=Lab', '-c', 'user.email=lab@example.org',
                    '-c', 'commit.gpgsign=false', *args], cwd=root,
                   capture_output=True, check=True, text=True).stdout

    git('init', '-q')
    git('commit', '--allow-empty', '-m', 'base')
    git('tag', 'v1.0')
    subjects = ['fix: restore totals', 'feat(api)!: rename guestCount', 'chore: update lock',
                'FIX(ui): café: keep names', 'Friday deploy', 'docs: update help',
                'perf: cache reads', 'feat: export totals', 'fix!: retire old flag']
    for subject in subjects:
        git('commit', '--allow-empty', '-m', subject)
    log = git('log', '--no-merges', '--format=%s (%h)', 'v1.0..HEAD')
    lines = log.splitlines()
    assert len(lines) == len(subjects)
    expected = ['# Build 42']
    for name, indices in [('Breaking changes', [0, 7]), ('Fixes', [5, 8]),
                          ('New features', [1]), ('Performance', [2]),
                          ('Documentation', [3]), ('Engineering', [6]),
                          ('Review manually', [4])]:
        expected.append('## ' + name + '\n\n' + '\n'.join('- ' + lines[i] for i in indices))
    actual = draft(log, 'Build', '42')
    assert actual == '\n\n'.join(expected), actual
    assert draft(git('log', '--format=%s', 'HEAD..HEAD')) == '# Unreleased\n\nNo commits in this range.'
    print('Release notes matched the tagged Git range and the empty range.')
