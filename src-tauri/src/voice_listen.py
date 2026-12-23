"""Hears one request for Lodestone's voice control and writes down the words. Run by voice_app.rs with the hands-free
plugin's Python (faster-whisper). Nothing is saved or sent anywhere: the sound stays in memory on this PC.
In (one word a line): go, stop, quit. Out: one JSON a line: {"ev": "ready" | "listening" | "heard" | "text" | "error"}."""
import json, queue, sys, threading, time

import numpy as np
import sounddevice as sd
import webrtcvad

SR, FRAME = 16000, 480  # 30 ms
QUIET, GIVE_UP, LONGEST, IDLE = 1.1, 6.0, 15.0, 600.0  # seconds
HINT = ("Path of Exile loot filter. Show, hide or highlight mana flasks, life flasks, waystones, chaos orbs, divine orbs, exalted orbs, "
        "quarterstaves, rings, amulets, jewels, runes, for the next hour.")


def out(ev, **more):
    sys.stdout.write(json.dumps({"ev": ev, **more}) + "\n")
    sys.stdout.flush()


commands = queue.Queue()
model, ready = [None, None], threading.Event()


def read():
    for line in sys.stdin:
        commands.put(line.strip())
    commands.put("quit")


def load():
    try:
        from faster_whisper import WhisperModel
        try:
            model[0] = WhisperModel("base.en", device="cpu", compute_type="int8", cpu_threads=2, local_files_only=True)
        except Exception:
            model[0] = WhisperModel("base.en", device="cpu", compute_type="int8", cpu_threads=2)
    except Exception as e:
        model[1] = str(e)
    ready.set()


def listen():
    """The frames of one request: until a pause after some speech, `stop`, or nothing said for a while. None = quit."""
    frames, got, vad = [], queue.Queue(), webrtcvad.Vad(2)
    speech, quiet, start = 0, 0, time.monotonic()
    with sd.RawInputStream(samplerate=SR, blocksize=FRAME, dtype="int16", channels=1, callback=lambda d, *_: got.put(bytes(d))):
        out("listening")
        while True:
            try:
                c = commands.get_nowait()
                if c == "quit":
                    return None
                if c == "stop":
                    return frames if speech >= 5 else []
            except queue.Empty:
                pass
            try:
                f = got.get(timeout=0.5)
            except queue.Empty:
                if time.monotonic() - start > 3 and not frames:
                    raise RuntimeError("the microphone gave no sound")
                continue
            if len(f) != FRAME * 2:
                continue
            frames.append(f)
            if vad.is_speech(f, SR):
                speech, quiet = speech + 1, 0
                if speech == 5:
                    out("heard")
            else:
                quiet += 1
            took = time.monotonic() - start
            if speech >= 5 and quiet * 0.03 > QUIET or took > LONGEST:
                return frames if speech >= 5 else []
            if speech < 5 and took > GIVE_UP:
                return []


def words(frames):
    ready.wait()
    if model[0] is None:
        raise RuntimeError(model[1] or "speech recognition didn't load")
    audio = np.frombuffer(b"".join(frames), np.int16).astype(np.float32) / 32768
    segs, _ = model[0].transcribe(audio, language="en", beam_size=2, initial_prompt=HINT, condition_on_previous_text=False, without_timestamps=True)
    return " ".join(s.text.strip() for s in segs if not (s.no_speech_prob > 0.6 and s.avg_logprob < -0.5)).strip()


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    if len(sys.argv) > 2 and sys.argv[1] == "--file":  # a test: the words in a 16 kHz mono wav
        import wave
        load()
        with wave.open(sys.argv[2]) as w:
            out("text", text=words([w.readframes(w.getnframes())]))
        return
    threading.Thread(target=read, daemon=True).start()
    threading.Thread(target=load, daemon=True).start()
    out("ready")
    while True:
        try:
            c = commands.get(timeout=IDLE)  # not used for ten minutes: gone, so the game has the memory
        except queue.Empty:
            return
        if c == "quit":
            return
        if c != "go":
            continue
        try:
            f = listen()
            if f is None:
                return
            if f:
                out("done")
            out("text", text=words(f) if f else "")
        except Exception as e:
            out("error", text=str(e)[:200])


main()
