import { useRef, useState } from "react";
import OwnerDashboard from "./OwnerDashboard";
import PinPad, { PinSetup } from "./PinPad";
import { importBundle, parseImport } from "./ownerData";
import { useOwner } from "./useOwner";

export default function OwnerMode() {
  const owner = useOwner();

  if (!owner.ready) return <div className="owner-gate card">Loading…</div>;
  if (!owner.hasPin) return <PinSetup onSet={owner.setPin} />;
  if (!owner.unlocked) {
    return <EnterPin onUnlock={owner.unlock} onRecovered={owner.recoverFromBackup} />;
  }

  return <OwnerDashboard lock={owner.lock} touch={owner.touch} changePin={owner.setPin} />;
}

function EnterPin({
  onUnlock,
  onRecovered,
}: {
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
    <div className="owner-lock-screen">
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
      <button className="forgot-pin" onClick={() => fileRef.current?.click()}>
        Forgot PIN? Restore from a backup
      </button>
    </div>
  );
}
