p=open('page.html',encoding='utf8').read(); s=open('scene.js',encoding='utf8').read(); i=s.index('const V3 =')
o=p.replace('/*@@*/',s[:i]+'const DATA = '+open('data.json',encoding='utf8').read()+';\n'+s[i:]); open('../index.html','w',encoding='utf8').write(o); print('built',len(o))
