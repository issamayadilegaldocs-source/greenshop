import { useCallback, useEffect, useState } from "react";

const STORAGE_KEY = "maison-noura.admin.simple-mode.v1";
const CHANGE_EVENT = "maison-noura:admin-simple-mode";

function readInitial(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    // Simple Mode is ON by default so everyday non-technical staff immediately get a clean, easy UI.
    return raw === null ? true : raw === "1";
  } catch {
    return true;
  }
}

export function useAdminSimpleMode() {
  const [simpleMode, setSimpleModeState] = useState<boolean>(readInitial);

  useEffect(() => {
    const sync = () => setSimpleModeState(readInitial());
    window.addEventListener(CHANGE_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(CHANGE_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const setSimpleMode = useCallback((next: boolean) => {
    setSimpleModeState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next ? "1" : "0");
    } catch {
      /* ignore */
    }
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }, []);

  const toggleSimpleMode = useCallback(() => {
    setSimpleMode(!readInitial());
  }, [setSimpleMode]);

  return { simpleMode, setSimpleMode, toggleSimpleMode };
}
