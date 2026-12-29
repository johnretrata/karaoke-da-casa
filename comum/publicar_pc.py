"""Monta no ramo "versoes" a lista assinada dos programas do PC.

Uso: python3 publicar_pc.py <pasta montada> <pasta do ramo versoes> <versao> "<novidades>"
A pasta montada tem só o que vai para o PC: os dois .exe e "arquivos". A chave vem de KARAOKE_CHAVE e KARAOKE_SENHA.
"""
import base64, hashlib, json, os, re, shutil, subprocess, sys
from pathlib import Path

montada, ramo, versao, novidades = Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3], sys.argv[4]
pacote = int(re.search(r'const int Pacote = (\d+);', (Path(__file__).parent / 'Atualizador.cs').read_text(encoding='utf-8')).group(1))
arquivos = []
(ramo / 'pc').mkdir(exist_ok=True)
for p in sorted(x for x in montada.rglob('*') if x.is_file()):
    conta = hashlib.sha256(p.read_bytes()).hexdigest()
    arquivos.append({'nome': p.relative_to(montada).as_posix(), 'sha256': conta, 'tamanho': p.stat().st_size})
    shutil.copyfile(p, ramo / 'pc' / conta)
texto = json.dumps({'pacote': pacote, 'versao': versao, 'novidades': novidades, 'arquivos': arquivos}, ensure_ascii=False, indent=1).encode()
pem = subprocess.run(['openssl', 'pkcs12', '-in', os.environ['KARAOKE_CHAVE'], '-nocerts', '-nodes', '-passin', 'env:KARAOKE_SENHA'], check=True, capture_output=True).stdout
le, escreve = os.pipe()
os.write(escreve, pem)
os.close(escreve)
assinatura = subprocess.run(['openssl', 'dgst', '-sha256', '-sign', f'/dev/fd/{le}'], input=texto, pass_fds=[le], check=True, capture_output=True).stdout
(ramo / 'pc.txt').write_bytes(base64.b64encode(assinatura) + b'\n' + texto)
print('pacote', pacote, len(arquivos), 'arquivos')
