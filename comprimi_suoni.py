#!/usr/bin/env python3
"""Comprime i suoni del gioco per caricarli in fretta: suoni brevi e voci in MP3, suoni in loop in FLAC
(senza perdita e senza stacco alla ripetizione). I WAV originali restano dove sono: sono i sorgenti.
Scrive in suoni/c/. Rifà solo i file mancanti o più vecchi del WAV.
  python3 comprimi_suoni.py"""
import os, glob, subprocess, wave
import numpy as np

QUI = os.path.dirname(os.path.abspath(__file__))
SUONI, OUT = os.path.join(QUI, 'suoni'), os.path.join(QUI, 'suoni', 'c')
LOOP = {'ambiente', 'battito', 'zona', 'bus_motore', 'bus_strada', 'paracadute', 'vento_caduta', 'vento_forte', 'fontana'}

def da_rifare(src, dst):
    return not os.path.exists(dst) or os.path.getmtime(dst) < os.path.getmtime(src)

def mp3(src, dst, voce):
    canali = int(subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=channels', '-of', 'csv=p=0', src], capture_output=True, text=True).stdout.strip() or 1)
    bitrate = ('96k' if voce else '128k') if canali == 1 else '192k'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', src, '-c:a', 'libmp3lame', '-b:a', bitrate, dst], check=True)

def anello_ambiente(src, dst, secondi=90, dissolvenza=3.0):
    # il vento di sottofondo è lungo minuti: ne tengo un giro di un minuto e mezzo che si richiude su se stesso
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', src, '-t', str(secondi + dissolvenza), '-ac', '2', '-ar', '48000', '-f', 'f32le', '-'], capture_output=True).stdout
    x = np.frombuffer(raw, np.float32).reshape(-1, 2).copy(); n = int(dissolvenza * 48000)
    y = x[n:].copy(); t = np.linspace(0, 1, n)[:, None]
    y[-n:] = y[-n:] * np.sqrt(1 - t) + x[:n] * np.sqrt(t)
    tmp = dst + '.wav'
    w = wave.open(tmp, 'wb'); w.setnchannels(2); w.setsampwidth(2); w.setframerate(48000); w.writeframes((np.clip(y, -1, 1) * 32767).astype('<i2').tobytes()); w.close()
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', tmp, '-c:a', 'flac', dst], check=True); os.remove(tmp)

def main():
    os.makedirs(os.path.join(OUT, 'voci'), exist_ok=True)
    fatti = 0
    for src in sorted(glob.glob(os.path.join(SUONI, '*.wav'))):
        nome = os.path.basename(src)[:-4]
        dst = os.path.join(OUT, nome + ('.flac' if nome in LOOP else '.mp3'))
        if not da_rifare(src, dst): continue
        if nome == 'ambiente': anello_ambiente(src, dst)
        elif nome in LOOP: subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', src, '-c:a', 'flac', dst], check=True)
        else: mp3(src, dst, False)
        fatti += 1
    for src in sorted(glob.glob(os.path.join(SUONI, 'voci', '*.wav'))):
        dst = os.path.join(OUT, 'voci', os.path.basename(src)[:-4] + '.mp3')
        if da_rifare(src, dst): mp3(src, dst, True); fatti += 1
    print('file compressi:', fatti)

if __name__ == '__main__': main()
