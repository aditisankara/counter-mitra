import { useCallback, useEffect, useRef, useState } from "react";
import { db, getSettings } from "../db/db";
import { makePin, verifyPin } from "./crypto";

export interface OwnerApi {
  ready: boolean;
  hasPin: boolean;
  unlocked: boolean;
  /** Set the PIN for the first time (or after a reset) and unlock. */
  setPin: (pin: string) => Promise<void>;
  /** Try to unlock with a PIN. Returns success. */
  unlock: (pin: string) => Promise<boolean>;
  lock: () => void;
  /** Reset the inactivity auto-lock timer (call on owner interaction). */
  touch: () => void;
}

export function useOwner(): OwnerApi {
  const [ready, setReady] = useState(false);
  const [hasPin, setHasPin] = useState(false);
  const [unlocked, setUnlocked] = useState(false);
  const lockMsRef = useRef(5 * 60 * 1000);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    (async () => {
      const s = await getSettings();
      setHasPin(Boolean(s.ownerPinHash));
      lockMsRef.current = s.ownerLockMs;
      setReady(true);
    })();
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const lock = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
    setUnlocked(false);
  }, []);

  const armTimer = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(lock, lockMsRef.current);
  }, [lock]);

  const touch = useCallback(() => {
    if (unlocked) armTimer();
  }, [unlocked, armTimer]);

  const setPin = useCallback(
    async (pin: string) => {
      const { hash, salt } = await makePin(pin);
      await db.settings.update("singleton", { ownerPinHash: hash, ownerPinSalt: salt });
      setHasPin(true);
      setUnlocked(true);
      armTimer();
    },
    [armTimer],
  );

  const unlock = useCallback(
    async (pin: string) => {
      const s = await getSettings();
      const ok = await verifyPin(pin, s.ownerPinHash, s.ownerPinSalt);
      if (ok) {
        setUnlocked(true);
        armTimer();
      }
      return ok;
    },
    [armTimer],
  );

  return { ready, hasPin, unlocked, setPin, unlock, lock, touch };
}
