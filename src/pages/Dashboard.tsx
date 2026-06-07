import DailyTrendChart from "@/components/dashboard/DailyTrendChart";
import ExportButtons from "@/components/dashboard/ExportButtons";
import MonthlyRevenueChart from "@/components/dashboard/MonthlyRevenueChart";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { supabase } from "@/integrations/supabase/client";
import { endOfDay, format, startOfDay } from "date-fns";
import { id as localeId } from "date-fns/locale";
import { DollarSign, ShoppingCart, TrendingUp, Users } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

interface DailyStats {
  totalRevenue: number;
  transactionCount: number;
  topBarber: { name: string; count: number } | null;
  topService: { name: string; count: number } | null;
}

interface Transaction {
  id: string;
  created_at: string;
  total_amount: number;
  payment_method: string;
  payment_status: string;
  transactionType: string;
}

const CACHE_KEY = "dashboard_data_cache";
const CACHE_DURATION = 2 * 60 * 1000; // 2 menit

interface CachedDashboard {
  stats: DailyStats;
  recentTransactions: Transaction[];
  timestamp: number;
  date: string;
}

const getCachedData = (): CachedDashboard | null => {
  try {
    const cached = localStorage.getItem(CACHE_KEY);
    if (!cached) return null;

    const data: CachedDashboard = JSON.parse(cached);
    const now = Date.now();
    const today = format(new Date(), "yyyy-MM-dd");

    if (data.date !== today || now - data.timestamp > CACHE_DURATION) {
      localStorage.removeItem(CACHE_KEY);
      return null;
    }

    return data;
  } catch (error) {
    console.error("Error reading dashboard cache:", error);
    return null;
  }
};

const setCachedData = (stats: DailyStats, transactions: Transaction[]) => {
  try {
    const data: CachedDashboard = {
      stats,
      recentTransactions: transactions,
      timestamp: Date.now(),
      date: format(new Date(), "yyyy-MM-dd"),
    };
    localStorage.setItem(CACHE_KEY, JSON.stringify(data));
  } catch (error) {
    console.error("Error setting dashboard cache:", error);
  }
};

