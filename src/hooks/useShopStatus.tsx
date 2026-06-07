import { supabase } from "@/integrations/supabase/client";
import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { toast } from "sonner";
import { useAuth } from "./useAuth";
import { sendEmailNotification } from "./useEmailSettings";

interface ShopStatusContextType {
  isOpen: boolean;
  isLoading: boolean;
  openShop: () => Promise<void>;
  closeShop: () => Promise<void>;
  refreshStatus: () => Promise<void>;
  lastUpdated: Date | null;
}

const ShopStatusContext = createContext<ShopStatusContextType | undefined>(
  undefined,
);

const SHOP_STATUS_CACHE_KEY = "shop_status_cache";
const CACHE_DURATION = 30 * 60 * 1000;

interface CachedShopStatus {
  isOpen: boolean;
  timestamp: number;
}

const getCachedStatus = (): boolean | null => {
  try {
    const cached = localStorage.getItem(SHOP_STATUS_CACHE_KEY);
    if (!cached) return null;

    const cacheData: CachedShopStatus = JSON.parse(cached);
    const now = Date.now();

    if (now - cacheData.timestamp > CACHE_DURATION) {
      localStorage.removeItem(SHOP_STATUS_CACHE_KEY);
      return null;
    }

    return cacheData.isOpen;
  } catch (error) {
    console.error("Error reading shop status cache:", error);
    localStorage.removeItem(SHOP_STATUS_CACHE_KEY);
    return null;
  }
};

const setCachedStatus = (isOpen: boolean) => {
  try {
    const cacheData: CachedShopStatus = {
      isOpen,
      timestamp: Date.now(),
    };
    localStorage.setItem(SHOP_STATUS_CACHE_KEY, JSON.stringify(cacheData));
  } catch (error) {
    console.error("Error setting shop status cache:", error);
  }
};

const clearStatusCache = () => {
  localStorage.removeItem(SHOP_STATUS_CACHE_KEY);
};

