"""Records the coach lines into public/voice. Needs kokoro-onnx, ffmpeg, node and the Kokoro v1.0 model files.

  python tools/voice.py <folder with kokoro-v1.0.onnx and voices-v1.0.bin>
"""
import json, pathlib, subprocess, sys
import numpy as np
from kokoro_onnx import Kokoro

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / 'public/voice'
models = pathlib.Path(sys.argv[1])
moves = json.loads(subprocess.check_output(['node', '--input-type=module', '-e',
    f"import {{EXERCISES}} from '{ROOT}/lib/exercises.js'; console.log(JSON.stringify(EXERCISES))"]))
lines = {'get-ready': 'Get ready. First up:', 'next': 'Rest. Next up:', 'last-round': 'Last round! Next up:', 'go': 'Go!',
         'switch': 'Switch sides.', 'halfway': 'Halfway there.', 'done': "That's it, session done. Great work!"}
for id, m in moves.items():
    lines[f'name-{id}'] = m['name'] + '.'
    lines[f'cue-{id}'] = m['cue']
tts = Kokoro(str(models / 'kokoro-v1.0.onnx'), str(models / 'voices-v1.0.bin'))
OUT.mkdir(exist_ok=True)
for name, text in lines.items():
    audio, rate = tts.create(text, voice='af_heart', speed=1.0, lang='en-us')
    loud = np.flatnonzero(np.abs(audio) > 0.01)
    audio = audio[max(0, loud[0] - rate // 50):loud[-1] + rate // 12]
    audio = np.tanh(audio * 0.16 / np.sqrt(np.mean(audio ** 2)))
    audio = np.concatenate([audio, np.zeros(rate // 7)]).astype(np.float32)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(rate), '-ac', '1', '-i', '-', '-b:a', '48k', str(OUT / f'{name}.mp3')], input=audio.tobytes(), check=True)
