import { useEffect, useRef, useState } from "react";
import { Square, Volume2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { germanVoice, spokenGerman } from "@/lib/speech";
import { loadWordAudio } from "@/lib/word-audio-player";

/** Plays the recorded pronunciation when the word has one (audioPath), the device voice otherwise. */
export function GermanAudio({ text, label = "Écouter le mot", autoPlay = false, large = false, audioPath }: { text: string; label?: string; autoPlay?: boolean; large?: boolean; audioPath?: string | null | undefined }) {
  const [voice, setVoice] = useState<SpeechSynthesisVoice | null>(null);
  const [recorded, setRecorded] = useState<string | null>(null);
  const [recordedPending, setRecordedPending] = useState(() => Boolean(audioPath));
  const [playing, setPlaying] = useState(false);
  const current = useRef<SpeechSynthesisUtterance | null>(null);
  const player = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    if (!("speechSynthesis" in window) || !("SpeechSynthesisUtterance" in window)) return;
    const synth = window.speechSynthesis;
    const load = () => setVoice(germanVoice(synth.getVoices()));
    load();
    synth.addEventListener("voiceschanged", load);
    return () => synth.removeEventListener("voiceschanged", load);
  }, []);

  // The file is fetched before any tap, so playback starts inside the tap itself (required on iPhone).
  useEffect(() => {
    const pending = loadWordAudio(audioPath);
    setRecorded(null);
    setRecordedPending(Boolean(pending));
    if (!pending) return;
    let active = true;
    pending.then((url) => { if (active) setRecorded(url); }, () => undefined)
      .finally(() => { if (active) setRecordedPending(false); });
    return () => { active = false; };
  }, [audioPath]);

  useEffect(() => () => {
    if (player.current) { player.current.onended = null; player.current.onerror = null; player.current.pause(); player.current = null; }
    if (current.current) {
      current.current.onend = null;
      current.current.onerror = null;
      window.speechSynthesis.cancel();
      current.current = null;
    }
  }, [text]);

  const spoken = spokenGerman(text);
  const ready = Boolean(spoken) && !recordedPending && Boolean(recorded || voice);
  const auto = useRef(false);
  useEffect(() => {
    if (autoPlay && ready && !auto.current) { auto.current = true; listen(); }
  }); // eslint-disable-line react-hooks/exhaustive-deps

  if (!spoken || (!voice && !recorded && !recordedPending)) return null;

  function speak() {
    if (!voice) { setPlaying(false); toast.error("Lecture indisponible sur cet appareil. Réessayez."); return; }
    const synth = window.speechSynthesis;
    synth.cancel();
    const utterance = new SpeechSynthesisUtterance(spoken);
    utterance.voice = voice;
    utterance.lang = voice.lang;
    utterance.rate = 0.85;
    utterance.onend = () => { current.current = null; setPlaying(false); };
    utterance.onerror = (event) => {
      current.current = null;
      setPlaying(false);
      if (event.error !== "canceled" && event.error !== "interrupted") {
        toast.error("Lecture indisponible sur cet appareil. Réessayez.");
      }
    };
    current.current = utterance;
    setPlaying(true);
    synth.speak(utterance);
  }

  function playRecorded(url: string) {
    const audio = new Audio(url);
    let failed = false;
    const fallback = () => {
      if (failed || player.current !== audio) return;
      failed = true;
      player.current = null;
      speak();
    };
    audio.onended = () => { if (player.current === audio) { player.current = null; setPlaying(false); } };
    audio.onerror = fallback;
    player.current = audio;
    setPlaying(true);
    audio.play().catch((error: unknown) => {
      // The browser refused to start sound without a tap: wait for the student to press the button.
      if (error instanceof Error && error.name === "NotAllowedError") {
        if (player.current === audio) { player.current = null; setPlaying(false); }
      } else fallback();
    });
  }

  function listen() {
    if (playing) {
      if (player.current) { player.current.onended = null; player.current.onerror = null; player.current.pause(); player.current = null; }
      if (voice) window.speechSynthesis.cancel();
      current.current = null;
      setPlaying(false);
      return;
    }
    if (recorded) playRecorded(recorded); else speak();
  }

  return (
    <Button type="button" size="icon" variant="outline" className={large ? "h-20 w-20 shrink-0 rounded-full [&_svg]:size-9" : "h-11 w-11 shrink-0"}
      aria-label={playing ? "Arrêter la lecture" : label} title={playing ? "Arrêter la lecture" : label}
      aria-pressed={playing} disabled={recordedPending} onClick={listen}>
      {playing ? <Square aria-hidden="true" /> : <Volume2 aria-hidden="true" />}
    </Button>
  );
}
