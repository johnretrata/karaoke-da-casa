# Gera arquivos/tv/palavras.txt a partir do wordfreq 3.1.1 (pasta aberta do .whl). Uso: python gera_palavras.py <pasta wordfreq/data> <saida>
import gzip,msgpack,sys,re
dados,saida=sys.argv[1:]
UMA={'pt':'aeoéàóôh','es':'aeoyuh','it':'aeoèòi','en':'aio','fr':'ayàôo'}
# Pedaços curtos que não são palavras ("ro", "go") atrapalhariam: em português e inglês, só valem estas de até 3 letras.
CURTAS={'pt':set('''ah ai aí ao as às da dá de dê dó do eh ei em és eu fé fã há hã hei hum ir já la lá lê lo lê li ma má me mi né na nã no nó nu os ou oh oi ôh pá pé pó pô pra pro rei réu ri rí rir rio rua ruim se sé sê sei seu sem sim só sob sol som son sou sua sul tá te tê ti tô tu tão um uma uns vá vã vai vão ver vez vê vi vil vim vir voz vós viu vou véu
 aos ano asa ato ave avó avô azul bar bem bis boa boi bom cai cal cão céu com cor crê cru cós cem dar das dei deu dez dia diz doa doe dói dom dor dos dou ela ele elo era ego fez foi fim fio fiz flor for fui fria gás gol hoje ido ira isso jaz joá lar lei ler leu léu lua luz luta mãe mais mal mão mar mas mau meu mel mês mil mim nem nas nos não nós num nua ode olá ora paz par pai pau pão pés pia por pôr pôs põe pois que quê quem rap ria riu roi rói rum sal são ser seu sua sus tal tem têm ter teu tia tio tom toda trem três tua tchau ué uai uau usa uva via voa vêm vem vão voo xis zé zen cá aí fã iaiá ioiô lhe lhes ali aro eis eva eta êta ôba oba opa epa hem hein bah baú blá céus dás dão ido iam ias irá sai saí saia sair caí nus nuns viu lés leva até faz uso ama amo ame ana nao pós daí max más ovo chá alô seis ida une bar san red sub gay fãs clã grã mal pés ata ré dai vôo zás via ex tv cd dvd ti'''.split()),
 'en':set('''am an as at be by do go ha he hi if in is it la me my no of oh ok on or so to uh um up us we ya yo'''.split())}
N={'pt':90000,'en':30000,'es':25000,'it':15000,'fr':15000}
with open(saida,'w',encoding='utf-8',newline='\n') as f:
    f.write('# Frequência de palavras, tirada do wordfreq 3.1.1 (github.com/rspeer/wordfreq), licença CC BY-SA 4.0. Cada linha: custo e palavras.\n')
    for l in ['pt','en','es','it','fr']:
        d=msgpack.unpackb(gzip.open(f'{dados}/large_{l}.msgpack.gz').read(),raw=False)
        f.write('='+l+'\n'); n=0
        for c,ps in enumerate(d[1:]):
            ps=[p for p in ps if re.fullmatch(r"[^\W\d_]+(['’-][^\W\d_]+)*['’]?",p) and (len(p)>1 or p in UMA[l])]
            if l=='pt': ps=[p for p in ps if len(p)<2 or len(p)>3 or p in CURTAS[l]]
            ps=[p for p in ps if p!='agente' and not re.fullmatch(r'(ah|ha|oh|la|lá|na){2,}h?',p)] # quase sempre "a gente", "ah ah"
            if l=='en': ps=[p for p in ps if len(p)!=2 or p in CURTAS[l]]
            if len(ps)==0: continue
            f.write(str(c)+' '+' '.join(ps)+'\n'); n+=len(ps)
            if n>N[l]: break
