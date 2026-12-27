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
    if row['claimdate'][:4]!='2024' or month not in months:
        continue
    key = (row['ceid'],row['program'],row['siteid'])
    if key in months[month]:
        raise ValueError(f'Duplicate site {key} in {month}')
    months[month][key] = row

groups = {}
for key in sorted(months['06'].keys() & months['07'].keys()):
    june,july = (months[m][key] for m in ('06','07'))
    days = int(july['lunchdays'] or 0)
    if not days or not int(june['lunchdays'] or 0) or not int(june['lunchtotal'] or 0):
        continue
    sponsor,program,site = key
    records = groups.setdefault((sponsor,program,days),[])
    records.append([site,int(june['lunchtotal']),int(june['lunchdays']),int(july['lunchtotal'])])
cases = [dict(sponsor=s,program=p,days=d,records=r)
         for (s,p,d),r in sorted(groups.items()) if 3 <= len(r) <= 50]
[result] = [g['records'] for g in cases if g['sponsor']=='01530' and g['days']==22]
if len(result)!=28:
    raise ValueError('Cohort changed. Inspect records before publishing.')
Path('pantry-history.json').write_text(json.dumps(result,indent=None).replace('], [','],\n [')+'\n')
Path('pantry-cohorts.json').write_text('[\n'+',\n'.join(json.dumps(g) for g in cases)+'\n]\n')
