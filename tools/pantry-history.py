"""Regenerate the historical case with python3 tools/pantry-history.py [download.csv]."""
import csv
import io
import json
from pathlib import Path
import sys
import urllib.request

URL = 'https://data.texas.gov/resource/4axx-sfpm.csv?$limit=50000'
source = Path(sys.argv[1]).read_bytes() if len(sys.argv)>1 else urllib.request.urlopen(URL,timeout=90).read()
months = {'06': {}, '07': {}}
for row in csv.DictReader(io.StringIO(source.decode('utf-8-sig'))):
    month = row['claimdate'][5:7]
    if row['ceid']!='01530' or row['claimdate'][:4]!='2024' or month not in months:
        continue
    key = (row['program'],row['siteid'])
    if key in months[month]:
        raise ValueError(f'Duplicate site {key} in {month}')
    months[month][key] = row

result = []
for key in sorted(months['06'].keys() & months['07'].keys()):
    june,july = (months[m][key] for m in ('06','07'))
    if int(july['lunchdays'] or 0)!=22 or not int(june['lunchdays'] or 0):
        continue
    if not int(june['lunchtotal'] or 0):
        continue
    result.append([key[1],int(june['lunchtotal']),int(june['lunchdays']),int(july['lunchtotal'])])
if len(result)!=28:
    raise ValueError('Cohort changed. Inspect records before publishing.')
Path('pantry-history.json').write_text(json.dumps(result,indent=None).replace('], [','],\n [')+'\n')