export function ShopStatusProvider({ children }: { children: ReactNode }) {
  const [isOpen, setIsOpen] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const { user } = useAuth();

  const isFetching = useRef(false);
  const hasFetchedOnce = useRef(false);
  const subscriptionRef = useRef<ReturnType<typeof supabase.channel> | null>(
    null,
  );
  const mountedRef = useRef(true);

  const fetchShopStatus = useCallback(async (forceRefresh: boolean = false) => {
    if (!forceRefresh && isFetching.current) {
      console.log("🚫 Already fetching shop status");
      return;
    }

    isFetching.current = true;

    try {
      if (!forceRefresh) {
        const cached = getCachedStatus();
        if (cached !== null) {
          setIsOpen(cached);
          setIsLoading(false);
          isFetching.current = false;
          hasFetchedOnce.current = true;
          return;
        }
      }

      const { data, error } = await supabase
        .from("shop_status")
        .select("is_open")
        .limit(1)
        .maybeSingle();

      if (!mountedRef.current) {
        console.log("⚠️ Component unmounted, skipping update");
        return;
      }

      if (error) {
        toast.error("Gagal memuat status toko");
        setIsOpen(false);
      } else if (data) {
        setIsOpen(data.is_open);
        setCachedStatus(data.is_open);
        setLastUpdated(new Date());
      } else {
        setIsOpen(false);
        setCachedStatus(false);
      }
    } catch (error) {
      if (mountedRef.current) {
        setIsOpen(false);
      }
    } finally {
      if (mountedRef.current) {
        setIsLoading(false);
        isFetching.current = false;
        hasFetchedOnce.current = true;
      }
    }
  }, []);

  const refreshStatus = useCallback(async () => {
    await fetchShopStatus(true);
  }, [fetchShopStatus]);

  useEffect(() => {
    if (user && !hasFetchedOnce.current) {
      fetchShopStatus();
    } else if (!user) {
      setIsLoading(false);
      setIsOpen(false);
      clearStatusCache();
    }
  }, [user, fetchShopStatus]);

  useEffect(() => {
    if (!user) {
      return;
    }

    if (subscriptionRef.current) {
      supabase.removeChannel(subscriptionRef.current);
      subscriptionRef.current = null;
    }

    const channel = supabase
      .channel("shop-status-changes-v2")
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "shop_status",
        },
        (payload) => {
          console.log("🔔 Realtime update received:", payload);
          if (payload.new && "is_open" in payload.new) {
            const newStatus = payload.new.is_open as boolean;
            setIsOpen(newStatus);
            setCachedStatus(newStatus);
            setLastUpdated(new Date());
          }
        },
      )
      .subscribe((status) => {
        // console.log("Subscription status:", status);
      });

    subscriptionRef.current = channel;

    return () => {
      if (subscriptionRef.current) {
        supabase.removeChannel(subscriptionRef.current);
        subscriptionRef.current = null;
      }
    };
  }, [user]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      hasFetchedOnce.current = false;
    };
  }, []);

  const openShop = useCallback(async () => {
    if (!user) {
      toast.error("User tidak ditemukan");
      return;
    }

    const previousStatus = isOpen;
    setIsOpen(true);
    setCachedStatus(true);

    try {
      const userName = user.email || "Unknown";
      const timestamp = new Date().toISOString();

      const { error: updateError } = await supabase
        .from("shop_status")
        .update({
          is_open: true,
          opened_at: timestamp,
          opened_by: user.id,
          updated_at: timestamp,
        })
        .neq("id", "00000000-0000-0000-0000-000000000000");

      if (updateError) {
        console.error("❌ Error updating shop status:", updateError);
        throw updateError;
      }

      supabase
        .from("shop_open_logs")
        .insert({
          action: "open",
          user_id: user.id,
          user_name: userName,
        })
        .then(({ error: logError }) => {
          if (logError) console.error("Error logging shop open:", logError);
        });

      sendEmailNotification("shop_open", { userName }).catch((error) =>
        console.error("Error sending email:", error),
      );

      setLastUpdated(new Date());
      toast.success("Toko berhasil dibuka!");
    } catch (error) {
      setIsOpen(previousStatus);
      setCachedStatus(previousStatus);

      toast.error("Gagal membuka toko");
    }
  }, [user, isOpen]);

  const closeShop = useCallback(async () => {
    if (!user) {
      toast.error("User tidak ditemukan");
      return;
    }

    const previousStatus = isOpen;
    setIsOpen(false);
    setCachedStatus(false);

    try {
      const userName = user.email || "Unknown";
      const timestamp = new Date().toISOString();

      const { error: updateError } = await supabase
        .from("shop_status")
        .update({
          is_open: false,
          closed_at: timestamp,
          closed_by: user.id,
          updated_at: timestamp,
        })
        .neq("id", "00000000-0000-0000-0000-000000000000");

      if (updateError) {
        throw updateError;
      }

      supabase
        .from("shop_open_logs")
        .insert({
          action: "close",
          user_id: user.id,
          user_name: userName,
        })
        .then(({ error: logError }) => {
          if (logError) console.error("Error logging shop close:", logError);
        });

      setLastUpdated(new Date());
      toast.success("Toko berhasil ditutup!");
    } catch (error) {
      setIsOpen(previousStatus);
      setCachedStatus(previousStatus);

      toast.error("Gagal menutup toko");
    }
  }, [user, isOpen]);

  return (
    <ShopStatusContext.Provider
      value={{
        isOpen,
        isLoading,
        openShop,
        closeShop,
        refreshStatus,
        lastUpdated,
      }}
    >
      {children}
    </ShopStatusContext.Provider>
  );
}

export function useShopStatus() {
  const context = useContext(ShopStatusContext);
  if (context === undefined) {
    throw new Error("useShopStatus must be used within a ShopStatusProvider");
  }
  return context;
}
