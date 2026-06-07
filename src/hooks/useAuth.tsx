import { supabase } from "@/integrations/supabase/client";
import { Session, User } from "@supabase/supabase-js";
import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";

type AppRole = "owner" | "kasir";

interface AuthContextType {
  user: User | null;
  session: Session | null;
  role: AppRole | null;
  isLoading: boolean;
  signIn: (email: string, password: string) => Promise<{ error: Error | null }>;
  signUp: (
    email: string,
    password: string,
    fullName: string,
    role: AppRole,
  ) => Promise<{ error: Error | null }>;
  signOut: () => Promise<void>;
  refreshRole: () => Promise<void>; // NEW: manual refresh
  isOwner: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const ROLE_CACHE_KEY = "app_user_role";
const ROLE_CACHE_TIMESTAMP_KEY = "app_user_role_timestamp";
const CACHE_DURATION = 24 * 60 * 60 * 1000; // 24 jam dalam milliseconds

interface CachedRole {
  role: AppRole;
  timestamp: number;
  userId: string;
}

const getCachedRole = (userId: string): AppRole | null => {
  try {
    const cached = localStorage.getItem(ROLE_CACHE_KEY);
    const timestamp = localStorage.getItem(ROLE_CACHE_TIMESTAMP_KEY);

    if (!cached || !timestamp) return null;

    const cacheData: CachedRole = JSON.parse(cached);
    const cacheTime = parseInt(timestamp);

    if (cacheData.userId !== userId) {
      clearRoleCache();
      return null;
    }

    const now = Date.now();
    if (now - cacheTime > CACHE_DURATION) {
      clearRoleCache();
      return null;
    }

    return cacheData.role;
  } catch (error) {
    clearRoleCache();
    return null;
  }
};

const setCachedRole = (role: AppRole | null, userId: string) => {
  try {
    if (role && userId) {
      const cacheData: CachedRole = {
        role,
        timestamp: Date.now(),
        userId,
      };
      localStorage.setItem(ROLE_CACHE_KEY, JSON.stringify(cacheData));
      localStorage.setItem(ROLE_CACHE_TIMESTAMP_KEY, Date.now().toString());
    } else {
      clearRoleCache();
    }
  } catch (error) {
    console.error("Error setting role cache:", error);
  }
};

const clearRoleCache = () => {
  localStorage.removeItem(ROLE_CACHE_KEY);
  localStorage.removeItem(ROLE_CACHE_TIMESTAMP_KEY);
};

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [role, setRole] = useState<AppRole | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const isFetchingRole = useRef(false);
  const lastFetchedUserId = useRef<string | null>(null);
  const mountedRef = useRef(true);

  const fetchUserRole = useCallback(
    async (userId: string, forceRefresh: boolean = false) => {
      if (
        !forceRefresh &&
        isFetchingRole.current &&
        lastFetchedUserId.current === userId
      ) {
        console.log("🚫 Skipping duplicate role fetch");
        return;
      }

      if (!forceRefresh) {
        const cached = getCachedRole(userId);
        if (cached) {
          setRole(cached);
          return;
        }
      }

      isFetchingRole.current = true;
      lastFetchedUserId.current = userId;

      try {
        const { data, error } = await supabase
          .from("user_roles")
          .select("role")
          .eq("user_id", userId)
          .single();

        if (!mountedRef.current) {
          return;
        }

        if (data && !error) {
          const userRole = data.role as AppRole;
          setRole(userRole);
          setCachedRole(userRole, userId);
        } else {
          setRole(null);
          clearRoleCache();
        }
      } catch (error) {
        if (mountedRef.current) {
          setRole(null);
        }
      } finally {
        isFetchingRole.current = false;
      }
    },
    [],
  );

  const refreshRole = useCallback(async () => {
    if (user?.id) {
      await fetchUserRole(user.id, true);
    }
  }, [user?.id, fetchUserRole]);

  useEffect(() => {
    mountedRef.current = true;

    const init = async () => {
      try {
        const {
          data: { session: currentSession },
        } = await supabase.auth.getSession();

        if (!mountedRef.current) return;

        setSession(currentSession);
        setUser(currentSession?.user ?? null);

        if (currentSession?.user) {
          await fetchUserRole(currentSession.user.id);
        }
      } catch (error) {
        console.error("Error initializing auth:", error);
      } finally {
        if (mountedRef.current) {
          setIsLoading(false);
        }
      }
    };

    init();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (_event, newSession) => {
      if (!mountedRef.current) return;

      const newUser = newSession?.user ?? null;
      const userChanged = newUser?.id !== user?.id;

      setSession(newSession);
      setUser(newUser);

      if (newUser && userChanged) {
        await fetchUserRole(newUser.id);
      } else if (!newUser) {
        setRole(null);
        clearRoleCache();
        lastFetchedUserId.current = null;
      }
    });

    return () => {
      mountedRef.current = false;
      subscription.unsubscribe();
    };
  }, []); // Empty deps - hanya run sekali

  const signIn = async (email: string, password: string) => {
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      return { error };
    } catch (error) {
      return { error: error as Error };
    }
  };

  const signUp = async (
    email: string,
    password: string,
    fullName: string,
    userRole: AppRole,
  ) => {
    try {
      const redirectUrl = `${window.location.origin}/`;

      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: redirectUrl,
          data: { full_name: fullName },
        },
      });

      if (error) {
        return { error };
      }

      if (data.user) {
        const { error: roleError } = await supabase
          .from("user_roles")
          .insert({ user_id: data.user.id, role: userRole });

        if (roleError) {
          console.error("Error inserting role:", roleError);
          return { error: roleError };
        }

        setRole(userRole);
        setCachedRole(userRole, data.user.id);
      }

      return { error: null };
    } catch (error) {
      return { error: error as Error };
    }
  };

  const signOut = async () => {
    try {
      await supabase.auth.signOut();
      setUser(null);
      setSession(null);
      setRole(null);
      clearRoleCache();
      lastFetchedUserId.current = null;
      isFetchingRole.current = false;
    } catch (error) {
      console.error("Error signing out:", error);
      throw error;
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        role,
        isLoading,
        signIn,
        signUp,
        signOut,
        refreshRole,
        isOwner: role === "owner",
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
