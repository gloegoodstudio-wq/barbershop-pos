import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { useAuth } from "@/hooks/useAuth";
import { sendEmailNotification } from "@/hooks/useEmailSettings";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import {
  Banknote,
  CreditCard,
  Minus,
  Package,
  Plus,
  Scissors,
  ShoppingCart,
  Trash2,
  User,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

interface Item {
  id: string;
  name: string;
  type: string;
  price: number;
  stock: number | null;
  image_url: string | null;
}

interface Barber {
  id: string;
  name: string;
  photo_url: string | null;
}

interface CartItem {
  item: Item;
  barber?: Barber;
  quantity: number;
}

export default function Transaction() {
  const { user } = useAuth();
  const [items, setItems] = useState<Item[]>([]);
  const [barbers, setBarbers] = useState<Barber[]>([]);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [selectedItem, setSelectedItem] = useState<Item | null>(null);
  const [barberModalOpen, setBarberModalOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<
    "cash" | "qris" | "transfer"
  >("cash");
  const [cashReceived, setCashReceived] = useState<string>("");
  const [checkoutModalOpen, setCheckoutModalOpen] = useState(false);
  const [discountType, setDiscountType] = useState<
    "none" | "percent" | "fixed"
  >("none");
  const [discountValue, setDiscountValue] = useState<string>("");

  // ─── Flag: barbers & items sudah di-fetch, tidak perlu fetch ulang ───
  const barbersFetched = useRef(false);
  const itemsFetched = useRef(false);

  useEffect(() => {
    fetchInitialData();
  }, []);

  // ─── Fetch penuh hanya sekali saat mount ────────────────────────────
  const fetchInitialData = async () => {
    const promises: Promise<void>[] = [];

    if (!itemsFetched.current) {
      promises.push(
        supabase
          .from("items")
          .select("id,name,type,price,stock,image_url")
          .eq("is_active", true)
          .then(({ data }) => {
            if (data) {
              setItems(data);
              itemsFetched.current = true;
            }
          }),
      );
    }

    if (!barbersFetched.current) {
      promises.push(
        supabase
          .from("barbers")
          .select(
            "id,name,is_active,photo_url,commission_service,commission_product",
          )
          .is("deleted_at", null)
          .eq("is_active", true)
          .then(({ data }) => {
            if (data) {
              setBarbers(data);
              barbersFetched.current = true;
            }
          }),
      );
    }

    await Promise.all(promises);
  };

  /**
   * Setelah transaksi selesai: hanya refresh stock item yang ada di cart.
   * Barbers tidak disentuh (tidak berubah saat transaksi).
   * Jika cart kosong (tidak ada produk), tidak ada query ke DB.
   */
  const refreshStockForCartItems = async (completedCart: CartItem[]) => {
    // Hanya produk yang punya stock — service tidak perlu refresh
    const productIds = [
      ...new Set(
        completedCart
          .filter((c) => c.item.type === "product")
          .map((c) => c.item.id),
      ),
    ];

    if (productIds.length === 0) return; // tidak ada produk → skip query

    const { data } = await supabase
      .from("items")
      .select("id,stock")
      .in("id", productIds);

    if (!data) return;

    // Update hanya field stock pada items yang relevan (surgical update)
    setItems((prev) =>
      prev.map((item) => {
        const updated = data.find((d) => d.id === item.id);
        return updated ? { ...item, stock: updated.stock } : item;
      }),
    );
  };

  const services = items.filter((i) => i.type === "service");
  const products = items.filter((i) => i.type === "product");

  const handleItemClick = (item: Item) => {
    if (item.type === "service") {
      setSelectedItem(item);
      setBarberModalOpen(true);
    } else {
      addToCart(item);
    }
  };

  const handleBarberSelect = (barber: Barber) => {
    if (selectedItem) {
      addToCart(selectedItem, barber);
      setBarberModalOpen(false);
      setSelectedItem(null);
    }
  };

  const addToCart = (item: Item, barber?: Barber) => {
    setCart((prev) => {
      const existingIndex = prev.findIndex(
        (c) => c.item.id === item.id && c.barber?.id === barber?.id,
      );
      if (existingIndex >= 0) {
        const updated = [...prev];
        updated[existingIndex].quantity++;
        return updated;
      }
      return [...prev, { item, barber, quantity: 1 }];
    });
    toast.success(`${item.name} ditambahkan`);
  };

  const updateQuantity = (index: number, delta: number) => {
    setCart((prev) =>
      prev
        .map((item, i) =>
          i === index ? { ...item, quantity: item.quantity + delta } : item,
        )
        .filter((item) => item.quantity > 0),
    );
  };

  const removeFromCart = (index: number) => {
    setCart((prev) => prev.filter((_, i) => i !== index));
  };

  const total = cart.reduce((sum, c) => sum + c.item.price * c.quantity, 0);

  const handleCheckout = async () => {
    if (cart.length === 0) {
      toast.error("Keranjang kosong");
      return;
    }

    setIsSubmitting(true);

    // Simpan snapshot cart sebelum di-clear untuk keperluan refresh stock
    const cartSnapshot = [...cart];

    try {
      const { data: transaction, error: txError } = await supabase
        .from("transactions")
        .insert({
          user_id: user?.id,
          total_amount: total,
          payment_status: "completed",
          payment_method: paymentMethod,
          discount_amount: 0,
          discount_percent: 0,
        })
        .select()
        .single();

      if (txError) throw txError;

      const transactionItems = cartSnapshot.map((c) => {
        const commissionRate =
          c.item.type === "service"
            ? (c.barber as any)?.commission_service || 0
            : (c.barber as any)?.commission_product || 0;
        const subtotal = c.item.price * c.quantity;
        const commissionAmount = (subtotal * commissionRate) / 100;

        return {
          transaction_id: transaction.id,
          item_id: c.item.id,
          barber_id: c.barber?.id || null,
          item_name: c.item.name,
          item_type: c.item.type,
          quantity: c.quantity,
          unit_price: c.item.price,
          subtotal,
          commission_rate: commissionRate,
          commission_amount: commissionAmount,
        };
      });

      const { error: itemsError } = await supabase
        .from("transaction_items")
        .insert(transactionItems);

      if (itemsError) throw itemsError;

      sendEmailNotification("transaction", {
        total,
        paymentMethod,
        discount: 0,
        itemCount: cart.length,
      });

      toast.success(
        `Transaksi berhasil! Total: ${formatCurrency(total)} (${paymentMethod.toUpperCase()})`,
      );

      setCart([]);
      setPaymentMethod("cash");
      setCashReceived("");
      setDiscountValue("");
      setCheckoutModalOpen(false);

      await refreshStockForCartItems(cartSnapshot);
    } catch (error: any) {
      toast.error(error.message || "Gagal menyimpan transaksi");
    } finally {
      setIsSubmitting(false);
    }
  };

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat("id-ID", {
      style: "currency",
      currency: "IDR",
      minimumFractionDigits: 0,
    }).format(amount);
  };

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <h1 className="text-2xl font-bold">Transaksi Baru</h1>
        <p className="text-muted-foreground">
          Pilih layanan atau produk untuk ditambahkan
        </p>
      </div>

      <div className="grid lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-primary/10 rounded-lg">
                <Scissors className="h-5 w-5 text-primary" />
              </div>
              <div>
                <h2 className="font-semibold text-lg">Layanan</h2>
                <p className="text-sm text-muted-foreground">
                  {services.length} layanan tersedia
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
              {services.map((item) => (
                <Card
                  onClick={() => handleItemClick(item)}
                  key={item.id}
                  className="overflow-hidden hover:shadow-lg transition-all hover:scale-[1.02]"
                >
                  <div className="aspect-square bg-muted flex items-center justify-center overflow-hidden">
                    {item.image_url ? (
                      <img
                        src={item.image_url}
                        alt={item.name}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Scissors className="h-12 w-12 text-primary/30" />
                    )}
                  </div>
                  <CardContent className="p-4 space-y-3">
                    <div>
                      <h3 className="font-medium truncate">{item.name}</h3>
                      <p className="text-lg font-bold text-primary">
                        {formatCurrency(item.price)}
                      </p>
                    </div>
                    <Button
                      className="w-full"
                      onClick={() => handleItemClick(item)}
                    >
                      <Plus className="h-4 w-4 mr-2" />
                      Pilih
                    </Button>
                  </CardContent>
                </Card>
              ))}
              {services.length === 0 && (
                <div className="col-span-full text-center py-8 text-muted-foreground">
                  Belum ada layanan
                </div>
              )}
            </div>
          </div>

          {/* Produk Section */}
          <div className="space-y-4 border-t pt-4">
            <div className="flex items-center gap-3">
              <div className="p-2 bg-accent rounded-lg">
                <Package className="h-5 w-5 text-accent-foreground" />
              </div>
              <div>
                <h2 className="font-semibold text-lg">Produk</h2>
                <p className="text-sm text-muted-foreground">
                  {products.length} produk tersedia
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
              {products.map((item) => (
                <Card
                  key={item.id}
                  onClick={() => handleItemClick(item)}
                  className={cn(
                    "overflow-hidden hover:shadow-lg transition-all hover:scale-[1.02]",
                    (item.stock || 0) <= 0 && "opacity-50",
                  )}
                >
                  <div className="aspect-square bg-muted flex items-center justify-center overflow-hidden relative">
                    {item.image_url ? (
                      <img
                        src={item.image_url}
                        alt={item.name}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Package className="h-12 w-12 text-accent-foreground/30" />
                    )}
                    <span
                      className={cn(
                        "absolute top-2 right-2 text-xs font-medium px-2 py-1 rounded-full",
                        (item.stock || 0) > 5
                          ? "bg-green-500 text-white"
                          : (item.stock || 0) > 0
                            ? "bg-orange-500 text-white"
                            : "bg-destructive text-destructive-foreground",
                      )}
                    >
                      Stok: {item.stock || 0}
                    </span>
                  </div>
                  <CardContent className="p-4 space-y-3">
                    <div>
                      <h3 className="font-medium truncate">{item.name}</h3>
                      <p className="text-lg font-bold text-primary">
                        {formatCurrency(item.price)}
                      </p>
                    </div>
                    <Button
                      className="w-full"
                      disabled={(item.stock || 0) <= 0}
                      onClick={() => handleItemClick(item)}
                    >
                      <Plus className="h-4 w-4 mr-2" />
                      {(item.stock || 0) <= 0 ? "Habis" : "Pilih"}
                    </Button>
                  </CardContent>
                </Card>
              ))}
              {products.length === 0 && (
                <div className="col-span-full text-center py-8 text-muted-foreground">
                  Belum ada produk
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Cart */}
        <Card className="h-fit sticky top-6">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2">
              <ShoppingCart className="h-5 w-5" />
              Keranjang
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {cart.length === 0 ? (
              <p className="text-center text-muted-foreground py-8">
                Keranjang kosong
              </p>
            ) : (
              <>
                <div className="space-y-4 max-h-[60vh] overflow-y-auto">
                  {cart.map((c, index) => (
                    <div
                      key={index}
                      className="p-4 bg-muted/50 rounded-xl border border-border space-y-4"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex-1 min-w-0">
                          <p className="text-base font-semibold truncate">
                            {c.item.name}
                          </p>
                          {c.barber && (
                            <p className="text-sm text-muted-foreground mt-1">
                              Barber: {c.barber.name}
                            </p>
                          )}
                        </div>
                        <Button
                          size="icon"
                          variant="outline"
                          className="h-10 w-10 border-destructive/30 text-destructive hover:bg-destructive hover:text-destructive-foreground transition-colors"
                          onClick={() => removeFromCart(index)}
                        >
                          <Trash2 className="h-5 w-5" />
                        </Button>
                      </div>
                      <div className="flex items-center justify-between">
                        <div className="flex items-center bg-background rounded-lg border-2 border-border shadow-sm overflow-hidden">
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-11 w-11 rounded-none border-r border-border text-lg font-bold hover:bg-destructive/10 hover:text-destructive transition-colors"
                            onClick={() => updateQuantity(index, -1)}
                          >
                            <Minus className="h-5 w-5" />
                          </Button>
                          <span className="w-14 text-center font-bold text-lg">
                            {c.quantity}
                          </span>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-11 w-11 rounded-none border-l border-border text-lg font-bold hover:bg-primary/10 hover:text-primary transition-colors"
                            onClick={() => updateQuantity(index, 1)}
                          >
                            <Plus className="h-5 w-5" />
                          </Button>
                        </div>
                        <p className="text-lg font-bold text-primary">
                          {formatCurrency(c.item.price * c.quantity)}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="border-t pt-4 space-y-3">
                  <div className="flex justify-between items-center">
                    <span className="font-medium">Total</span>
                    <span className="text-xl font-bold text-primary">
                      {formatCurrency(total)}
                    </span>
                  </div>
                  <Button
                    className="w-full"
                    size="lg"
                    onClick={() => setCheckoutModalOpen(true)}
                  >
                    Checkout
                  </Button>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Barber Selection Modal */}
      <Dialog open={barberModalOpen} onOpenChange={setBarberModalOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Pilih Barber untuk {selectedItem?.name}</DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-4 mt-4">
            {barbers.map((barber) => (
              <Card
                key={barber.id}
                className="cursor-pointer transition-all hover:shadow-md hover:scale-[1.02] hover:ring-2 hover:ring-primary"
                onClick={() => handleBarberSelect(barber)}
              >
                <CardContent className="p-4 text-center">
                  <div className="w-16 h-16 mx-auto rounded-full bg-muted flex items-center justify-center overflow-hidden mb-3">
                    {barber.photo_url ? (
                      <img
                        src={barber.photo_url}
                        alt={barber.name}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <User className="h-8 w-8 text-muted-foreground" />
                    )}
                  </div>
                  <p className="font-medium">{barber.name}</p>
                </CardContent>
              </Card>
            ))}
            {barbers.length === 0 && (
              <div className="col-span-full text-center py-8 text-muted-foreground">
                Belum ada barber. Silakan tambah barber terlebih dahulu.
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Checkout Payment Modal */}
      <Dialog open={checkoutModalOpen} onOpenChange={setCheckoutModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Konfirmasi Pembayaran</DialogTitle>
          </DialogHeader>
          <div className="space-y-6 mt-4">
            <div className="space-y-3 p-4 bg-muted/50 rounded-lg">
              <div className="flex justify-between text-sm">
                <span className="text-muted-foreground">
                  Subtotal ({cart.length} item)
                </span>
                <span>{formatCurrency(total)}</span>
              </div>
              <div className="border-t pt-2">
                <div className="text-sm text-muted-foreground">Total Bayar</div>
                <div className="text-3xl font-bold text-primary">
                  {formatCurrency(total)}
                </div>
              </div>
            </div>

            <div className="space-y-3">
              <Label className="text-sm font-medium">Metode Pembayaran</Label>
              <RadioGroup
                value={paymentMethod}
                onValueChange={(value) => {
                  setPaymentMethod(value as "cash" | "qris" | "transfer");
                  setCashReceived("");
                }}
                className="grid grid-cols-3 gap-3"
              >
                <div>
                  <RadioGroupItem
                    value="cash"
                    id="modal-cash"
                    className="peer sr-only"
                  />
                  <Label
                    htmlFor="modal-cash"
                    className="flex flex-col items-center h-24 justify-center rounded-lg border-2 border-muted bg-popover p-4 hover:bg-accent hover:text-accent-foreground peer-data-[state=checked]:border-primary peer-data-[state=checked]:bg-primary/10 cursor-pointer transition-colors"
                  >
                    <Banknote className="h-6 w-6 mb-2" />
                    <span className="text-sm font-medium">Cash</span>
                  </Label>
                </div>
                <div>
                  <RadioGroupItem
                    value="qris"
                    id="modal-qris"
                    className="peer sr-only"
                  />
                  <Label
                    htmlFor="modal-qris"
                    className="flex flex-col h-24 items-center justify-center rounded-lg border-2 border-muted py-4 hover:bg-accent hover:text-accent-foreground peer-data-[state=checked]:border-primary peer-data-[state=checked]:bg-primary/10 cursor-pointer transition-colors"
                  >
                    <img
                      src={"/qris.png"}
                      alt={"QRIS"}
                      className="w-12 h-full object-contain"
                    />
                    QRIS
                  </Label>
                </div>
                <div>
                  <RadioGroupItem
                    value="transfer"
                    id="modal-transfer"
                    className="peer sr-only"
                  />
                  <Label
                    htmlFor="modal-transfer"
                    className="flex flex-col h-24 items-center justify-center rounded-lg border-2 border-muted bg-popover p-4 hover:bg-accent hover:text-accent-foreground peer-data-[state=checked]:border-primary peer-data-[state=checked]:bg-primary/10 cursor-pointer transition-colors"
                  >
                    <CreditCard className="h-6 w-6 mb-2" />
                    <span className="text-sm font-medium">Transfer</span>
                  </Label>
                </div>
              </RadioGroup>
            </div>

            {paymentMethod === "cash" && (
              <div className="space-y-4 p-4 bg-muted/30 rounded-lg border">
                <div className="space-y-2">
                  <Label className="text-sm font-medium">Pilih Nominal</Label>
                  <div className="grid grid-cols-3 gap-2">
                    {[25000, 30000, 40000, 50000, 100000].map((amount) => (
                      <Button
                        key={amount}
                        type="button"
                        variant={
                          Number(cashReceived) === amount
                            ? "default"
                            : "outline"
                        }
                        className="h-12 text-sm font-semibold"
                        onClick={() => setCashReceived(amount.toString())}
                      >
                        {(amount / 1000).toFixed(0)}rb
                      </Button>
                    ))}
                    <Button
                      type="button"
                      variant="outline"
                      className={cn(
                        "h-12 text-sm font-semibold",
                        Number(cashReceived) === total &&
                          "border-primary bg-primary/10",
                      )}
                      onClick={() => setCashReceived(total.toString())}
                    >
                      Uang Pas
                    </Button>
                  </div>
                </div>
                <div className="space-y-2">
                  <Label
                    htmlFor="modal-cash-received"
                    className="text-sm font-medium"
                  >
                    Atau Masukkan Manual
                  </Label>
                  <Input
                    id="modal-cash-received"
                    type="number"
                    placeholder="Masukkan jumlah..."
                    value={cashReceived}
                    onChange={(e) => setCashReceived(e.target.value)}
                    className="text-xl font-bold h-14"
                  />
                </div>
                {cashReceived && Number(cashReceived) > 0 && (
                  <div
                    className={cn(
                      "flex justify-between items-center p-4 rounded-lg",
                      Number(cashReceived) >= total
                        ? "bg-green-100 dark:bg-green-900/30"
                        : "bg-destructive/10",
                    )}
                  >
                    <span className="font-medium">
                      {Number(cashReceived) >= total
                        ? "Kembalian"
                        : "Kekurangan"}
                    </span>
                    <span
                      className={cn(
                        "text-2xl font-bold",
                        Number(cashReceived) >= total
                          ? "text-green-600 dark:text-green-400"
                          : "text-destructive",
                      )}
                    >
                      {formatCurrency(Math.abs(Number(cashReceived) - total))}
                    </span>
                  </div>
                )}
              </div>
            )}

            <div className="flex gap-3">
              <Button
                variant="outline"
                className="flex-1"
                onClick={() => setCheckoutModalOpen(false)}
              >
                Batal
              </Button>
              <Button
                className="flex-1"
                size="lg"
                onClick={handleCheckout}
                disabled={
                  isSubmitting ||
                  (paymentMethod === "cash" && Number(cashReceived) < total)
                }
              >
                {isSubmitting ? "Memproses..." : "Bayar Sekarang"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
