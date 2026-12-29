# Atualiza versoes.json. Uso: python3 publicar.py <codigo> <versao> "<novidades>"
import hashlib, json, sys
codigo, versao, novidades = sys.argv[1:]
nome = f'Karaoke-da-Casa-{versao}.apk'
v = {'android': {'codigo': int(codigo), 'versao': versao, 'arquivo': 'https://raw.githubusercontent.com/johnretrata/karaoke-da-casa/versoes/' + nome,
     'sha256': hashlib.sha256(open(nome, 'rb').read()).hexdigest(), 'novidades': novidades}}
json.dump(v, open('versoes.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=2)
