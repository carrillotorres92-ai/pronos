"""Narración con voz sintética (Piper, sin conexión) para los videos cortos.

Requiere: pip install piper-tts. La voz se descarga una sola vez a ~/.cache/pixel_voz desde las
versiones públicas de Piper en GitHub (no se guarda en el repositorio).

Voces disponibles (VOZ):
  es-carlfm-x-low   (por omisión, dominio público, ritmo natural)
  es-mls_9972-low   (CC BY 4.0, dataset Multilingual LibriSpeech; más pausada)
  es-mls_10246-low  (CC BY 4.0)
Las voces CC BY 4.0 piden atribución: "Voz: Piper / MLS (CC BY 4.0)" en la descripción basta.

Uso desde otro script:
  from voz import Narrador
  n = Narrador()              # o Narrador('es-carlfm-x-low')
  dur = n.decir('Hola', 0.3)  # agrega la frase en el segundo 0.3 y devuelve su duración
  n.guardar('salida.wav', total=31.0)
"""
import hashlib, os, subprocess, tarfile, urllib.request, wave
from pathlib import Path

CACHE = Path(os.environ.get('PIXEL_VOZ_CACHE', Path.home() / '.cache' / 'pixel_voz'))
URL = 'https://github.com/rhasspy/piper/releases/download/v0.0.2/voice-{v}.tar.gz'
VOZ = os.environ.get('PIXEL_VOZ', 'es-carlfm-x-low')
RITMO = float(os.environ.get('PIXEL_VOZ_RITMO', '0.95'))  # <1 = más rápido


def modelo(v=VOZ):
    onnx = CACHE / v / f'{v}.onnx'
    if not onnx.exists():
        (CACHE / v).mkdir(parents=True, exist_ok=True)
        tmp = CACHE / f'{v}.tar.gz'
        urllib.request.urlretrieve(URL.format(v=v), tmp)
        with tarfile.open(tmp) as t:
            t.extractall(CACHE / v, filter='data')
        tmp.unlink()
    return onnx


class Narrador:
    def __init__(self, voz=VOZ, ritmo=RITMO):
        self.onnx, self.ritmo, self.frases = modelo(voz), ritmo, []

    def _wav(self, texto):
        h = hashlib.sha1(f'{self.onnx.name}|{self.ritmo}|{texto}'.encode()).hexdigest()[:16]
        f = CACHE / 'frases' / f'{h}.wav'
        if not f.exists():
            f.parent.mkdir(parents=True, exist_ok=True)
            subprocess.run(['python3', '-m', 'piper', '-m', str(self.onnx), '-f', str(f),
                            '--length-scale', str(self.ritmo), '--sentence-silence', '0.15'],
                           input=texto.encode(), check=True, capture_output=True)
            # quitar silencio inicial y final
            limpio = f.with_suffix('.l.wav')
            filtro = ('silenceremove=start_periods=1:start_threshold=-45dB,areverse,'
                      'silenceremove=start_periods=1:start_threshold=-45dB,areverse')
            subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', str(f), '-af', filtro, str(limpio)], check=True)
            limpio.replace(f)
        return f

    def duracion(self, texto):
        with wave.open(str(self._wav(texto))) as w:
            return w.getnframes() / w.getframerate()

    def decir(self, texto, inicio):
        self.frases.append((self._wav(texto), inicio))
        return self.duracion(texto)

    def guardar(self, destino, total):
        """Mezcla las frases en su segundo y escribe un WAV de 48 kHz estéreo del largo del video."""
        entradas, filtros = [], []
        for i, (f, s) in enumerate(self.frases):
            entradas += ['-i', str(f)]
            ms = int(s * 1000)
            filtros.append(f'[{i}]aresample=48000,adelay={ms}|{ms}[a{i}]')
        n = len(self.frases)
        mezcla = ''.join(f'[a{i}]' for i in range(n))
        filtros.append(f'{mezcla}amix=inputs={n}:normalize=0,'
                       f'highpass=f=80,acompressor=threshold=-18dB:ratio=3,loudnorm=I=-16:TP=-1.5,'
                       f'apad,atrim=0:{total},aformat=channel_layouts=stereo[out]')
        subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', *entradas, '-filter_complex', ';'.join(filtros),
                        '-map', '[out]', '-ar', '48000', str(destino)], check=True)
        return destino
