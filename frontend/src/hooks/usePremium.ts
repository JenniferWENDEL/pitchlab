import { useCallback, useEffect, useState } from "react";
import { hasPremium, isRevenueCatAvailable } from "../lib/revenuecat";

export function usePremium() {
  const [premium, setPremium] = useState(false);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    setLoading(true);
    if (!isRevenueCatAvailable()) {
      setPremium(false);
      setLoading(false);
      return;
    }
    const p = await hasPremium();
    setPremium(p);
    setLoading(false);
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return { premium, loading, refresh };
}
