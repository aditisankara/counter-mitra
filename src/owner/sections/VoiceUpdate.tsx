import { useCallback, useEffect, useRef, useState } from "react";
import { db, getSettings } from "../../db/db";
import type { Item } from "../../db/types";
import { getPack, universalPack, type LangPack } from "../../lang";
import { buildMatchIndex, parse, type ParseContext } from "../../parser";
import {
  makeAdapter,
  type RecognitionAdapter,
  type RecognitionController,
} from "../../recognition";
import { Speaker } from "../../speech/speak";
import { fillPhrase } from "../../counter/resolve";
import { updatePrice } from "../ownerData";

type Phase = "idle" | "listening" | "thinking" | "confirm" | "done" | "nope";

export default function VoiceUpdate({ onChange }: { onChange: () => void }) {
  const [ready, setReady] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [pending, setPending] = useState<{ item: Item; price: number } | null>(null);
  const [heard, setHeard] = useState("");

  const ctxRef = useRef<ParseContext | null>(null);
  const packRef = useRef<LangPack | null>(null);
  const itemsRef = useRef<Map<number, Item>>(new Map());
  const speakerRef = useRef<Speaker | null>(null);
  const adapterRef = useRef<RecognitionAdapter | null>(null);
  const controllerRef = useRef<RecognitionController | null>(null);
  const langsRef = useRef<string[] | undefined>(undefined);

  useEffect(() => {
    (async () => {
      const [items, settings] = await Promise.all([db.items.toArray(), getSettings()]);
      const pack = getPack(settings.langPackId);
      packRef.current = pack; // for the confirm/update phrases
      const up = universalPack();
      ctxRef.current = { pack: up, index: buildMatchIndex(items, up), threshold: settings.confidenceThreshold };
      itemsRef.current = new Map(items.filter((i) => i.id != null).map((i) => [i.id as number, i]));
      speakerRef.current = new Speaker({ locales: pack.ttsLocales });
      langsRef.current = pack.recognitionLanguages;
      const primary = makeAdapter(settings.recognitionAdapter);
      adapterRef.current = (await primary.isAvailable()) ? primary : makeAdapter("web-speech");
      setReady(true);
    })();
  }, []);

  const start = useCallback(async () => {
    if (!ready || !adapterRef.current) return;
    setPending(null);
    setHeard("");
    const controller = adapterRef.current.create();
    controllerRef.current = controller;
    try {
      await controller.start({ languages: langsRef.current });
      setPhase("listening");
    } catch {
      setPhase("idle");
    }
  }, [ready]);

  const stop = useCallback(async () => {
    const controller = controllerRef.current;
    if (!controller) return;
    controllerRef.current = null;
    setPhase("thinking");
    const result = await controller.stop();
    setHeard(result.transcript);
    const parsed = parse(result.transcript, ctxRef.current!);
    if (parsed.kind === "update" && parsed.matched && parsed.price != null) {
      const item = itemsRef.current.get(parsed.matched.id);
      if (item) {
        setPending({ item, price: parsed.price });
        setPhase("confirm");
        void speakerRef.current?.speak(
          fillPhrase(packRef.current!.phrases.confirmUpdate, { item: item.name, price: parsed.price }),
        );
        return;
      }
    }
    setPhase("nope");
  }, []);

  const confirm = useCallback(async () => {
    if (!pending) return;
    await updatePrice(pending.item.id as number, pending.price, "owner-voice");
    void speakerRef.current?.speak(
      fillPhrase(packRef.current!.phrases.updateDone, { item: pending.item.name }),
    );
    setPhase("done");
    setPending(null);
    onChange();
  }, [pending, onChange]);

  return (
    <div className="voice-update">
      <p className="muted">
        Say e.g. “sugar is now forty eight”. The app repeats it; confirm with the tick.
      </p>

      <button
        className={`talk-btn ${phase === "listening" ? "rec" : ""}`}
        disabled={!ready || phase === "thinking"}
        onPointerDown={() => void start()}
        onPointerUp={() => void stop()}
        onPointerLeave={() => phase === "listening" && void stop()}
      >
        {!ready ? "Loading…" : phase === "listening" ? "● Listening… release" : "Hold & say new price"}
      </button>

      {heard && <p className="heard muted">heard: “{heard}”</p>}

      {phase === "confirm" && pending && (
        <div className="confirm-card">
          <div className="confirm-text">
            {pending.item.name} → <strong>₹{pending.price}</strong> /{pending.item.baseUnit}
          </div>
          <div className="confirm-actions">
            <button className="secondary big-action" onClick={() => void confirm()}>✓ Confirm</button>
            <button className="big-action" onClick={() => setPhase("idle")}>✗ Cancel</button>
          </div>
        </div>
      )}
      {phase === "nope" && (
        <p className="err">Couldn’t read a price update. Try “&lt;item&gt; is now &lt;price&gt;”.</p>
      )}
      {phase === "done" && <p className="ok">Price updated ✓</p>}
    </div>
  );
}