export default function Dashboard() {
  const [stats, setStats] = useState<DailyStats>({
    totalRevenue: 0,
    transactionCount: 0,
    topBarber: null,
    topService: null,
  });
  const [recentTransactions, setRecentTransactions] = useState<Transaction[]>(
    [],
  );
  const [isLoading, setIsLoading] = useState(true);

  const isFetching = useRef(false);
  const subscriptionRef = useRef<ReturnType<typeof supabase.channel> | null>(
    null,
  );
  const mountedRef = useRef(true);

  const formatCurrency = useMemo(
    () =>
      new Intl.NumberFormat("id-ID", {
        style: "currency",
        currency: "IDR",
        minimumFractionDigits: 0,
      }),
    [],
  );

  const fetchDashboardData = useCallback(
    async (forceRefresh: boolean = false) => {
      if (isFetching.current) return;

      if (!forceRefresh) {
        const cached = getCachedData();
        if (cached) {
          setStats(cached.stats);
          setRecentTransactions(cached.recentTransactions);
          setIsLoading(false);
          return;
        }
      }

      isFetching.current = true;
      setIsLoading(true);

      try {
        const now = new Date();
        const todayStart = startOfDay(now).toISOString();
        const todayEnd = endOfDay(now).toISOString();

        // 🔥 Query super ringan
        const { data: txData } = await supabase
          .from("transactions")
          .select("id,created_at,total_amount,payment_method,payment_status")
          .gte("created_at", todayStart)
          .lte("created_at", todayEnd)
          .order("created_at", { ascending: false });

        if (!mountedRef.current) return;

        const completed =
          txData?.filter((t) => t.payment_status === "completed") || [];

        const totalRevenue = completed.reduce(
          (sum, t) => sum + Number(t.total_amount),
          0,
        );

        const transactionCount = completed.length;

        // 🔥 Ambil item HANYA dari transaksi hari ini
        const txIds = completed.map((t) => t.id);

        let topBarber = null;
        let topService = null;

        if (txIds.length) {
          const { data: items } = await supabase
            .from("transaction_items")
            .select("item_name,quantity,barbers(name)")
            .in("transaction_id", txIds);

          const barberCount: Record<string, number> = {};
          const serviceCount: Record<string, number> = {};

          items?.forEach((item: any) => {
            const barber = item.barbers?.name;
            if (barber) {
              barberCount[barber] = (barberCount[barber] || 0) + 1;
            }
            serviceCount[item.item_name] =
              (serviceCount[item.item_name] || 0) + item.quantity;
          });

          topBarber =
            Object.entries(barberCount)
              .map(([name, count]) => ({ name, count }))
              .sort((a, b) => b.count - a.count)[0] || null;

          topService =
            Object.entries(serviceCount)
              .map(([name, count]) => ({ name, count }))
              .sort((a, b) => b.count - a.count)[0] || null;
        }

        const processedTransactions: Transaction[] =
          txData?.slice(0, 5).map((tx) => ({
            id: tx.id,
            created_at: tx.created_at,
            total_amount: tx.total_amount,
            payment_method: tx.payment_method,
            payment_status: tx.payment_status,
            transactionType: "-", // tidak perlu hitung lagi
          })) || [];

        const newStats = {
          totalRevenue,
          transactionCount,
          topBarber,
          topService,
        };

        setStats(newStats);
        setRecentTransactions(processedTransactions);
        setCachedData(newStats, processedTransactions);
      } catch (err) {
        console.error(err);
      } finally {
        if (mountedRef.current) {
          setIsLoading(false);
          isFetching.current = false;
        }
      }
    },
    [],
  );

  useEffect(() => {
    fetchDashboardData();
  }, [fetchDashboardData]);

  const lastRealtimeRef = useRef(0);

  useEffect(() => {
    if (subscriptionRef.current) {
      supabase.removeChannel(subscriptionRef.current);
    }

    const channel = supabase
      .channel("dashboard-updates")
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "transactions",
        },
        () => {
          const now = Date.now();
          if (now - lastRealtimeRef.current < 3000) return;

          lastRealtimeRef.current = now;
          fetchDashboardData(true);
        },
      )

      .subscribe();

    subscriptionRef.current = channel;

    return () => {
      if (subscriptionRef.current) {
        supabase.removeChannel(subscriptionRef.current);
      }
    };
  }, [fetchDashboardData]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  if (isLoading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {[...Array(4)].map((_, i) => (
            <Card key={i} className="h-32 bg-muted/50" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Dashboard</h1>
          <p className="text-muted-foreground">
            {format(new Date(), "EEEE, dd MMMM yyyy", { locale: localeId })}
          </p>
        </div>
        <div>
          <p className="text-sm text-muted-foreground mb-2">Export Excel</p>
          <ExportButtons />
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Pendapatan Hari Ini
            </CardTitle>
            <DollarSign className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {formatCurrency.format(stats.totalRevenue)}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Jumlah Transaksi
            </CardTitle>
            <ShoppingCart className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats.transactionCount}</div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Barber Teraktif
            </CardTitle>
            <Users className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {stats.topBarber?.name || "-"}
            </div>
            {stats.topBarber && (
              <p className="text-xs text-muted-foreground">
                {stats.topBarber.count} layanan
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Layanan Terlaris
            </CardTitle>
            <TrendingUp className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold truncate">
              {stats.topService?.name || "-"}
            </div>
            {stats.topService && (
              <p className="text-xs text-muted-foreground">
                {stats.topService.count} kali
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      <DailyTrendChart />

      <MonthlyRevenueChart />

      <Card>
        <CardHeader>
          <CardTitle>Transaksi Terbaru</CardTitle>
        </CardHeader>
        <CardContent>
          {recentTransactions.length === 0 ? (
            <p className="text-muted-foreground text-center py-8">
              Belum ada transaksi hari ini
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-border">
                    <th className="text-left py-3 px-2 text-sm font-medium text-muted-foreground">
                      Waktu
                    </th>
                    <th className="text-left py-3 px-2 text-sm font-medium text-muted-foreground">
                      Jenis
                    </th>
                    <th className="text-left py-3 px-2 text-sm font-medium text-muted-foreground">
                      Pembayaran
                    </th>
                    <th className="text-right py-3 px-2 text-sm font-medium text-muted-foreground">
                      Total
                    </th>
                    <th className="text-center py-3 px-2 text-sm font-medium text-muted-foreground">
                      Status
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {recentTransactions.map((tx) => (
                    <tr
                      key={tx.id}
                      className="border-b border-border/50 hover:bg-muted/30 transition-colors"
                    >
                      <td className="py-3 px-2 text-sm">
                        {format(new Date(tx.created_at), "HH:mm")}
                      </td>
                      <td className="py-3 px-2">
                        <span
                          className={`px-2 py-1 rounded text-xs font-medium ${
                            tx.transactionType === "Mix"
                              ? "bg-purple-500/10 text-purple-600 dark:text-purple-400"
                              : tx.transactionType === "Layanan"
                                ? "bg-primary/10 text-primary"
                                : tx.transactionType === "Produk"
                                  ? "bg-accent/50 text-accent-foreground"
                                  : "bg-muted text-muted-foreground"
                          }`}
                        >
                          {tx.transactionType}
                        </span>
                      </td>
                      <td className="py-3 px-2">
                        <span
                          className={`px-2 py-1 rounded text-xs font-medium ${
                            tx.payment_method === "cash"
                              ? "bg-green-500/10 text-green-600 dark:text-green-400"
                              : tx.payment_method === "transfer"
                                ? "bg-blue-500/10 text-blue-600 dark:text-blue-400"
                                : tx.payment_method === "qris"
                                  ? "bg-orange-500/10 text-orange-600 dark:text-orange-400"
                                  : "bg-muted text-muted-foreground"
                          }`}
                        >
                          {tx.payment_method === "cash"
                            ? "Tunai"
                            : tx.payment_method === "transfer"
                              ? "Transfer"
                              : tx.payment_method === "qris"
                                ? "QRIS"
                                : tx.payment_method}
                        </span>
                      </td>
                      <td className="py-3 px-2 text-right font-medium">
                        {formatCurrency.format(Number(tx.total_amount))}
                      </td>
                      <td className="py-3 px-2 text-center">
                        <span
                          className={`px-2 py-1 rounded-full text-xs font-medium ${
                            tx.payment_status === "completed"
                              ? "bg-success/10 text-success"
                              : "bg-warning/10 text-warning"
                          }`}
                        >
                          {tx.payment_status === "completed"
                            ? "Selesai"
                            : "Pending"}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
