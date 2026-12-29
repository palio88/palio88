"""Word-level transcript of a 16 kHz mono WAV, run locally: transcribe.py in.wav out.json model language"""
import json, sys, wave
import numpy as np
from faster_whisper import WhisperModel

src, out, model, language = sys.argv[1:]
with wave.open(src) as f:  # read directly; avoids depending on PyAV's decoder
    assert (f.getframerate(), f.getnchannels(), f.getsampwidth()) == (16000, 1, 2)
    audio = np.frombuffer(f.readframes(f.getnframes()), np.int16).astype(np.float32) / 32768
segments, _ = WhisperModel(model, device="cpu", compute_type="int8").transcribe(
    audio, language=language, word_timestamps=True, condition_on_previous_text=False)
words = [{"text": w.word.strip(), "start": round(float(w.start), 3), "end": round(float(w.end), 3)}
         for s in segments for w in s.words if w.word.strip()]
json.dump(words, open(out, "w"), ensure_ascii=False)
