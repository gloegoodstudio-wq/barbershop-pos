import { BarberDetailReport } from "@/components/reports/BarberDetailReport";
import { BarberDetailTransaction } from "@/components/reports/BarberDetailTransaction";
import ReportExportButtons from "@/components/reports/ReportExportButtons";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { supabase } from "@/integrations/supabase/client";
import { getMonthName } from "@/lib/monthMapID";
import {
  endOfDay,
  endOfMonth,
  endOfYear,
  format,
  startOfDay,
  startOfMonth,
  startOfYear,
  subDays,
} from "date-fns";
import {
  Banknote,
  Building2,
  Calendar,
  CreditCard,
  DollarSign,
  Receipt,
  Smartphone,
  TrendingDown,
  TrendingUp,
  Users,
  Wallet,
} from "lucide-react";
import { Fragment, useEffect, useState } from "react";

interface BarberReport {
  id: string;
  barber_name: string;
  service_count: number;
  total_revenue: number;
  total_commission: number;
}

interface ExpenseReport {
  category: string;
  total: number;
  count: number;
}

interface PaymentMethodReport {
  payment_method: string;
  total_revenue: number;
  transaction_count: number;
}

interface CashReport {
  totalCash: number;
  totalBank: number;
  initialDeposits: number;
  cashRevenue: number;
  cashExpenses: number;
  cashWithdrawals: number;
  currentCashBalance: number;
}

type FilterType = "custom" | "today" | "week" | "month" | "year";
type ReportTab =
  | "overview"
  | "cash"
  | "payment-method"
  | "barber-detail"
  | "operational";

// Pure function — no hook, no stale closure issues
function computeDateRange(
  filterType: FilterType,
  selectedMonth: string,
  selectedYear: string,
  dateFrom: string,
  dateTo: string,
) {
  const now = new Date();
  switch (filterType) {
    case "today":
      return {
        start: startOfDay(now).toISOString(),
        end: endOfDay(now).toISOString(),
        label: "hari_ini",
      };
    case "week":
      return {
        start: startOfDay(subDays(now, 7)).toISOString(),
        end: endOfDay(now).toISOString(),
        label: "7_hari",
      };
    case "month": {
      const monthDate = new Date(`${selectedMonth}-01`);
      return {
        start: startOfMonth(monthDate).toISOString(),
        end: endOfMonth(monthDate).toISOString(),
        label: selectedMonth.replace("-", "_"),
      };
    }
    case "year": {
      const yearDate = new Date(Number(selectedYear), 0, 1);
      return {
        start: startOfYear(yearDate).toISOString(),
        end: endOfYear(yearDate).toISOString(),
        label: selectedYear,
      };
    }
    case "custom":
    default:
      return {
        start: new Date(`${dateFrom}T00:00:00`).toISOString(),
        end: new Date(`${dateTo}T23:59:59`).toISOString(),
        label: `${dateFrom}_${dateTo}`,
      };
  }
}

