import re,json,subprocess
def pick(p,f):
    t=open(p).read(); t=re.sub(r'<<<<<<< [^\n]*\n(.*?)=======\n(.*?)>>>>>>> [^\n]*\n',lambda m:f(m[1],m[2]),t,flags=re.S); open(p,'w').write(t)
pick('scripts/check-cost-screen.mjs',lambda a,b:b.replace('await press("cost-fold-run-file");','await press("cost-fold-run-energy"); await press("cost-fold-run-file");'))
pick('src/cost/operating.js',lambda a,b:b.replace('DATA.sources[s] ??','sourceOf(s) ??'))
pick('src/ui/cost-running.js',lambda a,b:b.replace('make, table, list','make, table, energy(), list'))
show=lambda r:json.loads(subprocess.run(['git','show',r+':validation/data/cost/sources.json'],capture_output=True,text=True).stdout)
a,b=show('HEAD'),show('MERGE_HEAD'); b['sources']={**b['sources'],**{k:v for k,v in a['sources'].items() if k not in b['sources']}}
open('validation/data/cost/sources.json','w').write(json.dumps(b,ensure_ascii=False,indent=1)+'\n')
