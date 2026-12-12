import { useCallback, useEffect, useRef, useState } from "react";
import { db, getSettings } from "../../db/db";
import type { Item } from "../../db/types";
import { getPack, universalPack, type LangPack } from "../../lang";
import { buildMatchIndex, normalize, parse, type ParseContext } from "../../parser";
import {
  makeAdapter,
  type RecognitionAdapter,
  type RecognitionController,
} from "../../recognition";
import { Speaker } from "../../speech/speak";
import { fillPhrase } from "../../counter/resolve";
import { addItem, updatePrice } from "../ownerData";
import { parseVoiceItemCreation, type VoiceItemDraft } from "../voiceCreate";

type Phase = "idle" | "listening" | "thinking" | "confirm" | "done" | "nope";
type Mode = "update" | "create";
type Pending =
  | { kind: "update"; item: Item; price: number; certain: boolean }
  | { kind: "create"; draft: VoiceItemDraft };

function tidyPrice(value: number): string {
  return Number.isInteger(value) ? String(value) : String(Math.round(value * 100) / 100);
}

export default function VoiceUpdate({ onChange }: { onChange: () => void }) {
  const [ready, setReady] = useState(false);
  const [mode, setMode] = useState<Mode>("update");
  const [phase, setPhase] = useState<Phase>("idle");
  const [pending, setPending] = useState<Pending | null>(null);
  const [heard, setHeard] = useState("");
  const [errorText, setErrorText] = useState("");

  const ctxRef = useRef<ParseContext | null>(null);
  const packRef = useRef<LangPack | null>(null);
  const itemListRef = useRef<Item[]>([]);
  const itemsRef = useRef<Map<number, Item>>(new Map());
  const speakerRef = useRef<Speaker | null>(null);
  const adapterRef = useRef<RecognitionAdapter | null>(null);
  const controllerRef = useRef<RecognitionController | null>(null);
  const langsRef = useRef<string[] | undefined>(undefined);

  const rebuildItems = useCallback((items: Item[]) => {
    const up = universalPack();
    itemListRef.current = items;
    itemsRef.current = new Map(items.filter((i) => i.id != null).map((i) => [i.id as number, i]));
    if (ctxRef.current) ctxRef.current.index = buildMatchIndex(items, up);
  }, []);

  useEffect(() => {
    (async () => {
      const [items, settings] = await Promise.all([db.items.toArray(), getSettings()]);
      const pack = getPack(settings.langPackId);
      const up = universalPack();
      packRef.current = pack;
      ctxRef.current = {
        pack: up,
        index: buildMatchIndex(items, up),
        threshold: settings.confidenceThreshold,
      };
      rebuildItems(items);
      speakerRef.current = new Speaker({ locales: pack.ttsLocales });
      langsRef.current = pack.recognitionLanguages;
      const primary = makeAdapter(settings.recognitionAdapter);
      adapterRef.current = (await primary.isAvailable()) ? primary : makeAdapter("web-speech");
      setReady(true);
    })();
  }, [rebuildItems]);

  const reset = useCallback((nextMode?: Mode) => {
    if (nextMode) setMode(nextMode);
    setPending(null);
    setHeard("");
    setErrorText("");
    setPhase("idle");
  }, []);

  const start = useCallback(async () => {
    if (!ready || !adapterRef.current) return;
    setPending(null);
    setHeard("");
    setErrorText("");
    const controller = adapterRef.current.create();
    controllerRef.current = controller;
    try {
      const languages = adapterRef.current.mode === "audio" ? undefined : langsRef.current;
      await controller.start({ languages });
      setPhase("listening");
    } catch (error) {
      controllerRef.current = null;
      setErrorText(String(error));
      setPhase("nope");
    }
  }, [ready]);

  const stop = useCallback(async () => {
    const controller = controllerRef.current;
    if (!controller) return;
    controllerRef.current = null;
    setPhase("thinking");
    try {
      const result = await controller.stop();
      setHeard(result.transcript);
      const hypotheses = Array.from(new Set([result.transcript, ...result.alternatives].filter(Boolean)));

      if (mode === "update") {
        for (const hypothesis of hypotheses) {
          const parsed = parse(hypothesis, ctxRef.current!);
          if (parsed.kind !== "update" || !parsed.matched || parsed.price == null) continue;
          const item = itemsRef.current.get(parsed.matched.id);
          if (!item) continue;
          setPending({ kind: "update", item, price: parsed.price, certain: parsed.certain });
          setPhase("confirm");
          void speakerRef.current?.speak(
            fillPhrase(packRef.current!.phrases.confirmUpdate, { item: item.name, price: parsed.price }),
          );
          return;
        }
        setErrorText("Try “<item> is now <price>”, using an existing item name or alias.");
        setPhase("nope");
        return;
      }

      let reason = "Say the item name, quantity/unit, and price.";
      for (const hypothesis of hypotheses) {
        const created = parseVoiceItemCreation(hypothesis);
        if (!created.ok) {
          reason = created.reason;
          continue;
        }
        const up = universalPack();
        const terms = [created.draft.name, ...created.draft.aliases].map((term) => normalize(term, up));
        const duplicate = itemListRef.current.find((item) =>
          [item.name, ...item.aliases].some((term) => terms.includes(normalize(term, up))),
        );
        if (duplicate) {
          setErrorText(`“${duplicate.name}” already exists. Use Price change instead.`);
          setPhase("nope");
          return;
        }
        setPending({ kind: "create", draft: created.draft });
        setPhase("confirm");
        void speakerRef.current?.speak(
          fillPhrase(packRef.current!.phrases.confirmUpdate, {
            item: created.draft.name,
            price: created.draft.quotedPrice,
          }),
        );
        return;
      }
      setErrorText(reason);
      setPhase("nope");
    } catch (error) {
      setErrorText(`Speech recognition failed: ${String(error)}`);
      setPhase("nope");
    }
  }, [mode]);

  const confirm = useCallback(async () => {
    if (!pending) return;
    if (pending.kind === "update") {
      await updatePrice(pending.item.id as number, pending.price, "owner-voice");
      void speakerRef.current?.speak(
        fillPhrase(packRef.current!.phrases.updateDone, { item: pending.item.name }),
      );
    } else {
      const d = pending.draft;
      const id = await addItem({
        name: d.name.trim(),
        aliases: d.aliases,
        baseUnit: d.baseUnit,
        pricePerUnit: d.pricePerUnit,
      }, "owner-voice");
      const now = Date.now();
      rebuildItems([...itemListRef.current, {
        id,
        name: d.name.trim(),
        aliases: d.aliases,
        baseUnit: d.baseUnit,
        pricePerUnit: d.pricePerUnit,
        variantGroup: null,
        createdAt: now,
        updatedAt: now,
      }]);
      void speakerRef.current?.speak(
        fillPhrase(packRef.current!.phrases.updateDone, { item: d.name }),
      );
    }
    setPhase("done");
    setPending(null);
    onChange();
  }, [pending, onChange, rebuildItems]);

  const editDraft = (patch: Partial<VoiceItemDraft>) => {
    setPending((current) => current?.kind === "create"
      ? { kind: "create", draft: { ...current.draft, ...patch } }
      : current);
  };

  return (
    <div className="voice-update">
      <div className="segmented">
        <button className={mode === "update" ? "active" : ""} onClick={() => reset("update")}>
          Price change
        </button>
        <button className={mode === "create" ? "active" : ""} onClick={() => reset("create")}>
          New item
        </button>
      </div>

      <p className="muted">
        {mode === "update"
          ? "Say “sugar is now forty eight”, then confirm."
          : "Say “kesar, one gram, 300 rupees” or “ಏಲಕ್ಕಿ, 100 ಗ್ರಾಂ, 80 ರೂಪಾಯಿ”, then confirm."}
      </p>

      <button
        className={`talk-btn ${phase === "listening" ? "rec" : ""}`}
        disabled={!ready || phase === "thinking"}
        onPointerDown={() => void start()}
        onPointerUp={() => void stop()}
        onPointerLeave={() => phase === "listening" && void stop()}
      >
        {!ready
          ? "Loading…"
          : phase === "listening"
            ? "Listening… release when done"
            : mode === "create"
              ? "Hold & describe new item"
              : "Hold & say new price"}
      </button>

      {heard && <p className="heard muted">heard: “{heard}”</p>}

      {phase === "confirm" && pending?.kind === "update" && (
        <div className="confirm-card">
          {!pending.certain && <p className="warn-line">Is this the right item? What you said only sounds similar.</p>}
          <div className="confirm-text">
            {pending.item.name} → <strong>₹{pending.price}</strong> /{pending.item.baseUnit}
          </div>
          <ConfirmActions onConfirm={confirm} onCancel={() => reset()} />
        </div>
      )}

      {phase === "confirm" && pending?.kind === "create" && (
        <div className="confirm-card">
          <strong>Check the new item</strong>
          <label className="field">
            Name
            <input value={pending.draft.name} onChange={(e) => editDraft({ name: e.target.value })} />
          </label>
          <div className="field-pair">
            <label className="field">
              Store price per
              <input value={pending.draft.baseUnit} readOnly />
            </label>
            <label className="field">
              Price ₹/{pending.draft.baseUnit}
              <input
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                value={tidyPrice(pending.draft.pricePerUnit)}
                onChange={(e) => editDraft({ pricePerUnit: Number(e.target.value) })}
              />
            </label>
          </div>
          <p className="muted voice-quote">
            Heard price: ₹{pending.draft.quotedPrice} for {pending.draft.quotedQuantity} {pending.draft.quotedUnit}
          </p>
          <ConfirmActions
            onConfirm={confirm}
            onCancel={() => reset()}
            disabled={!pending.draft.name.trim() || !(pending.draft.pricePerUnit >= 0)}
          />
        </div>
      )}

      {phase === "nope" && <p className="err">{errorText || "Couldn’t understand that."}</p>}
      {phase === "done" && (
        <p className="ok">{mode === "create" ? "Item added" : "Price updated"}</p>
      )}
    </div>
  );
}

function ConfirmActions({
  onConfirm,
  onCancel,
  disabled = false,
}: {
  onConfirm: () => Promise<void>;
  onCancel: () => void;
  disabled?: boolean;
}) {
  return (
    <div className="actions left">
      <button className="primary" disabled={disabled} onClick={() => void onConfirm()}>
        Save
      </button>
      <button onClick={onCancel}>Cancel</button>
    </div>
  );
}