export default function Reports() {
  const [filterType, setFilterType] = useState<FilterType>("month");
  const [dateFrom, setDateFrom] = useState(
    format(subDays(new Date(), 7), "yyyy-MM-dd"),
  );
  const [dateTo, setDateTo] = useState(format(new Date(), "yyyy-MM-dd"));
  const [selectedMonth, setSelectedMonth] = useState(
    format(new Date(), "yyyy-MM"),
  );
  const [selectedYear, setSelectedYear] = useState(format(new Date(), "yyyy"));
  const [tabContent, setTabContent] = useState<ReportTab>("overview");

  // ── Per-tab loading flags ──
  const [loadingOverview, setLoadingOverview] = useState(false);
  const [loadingCash, setLoadingCash] = useState(false);
  const [loadingPayment, setLoadingPayment] = useState(false);
  const [loadingOperational, setLoadingOperational] = useState(false);

  // ── Overview ──
  const [totalRevenue, setTotalRevenue] = useState(0);
  const [serviceRevenue, setServiceRevenue] = useState(0);
  const [productRevenue, setProductRevenue] = useState(0);
  const [transactionCount, setTransactionCount] = useState(0);
  const [barberReports, setBarberReports] = useState<BarberReport[]>([]);
  const [openBarberId, setOpenBarberId] = useState<string | null>(null);
  const [totalDiscount, setTotalDiscount] = useState(0);

  // ── Cash ──
  const [cashReport, setCashReport] = useState<CashReport>({
    totalCash: 0,
    totalBank: 0,
    initialDeposits: 0,
    cashRevenue: 0,
    cashExpenses: 0,
    cashWithdrawals: 0,
    currentCashBalance: 0,
  });
  const [cumulativeCashBalance, setCumulativeCashBalance] = useState(0);

  // ── Payment method ──
  const [paymentMethodReports, setPaymentMethodReports] = useState<
    PaymentMethodReport[]
  >([]);

  // ── Operational ──
  const [totalExpenses, setTotalExpenses] = useState(0);
  const [totalWithdrawals, setTotalWithdrawals] = useState(0);
  const [expensesByCategory, setExpensesByCategory] = useState<ExpenseReport[]>(
    [],
  );
  const [cumulativeNetProfit, setCumulativeNetProfit] = useState(0);

  // Cheap derived value — recomputed on each render, no stale state
  const dateRange = computeDateRange(
    filterType,
    selectedMonth,
    selectedYear,
    dateFrom,
    dateTo,
  );

  // ─────────────────────────────────────────────
  // OVERVIEW — runs on mount AND whenever tab/filter changes
  // ─────────────────────────────────────────────
  useEffect(() => {
    if (tabContent !== "overview") return;

    const controller = new AbortController();

    (async () => {
      setLoadingOverview(true);
      const { start, end } = computeDateRange(
        filterType,
        selectedMonth,
        selectedYear,
        dateFrom,
        dateTo,
      );
      try {
        const [{ data: transactions }, { data: allItems }] = await Promise.all([
          supabase
            .from("transactions")
            .select(
              "id,discount_amount,payment_method,total_amount,payment_status,created_at",
            )
            .gte("created_at", start)
            .lte("created_at", end),
          supabase
            .from("transaction_items")
            .select(
              "id,transaction_id,item_id,item_name,item_type,quantity,unit_price,subtotal,commission_rate,commission_amount,discount_amount,discount_percent,barber_id,created_at,barbers (name)",
            )
            .gte("created_at", start)
            .lte("created_at", end),
        ]);

        if (controller.signal.aborted) return;
        const completed =
          transactions?.filter((t) => t.payment_status === "completed") ?? [];
        setTotalRevenue(
          completed.reduce((s, t) => s + Number(t.total_amount), 0),
        );
        setTotalDiscount(
          completed.reduce((s, t) => s + Number(t.discount_amount ?? 0), 0),
        );
        setTransactionCount(completed.length);

        setServiceRevenue(
          allItems
            ?.filter((i) => i.item_type === "service")
            .reduce((s, i) => s + Number(i.subtotal), 0) || 0,
        );
        setProductRevenue(
          allItems
            ?.filter((i) => i.item_type === "product")
            .reduce((s, i) => s + Number(i.subtotal), 0) || 0,
        );

        const barberData: Record<string, BarberReport> = {};
        allItems?.forEach((item) => {
          if (item.barbers && item.item_type === "service") {
            const name = item.barbers.name;
            if (!barberData[name]) {
              barberData[name] = {
                id: item.barber_id,
                barber_name: name,
                service_count: 0,
                total_revenue: 0,
                total_commission: 0,
              };
            }
            barberData[name].service_count += item.quantity;
            barberData[name].total_revenue += Number(item.subtotal);
            barberData[name].total_commission += Number(item.commission_amount);
          }
        });
        setBarberReports(
          Object.values(barberData).sort(
            (a, b) => b.total_revenue - a.total_revenue,
          ),
        );
      } finally {
        if (!controller.signal.aborted) setLoadingOverview(false);
      }
    })();

    return () => controller.abort();
  }, [tabContent, filterType, selectedMonth, selectedYear, dateFrom, dateTo]);

  // ─────────────────────────────────────────────
  // CASH
  // ─────────────────────────────────────────────
  useEffect(() => {
    if (tabContent !== "cash") return;

    const controller = new AbortController();

    (async () => {
      setLoadingCash(true);
      const { start, end } = computeDateRange(
        filterType,
        selectedMonth,
        selectedYear,
        dateFrom,
        dateTo,
      );
      try {
        const [
          { data: transactions },
          { data: expenses },
          { data: withdrawals },
          { data: initialDeposits },
          { data: cumTransactions },
          { data: cumExpenses },
          { data: cumWithdrawals },
          { data: cumDeposits },
        ] = await Promise.all([
          supabase
            .from("transactions")
            .select("payment_method,total_amount,payment_status")
            .gte("created_at", start)
            .lte("created_at", end),
          supabase
            .from("expenses")
            .select("payment_method,amount")
            .gte("created_at", start)
            .lte("created_at", end),
          supabase
            .from("barber_withdrawals")
            .select("payment_method,amount")
            .gte("created_at", start)
            .lte("created_at", end),
          supabase
            .from("initial_deposits")
            .select("deposit_type,amount,deposit_date")
            .gte("deposit_date", start)
            .lte("deposit_date", end),
          supabase
            .from("transactions")
            .select("payment_method,total_amount")
            .lte("created_at", end)
            .eq("payment_status", "completed"),
          supabase
            .from("expenses")
            .select("payment_method,amount")
            .lte("created_at", end),
          supabase
            .from("barber_withdrawals")
            .select("payment_method,amount")
            .lte("created_at", end),
          supabase
            .from("initial_deposits")
            .select("deposit_type,amount")
            .lte("deposit_date", end),
        ]);

        if (controller.signal.aborted) return;

        const depositsCash =
          initialDeposits
            ?.filter((d) => d.deposit_type === "cash")
            .reduce((s, d) => s + Number(d.amount), 0) || 0;
        const depositsBank =
          initialDeposits
            ?.filter((d) => d.deposit_type === "bank")
            .reduce((s, d) => s + Number(d.amount), 0) || 0;
        const cashRevenue =
          transactions
            ?.filter((t) => t.payment_method === "cash")
            .reduce((s, t) => s + Number(t.total_amount), 0) || 0;
        const cashExpenses =
          expenses
            ?.filter((e) => e.payment_method === "cash")
            .reduce((s, e) => s + Number(e.amount), 0) || 0;
        const cashWithdrawals =
          withdrawals
            ?.filter((w) => w.payment_method === "cash")
            .reduce((s, w) => s + Number(w.amount), 0) || 0;

        setCashReport({
          totalCash: depositsCash,
          totalBank: depositsBank,
          initialDeposits: depositsCash + depositsBank,
          cashRevenue,
          cashExpenses,
          cashWithdrawals,
          currentCashBalance:
            depositsCash + cashRevenue - cashExpenses - cashWithdrawals,
        });

        const cumDepCash =
          cumDeposits
            ?.filter((d) => d.deposit_type === "cash")
            .reduce((s, d) => s + Number(d.amount), 0) || 0;
        const cumCashRev =
          cumTransactions
            ?.filter((t) => t.payment_method === "cash")
            .reduce((s, t) => s + Number(t.total_amount), 0) || 0;
        const cumCashExp =
          cumExpenses
            ?.filter((e) => e.payment_method === "cash")
            .reduce((s, e) => s + Number(e.amount), 0) || 0;
        const cumCashWit =
          cumWithdrawals
            ?.filter((w) => w.payment_method === "cash")
            .reduce((s, w) => s + Number(w.amount), 0) || 0;
        setCumulativeCashBalance(
          cumDepCash + cumCashRev - cumCashExp - cumCashWit,
        );
      } finally {
        if (!controller.signal.aborted) setLoadingCash(false);
      }
    })();

    return () => controller.abort();
  }, [tabContent, filterType, selectedMonth, selectedYear, dateFrom, dateTo]);

  // ─────────────────────────────────────────────
  // PAYMENT METHOD
  // ─────────────────────────────────────────────
  useEffect(() => {
    if (tabContent !== "payment-method") return;

    const controller = new AbortController();

    (async () => {
      setLoadingPayment(true);
      const { start, end } = computeDateRange(
        filterType,
        selectedMonth,
        selectedYear,
        dateFrom,
        dateTo,
      );
      try {
        const [{ data }, { data: txns }] = await Promise.all([
          supabase.rpc("transaction_summary" as any, {
            start_time: start,
            end_time: end,
          }),
          supabase
            .from("transactions")
            .select("total_amount,payment_status")
            .gte("created_at", start)
            .lte("created_at", end),
        ]);

        if (controller.signal.aborted) return;

        setPaymentMethodReports(data ?? []);
        const completed =
          txns?.filter((t) => t.payment_status === "completed") ?? [];
        setTotalRevenue(
          completed.reduce((s, t) => s + Number(t.total_amount), 0),
        );
        setTransactionCount(completed.length);
      } finally {
        if (!controller.signal.aborted) setLoadingPayment(false);
      }
    })();

    return () => controller.abort();
  }, [tabContent, filterType, selectedMonth, selectedYear, dateFrom, dateTo]);

  // ─────────────────────────────────────────────
  // OPERATIONAL
  // ─────────────────────────────────────────────
  useEffect(() => {
    if (tabContent !== "operational") return;

    const controller = new AbortController();

    (async () => {
      setLoadingOperational(true);
      const { start, end } = computeDateRange(
        filterType,
        selectedMonth,
        selectedYear,
        dateFrom,
        dateTo,
      );
      try {
        const [
          { data: transactions },
          { data: expenses },
          { data: withdrawals },
          { data: cumTransactions },
          { data: cumExpenses },
          { data: cumWithdrawals },
        ] = await Promise.all([
          supabase
            .from("transactions")
            .select("total_amount,payment_status")
            .gte("created_at", start)
            .lte("created_at", end),
          supabase
            .from("expenses")
            .select(
              "id,description,amount,category,notes,payment_method,user_id,created_at",
            )
            .gte("created_at", start)
            .lte("created_at", end),
          supabase
            .from("barber_withdrawals")
            .select("amount")
            .gte("created_at", start)
            .lte("created_at", end),
          supabase
            .from("transactions")
            .select("total_amount")
            .lte("created_at", end)
            .eq("payment_status", "completed"),
          supabase.from("expenses").select("amount").lte("created_at", end),
          supabase
            .from("barber_withdrawals")
            .select("amount")
            .lte("created_at", end),
        ]);

        if (controller.signal.aborted) return;

        const completed =
          transactions?.filter((t) => t.payment_status === "completed") ?? [];
        setTotalRevenue(
          completed.reduce((s, t) => s + Number(t.total_amount), 0),
        );

        const expTotal =
          expenses?.reduce((s, e) => s + Number(e.amount), 0) || 0;
        setTotalExpenses(expTotal);
        setTotalWithdrawals(
          withdrawals?.reduce((s, w) => s + Number(w.amount), 0) || 0,
        );

        const expenseData: Record<string, ExpenseReport> = {};
        expenses?.forEach((expense) => {
          if (!expenseData[expense.category])
            expenseData[expense.category] = {
              category: expense.category,
              total: 0,
              count: 0,
            };
          expenseData[expense.category].total += Number(expense.amount);
          expenseData[expense.category].count += 1;
        });
        setExpensesByCategory(
          Object.values(expenseData).sort((a, b) => b.total - a.total),
        );

        const cumRev =
          cumTransactions?.reduce((s, t) => s + Number(t.total_amount), 0) || 0;
        const cumExp =
          cumExpenses?.reduce((s, e) => s + Number(e.amount), 0) || 0;
        const cumWit =
          cumWithdrawals?.reduce((s, w) => s + Number(w.amount), 0) || 0;
        setCumulativeNetProfit(cumRev - cumExp - cumWit);
      } finally {
        if (!controller.signal.aborted) setLoadingOperational(false);
      }
    })();

    return () => controller.abort();
  }, [tabContent, filterType, selectedMonth, selectedYear, dateFrom, dateTo]);

  const formatCurrency = (amount: number) =>
    new Intl.NumberFormat("id-ID", {
      style: "currency",
      currency: "IDR",
      minimumFractionDigits: 0,
    }).format(amount);

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">
            Laporan Bulan {getMonthName(selectedMonth)}
          </h1>
          <p className="text-muted-foreground">Analisis performa bisnis</p>
        </div>
        <div>
          <p className="text-sm text-muted-foreground mb-2">Export Excel</p>
          <ReportExportButtons
            dateRange={dateRange}
            filterLabel={dateRange.label}
          />
        </div>
      </div>

      {/* ── Date Filter ── */}
      <Card>
        <CardContent className="pt-6">
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-muted-foreground" />
              <span className="text-sm font-medium">Periode:</span>
            </div>
            <div className="flex flex-wrap gap-2">
              {(
                ["today", "week", "month", "year", "custom"] as FilterType[]
              ).map((type) => (
                <Button
                  key={type}
                  variant={filterType === type ? "default" : "outline"}
                  size="sm"
                  onClick={() => setFilterType(type)}
                >
                  {
                    {
                      today: "Hari Ini",
                      week: "7 Hari",
                      month: "Bulanan",
                      year: "Tahunan",
                      custom: "Custom",
                    }[type]
                  }
                </Button>
              ))}
            </div>
          </div>

          <div className="mt-4">
            {filterType === "month" && (
              <div className="flex items-center gap-2">
                <span className="text-sm text-muted-foreground">
                  Pilih Bulan:
                </span>
                <Input
                  type="month"
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  className="w-auto"
                />
              </div>
            )}
            {filterType === "year" && (
              <div className="flex items-center gap-2">
                <span className="text-sm text-muted-foreground">
                  Pilih Tahun:
                </span>
                <Select value={selectedYear} onValueChange={setSelectedYear}>
                  <SelectTrigger className="w-[120px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Array.from(
                      { length: 5 },
                      (_, i) => new Date().getFullYear() - i,
                    ).map((y) => (
                      <SelectItem key={y} value={y.toString()}>
                        {y}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            {filterType === "custom" && (
              <div className="flex items-center gap-2">
                <span className="text-sm text-muted-foreground">Rentang:</span>
                <Input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  className="w-auto"
                />
                <span className="text-muted-foreground">-</span>
                <Input
                  type="date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  className="w-auto"
                />
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* ── Tabs ── */}
      <Tabs
        value={tabContent}
        onValueChange={(v) => setTabContent(v as ReportTab)}
        className="space-y-6"
      >
        <TabsList className="flex-wrap h-auto">
          <TabsTrigger value="overview">Ringkasan</TabsTrigger>
          <TabsTrigger value="cash">Laporan Kas</TabsTrigger>
          <TabsTrigger value="payment-method">Metode Pembayaran</TabsTrigger>
          <TabsTrigger value="barber-detail">Detail per Barber</TabsTrigger>
          <TabsTrigger value="operational">Laporan Operasional</TabsTrigger>
        </TabsList>

        {/* ── Overview ── */}
        <TabsContent value="overview" className="space-y-6">
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-5">
            {[
              {
                label: "Total Pendapatan",
                value: formatCurrency(totalRevenue),
                icon: <DollarSign className="h-4 w-4 text-primary" />,
              },
              {
                label: "Pendapatan Layanan",
                value: formatCurrency(serviceRevenue),
                icon: <Users className="h-4 w-4 text-blue-500" />,
                valueClass: "text-blue-600",
              },
              {
                label: "Pendapatan Produk",
                value: formatCurrency(productRevenue),
                icon: <Receipt className="h-4 w-4 text-green-500" />,
                valueClass: "text-green-600",
              },
              {
                label: "Jumlah Transaksi",
                value: transactionCount,
                icon: <TrendingUp className="h-4 w-4 text-primary" />,
              },
              {
                label: "Rata-rata Transaksi",
                value: formatCurrency(
                  transactionCount > 0 ? totalRevenue / transactionCount : 0,
                ),
                icon: <DollarSign className="h-4 w-4 text-primary" />,
              },
            ].map(({ label, value, icon, valueClass }) => (
              <Card key={label}>
                <CardHeader className="flex flex-row items-center justify-between pb-2">
                  <CardTitle className="text-sm font-medium text-muted-foreground">
                    {label}
                  </CardTitle>
                  {icon}
                </CardHeader>
                <CardContent>
                  <div className={`text-2xl font-bold ${valueClass ?? ""}`}>
                    {loadingOverview ? (
                      <span className="text-muted-foreground text-base">
                        Memuat...
                      </span>
                    ) : (
                      value
                    )}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Users className="h-5 w-5" />
                Performa Barber
              </CardTitle>
            </CardHeader>
            <CardContent>
              {loadingOverview ? (
                <div className="text-center py-8 text-muted-foreground">
                  Memuat data...
                </div>
              ) : barberReports.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  Tidak ada data untuk periode ini
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Nama Barber</TableHead>
                      <TableHead className="text-right">
                        Jumlah Layanan
                      </TableHead>
                      <TableHead className="text-right">
                        Total Pendapatan
                      </TableHead>
                      <TableHead className="text-right">Total Komisi</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {barberReports.map((report, index) => {
                      const isOpen = openBarberId === report.id;
                      return (
                        <Fragment key={report.id}>
                          <TableRow
                            onClick={() =>
                              setOpenBarberId(isOpen ? null : report.id)
                            }
                            className="cursor-pointer hover:bg-muted"
                          >
                            <TableCell>
                              <div className="flex items-center gap-3">
                                <div
                                  className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold ${index === 0 ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}
                                >
                                  {index + 1}
                                </div>
                                <span className="font-medium">
                                  {report.barber_name ?? "-"}
                                </span>
                              </div>
                            </TableCell>
                            <TableCell className="text-right">
                              {report.service_count ?? 0}
                            </TableCell>
                            <TableCell className="text-right font-medium text-primary">
                              {formatCurrency(report.total_revenue ?? 0)}
                            </TableCell>
                            <TableCell className="text-right text-muted-foreground">
                              {formatCurrency(report.total_commission ?? 0)}
                            </TableCell>
                          </TableRow>
                          {isOpen && (
                            <TableRow>
                              <TableCell
                                colSpan={4}
                                className="bg-muted/40 p-4"
                              >
                                <BarberDetailTransaction
                                  dateFrom={dateRange.start}
                                  dateTo={dateRange.end}
                                  barberId={report.id}
                                />
                              </TableCell>
                            </TableRow>
                          )}
                        </Fragment>
                      );
                    })}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ── Cash ── */}
        <TabsContent value="cash" className="space-y-6">
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">
                  Setoran Kas
                </CardTitle>
                <Wallet className="h-4 w-4 text-green-500" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold text-green-600">
                  {formatCurrency(cashReport.totalCash)}
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  Setoran tunai
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">
                  Setoran Bank
                </CardTitle>
                <Building2 className="h-4 w-4 text-blue-500" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold text-blue-600">
                  {formatCurrency(cashReport.totalBank)}
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  Transfer bank
                </p>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">
                  Pendapatan Tunai
                </CardTitle>
                <Banknote className="h-4 w-4 text-green-500" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold text-green-600">
                  {formatCurrency(cashReport.cashRevenue)}
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  Dari transaksi cash
                </p>
              </CardContent>
            </Card>
            <Card className="border-2 border-primary">
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-medium text-primary">
                  Cash Saat Ini
                </CardTitle>
                <Wallet className="h-4 w-4 text-primary" />
              </CardHeader>
              <CardContent>
                <div
                  className={`text-2xl font-bold ${cumulativeCashBalance >= 0 ? "text-primary" : "text-destructive"}`}
                >
                  {formatCurrency(cumulativeCashBalance)}
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  Total kumulatif hingga saat ini
                </p>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Wallet className="h-5 w-5" />
                Detail Arus Kas
              </CardTitle>
            </CardHeader>
            <CardContent>
              {loadingCash ? (
                <div className="text-center py-8 text-muted-foreground">
                  Memuat data...
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Keterangan</TableHead>
                      <TableHead className="text-right">Jumlah</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    <TableRow>
                      <TableCell className="font-medium">
                        <a
                          href="/cash-register"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center gap-2"
                        >
                          <Wallet className="h-4 w-4 text-green-500" />
                          Setoran Kas (Cash)
                        </a>
                      </TableCell>
                      <TableCell className="text-right text-green-600 font-medium">
                        +{formatCurrency(cashReport.totalCash)}
                      </TableCell>
                    </TableRow>
                    <TableRow>
                      <TableCell className="font-medium">
                        <a
                          href="/cash-register"
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <div className="flex items-center gap-2">
                            <Banknote className="h-4 w-4 text-green-500" />
                            Pendapatan Tunai
                          </div>
                        </a>
                      </TableCell>
                      <TableCell className="text-right text-green-600 font-medium">
                        +{formatCurrency(cashReport.cashRevenue)}
                      </TableCell>
                    </TableRow>
                    <TableRow>
                      <TableCell className="font-medium">
                        <a
                          href="/expenses"
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <div className="flex items-center gap-2">
                            <Receipt className="h-4 w-4 text-destructive" />
                            Pengeluaran Tunai
                          </div>
                        </a>
                      </TableCell>
                      <TableCell className="text-right text-destructive font-medium">
                        -{formatCurrency(cashReport.cashExpenses)}
                      </TableCell>
                    </TableRow>
                    <TableRow>
                      <TableCell className="font-medium">
                        <a
                          href="/withdrawals"
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <div className="flex items-center gap-2">
                            <TrendingDown className="h-4 w-4 text-orange-500" />
                            Penarikan Barber (Cash)
                          </div>
                        </a>
                      </TableCell>
                      <TableCell className="text-right text-orange-500 font-medium">
                        -{formatCurrency(cashReport.cashWithdrawals)}
                      </TableCell>
                    </TableRow>
                    <TableRow className="border-t-2 font-bold">
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <Wallet className="h-4 w-4 text-primary" />
                          Cash Saat Ini (Kumulatif)
                        </div>
                      </TableCell>
                      <TableCell
                        className={`text-right ${cumulativeCashBalance >= 0 ? "text-primary" : "text-destructive"}`}
                      >
                        {formatCurrency(cumulativeCashBalance)}
                      </TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ── Payment Method ── */}
        <TabsContent value="payment-method" className="space-y-6">
          <div className="grid gap-4 md:grid-cols-3">
            {loadingPayment ? (
              <div className="col-span-full text-center py-8 text-muted-foreground">
                Memuat data...
              </div>
            ) : paymentMethodReports.length === 0 ? (
              <div className="col-span-full text-center py-8 text-muted-foreground">
                Tidak ada data transaksi untuk periode ini
              </div>
            ) : (
              paymentMethodReports.map((pm) => {
                const iconMap: Record<string, JSX.Element> = {
                  qris: <Smartphone className="h-4 w-4 text-purple-500" />,
                  transfer: <CreditCard className="h-4 w-4 text-blue-500" />,
                };
                const colorMap: Record<string, string> = {
                  qris: "text-purple-500",
                  transfer: "text-blue-500",
                };
                return (
                  <Card key={pm.payment_method}>
                    <CardHeader className="flex flex-row items-center justify-between pb-2">
                      <CardTitle className="text-sm font-medium text-muted-foreground uppercase">
                        {pm.payment_method}
                      </CardTitle>
                      {iconMap[pm.payment_method] ?? (
                        <Banknote className="h-4 w-4 text-green-500" />
                      )}
                    </CardHeader>
                    <CardContent>
                      <div
                        className={`text-2xl font-bold ${colorMap[pm.payment_method] ?? "text-green-500"}`}
                      >
                        {formatCurrency(pm.total_revenue)}
                      </div>
                      <p className="text-xs text-muted-foreground mt-1">
                        {pm.transaction_count} transaksi
                      </p>
                    </CardContent>
                  </Card>
                );
              })
            )}
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <CreditCard className="h-5 w-5" />
                Detail Metode Pembayaran
              </CardTitle>
            </CardHeader>
            <CardContent>
              {loadingPayment ? (
                <div className="text-center py-8 text-muted-foreground">
                  Memuat data...
                </div>
              ) : paymentMethodReports.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  Tidak ada data untuk periode ini
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Metode</TableHead>
                      <TableHead className="text-right">
                        Jumlah Transaksi
                      </TableHead>
                      <TableHead className="text-right">
                        Total Pendapatan
                      </TableHead>
                      <TableHead className="text-right">Persentase</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {paymentMethodReports.map((pm) => (
                      <TableRow key={pm.payment_method}>
                        <TableCell className="font-medium uppercase">
                          {pm.payment_method}
                        </TableCell>
                        <TableCell className="text-right">
                          {pm.transaction_count}
                        </TableCell>
                        <TableCell className="text-right font-medium text-primary">
                          {formatCurrency(pm.total_revenue)}
                        </TableCell>
                        <TableCell className="text-right text-muted-foreground">
                          {totalRevenue > 0
                            ? ((pm.total_revenue / totalRevenue) * 100).toFixed(
                                1,
                              )
                            : 0}
                          %
                        </TableCell>
                      </TableRow>
                    ))}
                    <TableRow className="font-bold">
                      <TableCell>Total</TableCell>
                      <TableCell className="text-right">
                        {transactionCount}
                      </TableCell>
                      <TableCell className="text-right text-primary">
                        {formatCurrency(totalRevenue)}
                      </TableCell>
                      <TableCell className="text-right">100%</TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* ── Barber Detail ── */}
        <TabsContent value="barber-detail">
          <BarberDetailReport
            dateFrom={dateRange.start}
            dateTo={dateRange.end}
          />
        </TabsContent>

        {/* ── Operational ── */}
        <TabsContent value="operational" className="space-y-6">
          <div className="grid gap-4 md:grid-cols-4">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">
                  Pendapatan
                </CardTitle>
                <DollarSign className="h-4 w-4 text-green-600" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold text-green-600">
                  {formatCurrency(totalRevenue)}
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">
                  Pengeluaran
                </CardTitle>
                <Receipt className="h-4 w-4 text-destructive" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold text-destructive">
                  {formatCurrency(totalExpenses)}
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-medium text-muted-foreground">
                  Penarikan Barber
                </CardTitle>
                <Wallet className="h-4 w-4 text-orange-500" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold text-orange-500">
                  {formatCurrency(totalWithdrawals)}
                </div>
              </CardContent>
            </Card>
            <Card className="border-2 border-primary">
              <CardHeader className="flex flex-row items-center justify-between pb-2">
                <CardTitle className="text-sm font-medium text-primary">
                  Laba Bersih
                </CardTitle>
                <TrendingDown className="h-4 w-4 text-primary" />
              </CardHeader>
              <CardContent>
                <div
                  className={`text-2xl font-bold ${cumulativeNetProfit >= 0 ? "text-green-600" : "text-destructive"}`}
                >
                  {formatCurrency(cumulativeNetProfit)}
                </div>
                <p className="text-xs text-muted-foreground mt-1">
                  Total kumulatif hingga saat ini
                </p>
              </CardContent>
            </Card>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Receipt className="h-5 w-5" />
                Pengeluaran per Kategori
              </CardTitle>
            </CardHeader>
            <CardContent>
              {loadingOperational ? (
                <div className="text-center py-8 text-muted-foreground">
                  Memuat data...
                </div>
              ) : expensesByCategory.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  Tidak ada data pengeluaran untuk periode ini
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Kategori</TableHead>
                      <TableHead className="text-right">
                        Jumlah Transaksi
                      </TableHead>
                      <TableHead className="text-right">Total</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {expensesByCategory.map((expense) => (
                      <TableRow key={expense.category}>
                        <TableCell className="font-medium capitalize">
                          {expense.category}
                        </TableCell>
                        <TableCell className="text-right">
                          {expense.count}
                        </TableCell>
                        <TableCell className="text-right text-destructive">
                          {formatCurrency(expense.total)}
                        </TableCell>
                      </TableRow>
                    ))}
                    <TableRow className="font-bold">
                      <TableCell>Total</TableCell>
                      <TableCell className="text-right">
                        {expensesByCategory.reduce((s, e) => s + e.count, 0)}
                      </TableCell>
                      <TableCell className="text-right text-destructive">
                        {formatCurrency(totalExpenses)}
                      </TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
