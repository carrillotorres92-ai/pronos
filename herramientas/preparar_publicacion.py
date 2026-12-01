"""Arma web/dist/: la copia del sitio que se sube a Cloudflare Pages.

Deja fuera datos-demo/ (son los datos de pago: en línea solo se leen del bucket privado, con plan activo) y las
capturas de las revisiones de diseño. Se niega a armarla si config.js sigue vacío (el sitio quedaría en modo demo)
o si encuentra una llave secreta.

Uso:  python preparar_publicacion.py
"""
import re, shutil, sys
from pathlib import Path

WEB = Path(__file__).resolve().parents[1]
SRC, DIST = WEB / "public", WEB / "dist"
FUERA = {"datos-demo", ".hallmark"}

config = (SRC / "js" / "config.js").read_text(encoding="utf-8")
if re.search(r"SUPABASE_URL\s*=\s*''", config) or re.search(r"SUPABASE_ANON_KEY\s*=\s*''", config):
    sys.exit("config.js está vacío: en línea el sitio quedaría en modo demo. Pon la Project URL y la llave publicable.")

if DIST.exists():
    shutil.rmtree(DIST)
shutil.copytree(SRC, DIST, ignore=lambda d, nombres: [n for n in nombres if n in FUERA])

secreto = re.compile(r"sb_secret_[A-Za-z0-9]|sk_(live|test)_[A-Za-z0-9]|whsec_[A-Za-z0-9]|service_role\"?\s*[:=]\s*['\"]ey")
for f in DIST.rglob("*"):
    if f.is_file() and f.suffix in {".html", ".js", ".css", ".json"} and secreto.search(f.read_text(encoding="utf-8", errors="ignore")):
        shutil.rmtree(DIST)
        sys.exit(f"ALTO: hay una llave secreta en {f.relative_to(DIST)}. Quítala antes de publicar.")

# sin BOM: algunos navegadores y validadores lo muestran como basura al inicio
for f in DIST.rglob("*"):
    if f.is_file() and f.suffix in {".html", ".js", ".css"}:
        b = f.read_bytes()
        if b.startswith(b"\xef\xbb\xbf"):
            f.write_bytes(b[3:])

# en línea, la tarea de los datos los sube al bucket; la página no debe pedir datos-demo
for f in (DIST / "js").glob("*.js"):
    t = f.read_text(encoding="utf-8")
    assert "datos-demo" not in t or f.name in ("supa.js", "config.js", "portada.js"), f.name

archivos = [p for p in DIST.rglob("*") if p.is_file()]
print(f"Listo: {len(archivos)} archivos en {DIST}")
for p in sorted(archivos):
    print("  ", p.relative_to(DIST))
