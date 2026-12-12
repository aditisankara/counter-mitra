import { useState } from "react";

export function PinSetup({
  onSet,
  firstTitle = "Set an owner PIN",
}: {
  onSet: (pin: string) => Promise<void>;
  firstTitle?: string;
}) {
  const [first, setFirst] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [stage, setStage] = useState<"first" | "confirm">("first");
  const [error, setError] = useState<string | null>(null);

  const submit = async (pin: string) => {
    if (stage === "first") {
      setFirst(pin);
      setConfirmation("");
      setStage("confirm");
      setError(null);
      return;
    }
    if (pin !== first) {
      setError("PINs didn’t match. Start again.");
      setFirst("");
      setConfirmation("");
      setStage("first");
      return;
    }
    await onSet(pin);
  };

  return (
    <PinPad
      title={stage === "first" ? firstTitle : "Re-enter the PIN"}
      value={stage === "first" ? first : confirmation}
      setValue={stage === "first" ? setFirst : setConfirmation}
      onSubmit={submit}
      error={error}
    />
  );
}

export default function PinPad({
  title,
  value,
  setValue,
  onSubmit,
  error,
}: {
  title: string;
  value: string;
  setValue: (value: string) => void;
  onSubmit: (pin: string) => void;
  error: string | null;
}) {
  const press = (digit: string) => value.length < 8 && setValue(value + digit);
  const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];
  return (
    <div className="pinpad">
      <h2>{title}</h2>
      <div className="pin-dots">
        {Array.from({ length: Math.max(4, value.length) }).map((_, index) => (
          <span key={index} className={index < value.length ? "dot on" : "dot"} />
        ))}
      </div>
      {error && <p className="err">{error}</p>}
      <div className="pin-keys">
        {keys.map((key) => <button key={key} onClick={() => press(key)}>{key}</button>)}
        <button className="pin-clear" onClick={() => setValue("")}>C</button>
        <button onClick={() => press("0")}>0</button>
        <button className="pin-back" onClick={() => setValue(value.slice(0, -1))}>⌫</button>
      </div>
      <button className="secondary big-action" disabled={value.length < 4} onClick={() => onSubmit(value)}>
        Continue
      </button>
      <p className="muted pin-note">At least 4 digits. The PIN is stored hashed on this phone only.</p>
    </div>
  );
}
