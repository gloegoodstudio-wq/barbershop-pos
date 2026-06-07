import ShopStatusButton from "@/components/shop/ShopStatusButton";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/useAuth";
import { useShopStatus } from "@/hooks/useShopStatus";
import { cn } from "@/lib/utils";
import {
  Banknote,
  BarChart3,
  ChevronRight,
  Download,
  History,
  LayoutDashboard,
  Loader2,
  LogOut,
  Mail,
  Menu,
  Package,
  Receipt,
  ShoppingCart,
  User,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { ReactNode, useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";

interface AppLayoutProps {
  children: ReactNode;
}

const navSections = [
  {
    title: "Main Menu",
    items: [
      { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
      { href: "/transaction", label: "Transaksi", icon: ShoppingCart },
      { href: "/barbers", label: "Barber", icon: Users, ownerOnly: true },
      {
        href: "/items",
        label: "Layanan & Produk",
        icon: Package,
        ownerOnly: true,
      },
      { href: "/expenses", label: "Pengeluaran", icon: Receipt },
      { href: "/withdrawals", label: "Withdraw", icon: Wallet },
      { href: "/cash-register", label: "Deposit", icon: Banknote },
      { href: "/reports", label: "Laporan", icon: BarChart3 },
    ],
  },
  {
    title: "Pengaturan",
    items: [
      { href: "/profile", label: "Profile", icon: User },
      { href: "/email-settings", label: "Email", icon: Mail, ownerOnly: true },
      { href: "/transaction-history", label: "History", icon: History },
      { href: "/install", label: "Install App", icon: Download },
    ],
  },
];

export default function AppLayout({ children }: AppLayoutProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const { user, role, signOut, isOwner } = useAuth();
  const { isOpen: isShopOpen, isLoading: isShopLoading } = useShopStatus();
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    const media = window.matchMedia("(min-width: 1024px)");

    const handleChange = (e: MediaQueryListEvent | MediaQueryList) => {
      setSidebarOpen(e.matches);
    };

    handleChange(media); // initial
    media.addEventListener("change", handleChange);

    return () => media.removeEventListener("change", handleChange);
  }, []);

  const handleSignOut = async () => {
    await signOut();
    navigate("/auth");
  };

  if (isShopLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }
  if (!isShopOpen) return null;

  return (
    <div className="min-h-screen bg-background">
      <header className="lg:hidden fixed top-0 left-0 right-0 h-16 bg-card border-b z-50 flex items-center justify-between px-4">
        <div className="flex items-center gap-3">
          <img
            src={"public/logo.jpeg"}
            alt="Space Style Logo"
            className="w-12 h-12 object-cover"
          />
          <span className="font-semibold">Space Style</span>
        </div>

        <Button
          variant="ghost"
          size="icon"
          onClick={() => setSidebarOpen(!sidebarOpen)}
        >
          {sidebarOpen ? <X /> : <Menu />}
        </Button>
      </header>

      <aside
        className={cn(
          "fixed top-0 left-0 h-full bg-card border-r z-40 transition-all duration-300",
          // mobile slide
          sidebarOpen ? "translate-x-0" : "-translate-x-full",
          "lg:translate-x-0",
          // desktop collapse
          sidebarOpen ? "lg:w-64" : "lg:w-20",
          "w-64",
        )}
      >
        <div className="flex flex-col h-full">
          {/* LOGO */}
          <div className="h-16 flex items-center gap-3 px-4 border-b">
            <div className="">
              <img
                src={"public/logo.jpeg"}
                alt="Space Style Logo"
                className="w-8 h-8 object-cover rounded-full"
              />
            </div>

            {sidebarOpen && (
              <div>
                <h1 className="font-semibold">Space Style</h1>
                <p className="text-xs text-muted-foreground capitalize">
                  {role}
                </p>
              </div>
            )}

            <Button
              variant="ghost"
              size="icon"
              className="ml-auto hidden lg:flex"
              onClick={() => setSidebarOpen(!sidebarOpen)}
            >
              {sidebarOpen ? <X /> : <Menu />}
            </Button>
          </div>

          {/* NAVIGATION */}
          <nav className="flex-1 p-4 space-y-6 overflow-y-auto">
            {navSections.map((section) => (
              <div key={section.title}>
                {sidebarOpen && (
                  <p className="px-4 mb-2 text-xs font-semibold text-muted-foreground uppercase">
                    {section.title}
                  </p>
                )}

                <div className="space-y-1">
                  {section.items
                    .filter((item) => !item.ownerOnly || isOwner)
                    .map((item) => {
                      const isActive = location.pathname === item.href;

                      return (
                        <Link
                          key={item.href}
                          to={item.href}
                          // onClick={() => setSidebarOpen(false)}
                          className={cn(
                            "flex items-center gap-3 border px-3 py-3 rounded-lg text-sm font-medium transition-all",
                            isActive
                              ? "bg-primary text-primary-foreground"
                              : "text-muted-foreground hover:bg-accent hover:text-accent-foreground",
                            !sidebarOpen && "justify-center px-2",
                          )}
                        >
                          <item.icon className="h-5 w-5 shrink-0" />
                          {sidebarOpen && item.label}
                          {isActive && sidebarOpen && (
                            <ChevronRight className="h-4 w-4 ml-auto" />
                          )}
                        </Link>
                      );
                    })}
                </div>
              </div>
            ))}
          </nav>

          {/* FOOTER */}
          <div className="p-4 border-t">
            {sidebarOpen && (
              <>
                <div className="mb-3 px-4">
                  <ShopStatusButton />
                </div>
                <div className="mb-3 px-4">
                  <p className="text-sm font-medium truncate">{user?.email}</p>
                  <p className="text-xs text-muted-foreground capitalize">
                    {role}
                  </p>
                </div>
              </>
            )}

            <Button
              variant="ghost"
              className={cn(
                "w-full gap-3 text-muted-foreground hover:text-destructive",
                sidebarOpen ? "justify-start" : "justify-center",
              )}
              onClick={handleSignOut}
            >
              <LogOut className="h-5 w-5" />
              {sidebarOpen && "Keluar"}
            </Button>
          </div>
        </div>
      </aside>

      {sidebarOpen && (
        <div
          className="lg:hidden fixed inset-0 bg-background/80 backdrop-blur-sm z-30"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <main
        className={cn(
          "pt-16 lg:pt-0 min-h-screen transition-all duration-300",
          sidebarOpen ? "lg:ml-64" : "lg:ml-20",
        )}
      >
        <div className="p-6">{children}</div>
      </main>
    </div>
  );
}
