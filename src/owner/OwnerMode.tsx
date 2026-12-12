import { useRef, useState } from "react";
import Icon from "../components/Icon";
import OwnerDashboard from "./OwnerDashboard";
import PinPad, { PinSetup } from "./PinPad";
import { importBundle, parseImport } from "./ownerData";
import { useOwner } from "./useOwner";

export default function OwnerMode({ onExit }: { onExit: () => void }) {
  const owner = useOwner();

  if (!owner.ready) return <div className="pin-screen" />;
  if (!owner.hasPin) return <div className="pin-screen"><ExitButton onExit={onExit} /><PinSetup onSet={owner.setPin} /></div>;
  if (!owner.unlocked) {
    return <EnterPin onExit={onExit} onUnlock={owner.unlock} onRecovered={owner.recoverFromBackup} />;
  }

  return <OwnerDashboard lock={owner.lock} exit={onExit} touch={owner.touch} changePin={owner.setPin} />;
}

function ExitButton({ onExit }: { onExit: () => void }) {
  return <button className="icon-btn pin-exit" aria-label="Back to counter" onClick={onExit}><Icon name="back" /></button>;
}

function EnterPin({
  onExit,
  onUnlock,
  onRecovered,
}: {
  onExit: () => void;
  onUnlock: (pin: string) => Promise<boolean>;
  onRecovered: () => Promise<void>;
}) {
  const [value, setValue] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const onSubmit = async (pin: string) => {
    const ok = await onUnlock(pin);
    if (!ok) {
      setErr("Wrong PIN.");
      setValue("");
    }
  };

  const restore = async (file: File) => {
    try {
      const parsed = parseImport(await file.text());
      if (!confirm("Restore this backup and set a new owner PIN? Your current catalogue will be replaced.")) return;
      await importBundle(parsed, "replace");
      await onRecovered();
    } catch (error) {
      setErr(`Restore failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  };

  return (
    <div className="pin-screen">
      <ExitButton onExit={onExit} />
      <PinPad title="Enter owner PIN" value={value} setValue={setValue} onSubmit={onSubmit} error={err} />
      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void restore(file);
          event.target.value = "";
        }}
      />
      <button className="text-btn" onClick={() => fileRef.current?.click()}>
        Forgot PIN? Restore from a backup
      </button>
    </div>
  );
}
