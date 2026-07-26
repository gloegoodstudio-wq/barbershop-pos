import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { toast } from 'sonner';
import { Plus, Pencil, Trash2, Calendar, Search, Check, X, Clock, MessageSquare, Copy, Link as LinkIcon, Eye } from 'lucide-react';
import { format } from 'date-fns';
import { id as localeId } from 'date-fns/locale';
import { generateSlots, timeToMinutes, minutesToTime, DAY_NAMES_ID } from '@/lib/slots';

interface Barber {
  id: string;
  name: string;
  photo_url: string | null;
  is_active: boolean;
  open_time: string;
  close_time: string;
  session_duration_minutes: number;
  active_days: number[];
}

interface Booking {
  id: string;
  barber_id: string;
  booking_date: string;
  start_time: string;
  end_time: string;
  customer_name: string;
  phone: string;
  email: string | null;
  notes: string | null;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled' | 'confirmed';
  confirmation_token: string;
  barbers: {
    id: string;
    name: string;
  } | null;
}

export default function Bookings() {
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [barbers, setBarbers] = useState<Barber[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  
  // Settings states
  const [whatsappEnabled, setWhatsappEnabled] = useState(false);
  const [whatsappAutoReject, setWhatsappAutoReject] = useState(false);

  const [addDialogOpen, setAddDialogOpen] = useState(false);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [editingBooking, setEditingBooking] = useState<Booking | null>(null);
  const [detailBooking, setDetailBooking] = useState<Booking | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  // WhatsApp manual modal states
  const [waDialogBooking, setWaDialogBooking] = useState<Booking | null>(null);
  const [waMessage, setWaMessage] = useState('');
  const [waUrl, setWaUrl] = useState('');
  const [waConfirmUrl, setWaConfirmUrl] = useState('');

  // Form states for adding booking
  const [newBooking, setNewBooking] = useState({
    barberId: '',
    date: format(new Date(), 'yyyy-MM-dd'),
    startTime: '',
    customerName: '',
    phone: '',
    email: '',
    notes: ''
  });

  // Available slots state for the add booking dialog
  const [availableSlots, setAvailableSlots] = useState<{ start: string; available: boolean }[]>([]);
  const [slotsLoading, setSlotsLoading] = useState(false);

  // Form states for editing booking
  const [editFormData, setEditFormData] = useState({
    customerName: '',
    phone: '',
    email: '',
    notes: '',
    status: 'pending' as Booking['status']
  });

  useEffect(() => {
    const init = async () => {
      const isAutoRejectActive = await fetchSettings();
      await fetchBookings(isAutoRejectActive);
    };
    init();
    fetchBarbers();
  }, []);

  // Recalculate slots when barberId or date changes in the booking form
  useEffect(() => {
    if (newBooking.barberId && newBooking.date) {
      loadSlots(newBooking.barberId, newBooking.date);
    } else {
      setAvailableSlots([]);
    }
  }, [newBooking.barberId, newBooking.date]);

  // Check if a phone number is suspicious
  const isSuspiciousPhoneNumber = (phone: string): boolean => {
    const digits = phone.replace(/\D/g, "");
    // Length must be between 10 and 13 digits
    if (digits.length < 10 || digits.length > 13) return true;
    
    // Prefix check (must start with 08, +62 8, +628, 628, 62 8)
    const trimmed = phone.trim();
    const pattern = /^(08|\+62\s?8|62\s?8)/;
    return !pattern.test(trimmed);
  };

  const fetchSettings = async () => {
    try {
      const { data: settingsData } = await supabase.from('app_settings').select('*');
      const settingsMap: Record<string, any> = {};
      (settingsData || []).forEach(item => {
        settingsMap[item.key] = item.value;
      });
      const isAutoRejectActive = settingsMap.whatsapp_auto_reject === true || settingsMap.whatsapp_auto_reject === 'true';
      setWhatsappEnabled(settingsMap.whatsapp_enabled === true || settingsMap.whatsapp_enabled === 'true');
      setWhatsappAutoReject(isAutoRejectActive);
      return isAutoRejectActive;
    } catch (err) {
      console.error('Error fetching settings:', err);
      return whatsappAutoReject;
    }
  };

  const fetchBookings = async (isAutoRejectActive = whatsappAutoReject) => {
    setIsLoading(true);
    try {
      const { data: bookingsData, error: bookingsError } = await supabase
        .from('bookings')
        .select(`
          *,
          barbers:barber_id (id, name)
        `)
        .order('created_at', { ascending: false });

      if (bookingsError) throw bookingsError;

      if (bookingsData) {
        if (isAutoRejectActive) {
          const pendingBookings = (bookingsData as any[]).filter(b => b.status === 'pending');
          const suspicious = pendingBookings.filter(b => isSuspiciousPhoneNumber(b.phone));
          
          if (suspicious.length > 0) {
            const idsToReject = suspicious.map(b => b.id);
            await supabase
              .from('bookings')
              .update({ status: 'rejected' })
              .in('id', idsToReject);

            suspicious.forEach(booking => {
              toast.warning(`Booking ${booking.customer_name} ditolak otomatis (nomor mencurigakan: ${booking.phone})`, {
                duration: 6000
              });
            });

            const updatedBookings = (bookingsData as any[]).map(b => 
              idsToReject.includes(b.id) ? { ...b, status: 'rejected' } : b
            );
            setBookings(updatedBookings);
            return;
          }
        }
        setBookings(bookingsData as any[]);
      }
    } catch (err: any) {
      toast.error('Gagal memuat data booking: ' + err.message);
    } finally {
      setIsLoading(false);
    }
  };

  const fetchBarbers = async () => {
    try {
      const { data, error } = await supabase
        .from('barbers')
        .select('*')
        .eq('is_active', true)
        .order('name');
      
      if (error) throw error;
      if (data) setBarbers(data);
    } catch (err: any) {
      console.error(err);
    }
  };

  const loadSlots = async (barberId: string, dateStr: string) => {
    if (!barberId || !dateStr) return;
    setSlotsLoading(true);
    try {
      const barber = barbers.find(b => b.id === barberId);
      if (!barber) return;

      const selectedDate = new Date(dateStr + 'T00:00:00');
      const dayOfWeek = selectedDate.getDay();
      
      if (!barber.active_days.includes(dayOfWeek)) {
        setAvailableSlots([]);
        toast.error(`${barber.name} libur pada hari ${DAY_NAMES_ID[dayOfWeek]}`);
        setNewBooking(prev => ({ ...prev, startTime: '' }));
        return;
      }

      const allSlots = generateSlots({
        openTime: barber.open_time,
        closeTime: barber.close_time,
        sessionMinutes: barber.session_duration_minutes
      });

      const [{ data: bookingsData }, { data: disabledData }] = await Promise.all([
        supabase
          .from('bookings')
          .select('start_time')
          .eq('barber_id', barberId)
          .eq('booking_date', dateStr)
          .not('status', 'in', '("rejected","cancelled")'),
        supabase
          .from('disabled_slots')
          .select('start_time')
          .eq('barber_id', barberId)
          .eq('slot_date', dateStr)
      ]);

      const taken = new Set((bookingsData ?? []).map(b => b.start_time.slice(0, 5)));
      const disabled = new Set((disabledData ?? []).map(d => d.start_time.slice(0, 5)));

      const todayStr = format(new Date(), 'yyyy-MM-dd');
      let minMinutes = -1;
      if (dateStr === todayStr) {
        const now = new Date();
        minMinutes = now.getHours() * 60 + now.getMinutes() + 60; // 1 hour buffer
      }

      const calculated = allSlots.map(slotTime => {
        const timeStr = slotTime.slice(0, 5);
        const minutes = timeToMinutes(timeStr);
        const isTaken = taken.has(timeStr);
        const isOff = disabled.has(timeStr);
        const isTooSoon = dateStr === todayStr && minutes < minMinutes;

        return {
          start: timeStr,
          available: !isTaken && !isOff && !isTooSoon
        };
      });

      setAvailableSlots(calculated);
      const exists = calculated.find(s => s.start === newBooking.startTime && s.available);
      if (!exists) {
        setNewBooking(prev => ({ ...prev, startTime: '' }));
      }
    } catch (err: any) {
      toast.error('Gagal memuat jadwal: ' + err.message);
    } finally {
      setSlotsLoading(false);
    }
  };

  const handleCreateBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBooking.barberId || !newBooking.date || !newBooking.startTime || !newBooking.customerName || !newBooking.phone) {
      toast.error('Mohon isi semua field wajib');
      return;
    }

    setIsLoading(true);
    try {
      const barber = barbers.find(b => b.id === newBooking.barberId);
      if (!barber) throw new Error('Barber tidak valid');

      const startMin = timeToMinutes(newBooking.startTime);
      const endMin = startMin + barber.session_duration_minutes;
      const endSql = minutesToTime(endMin);
      const startSql = `${newBooking.startTime}:00`;

      // Check auto-reject status
      const isSuspicious = isSuspiciousPhoneNumber(newBooking.phone);
      const initialStatus = (whatsappAutoReject && isSuspicious) ? 'rejected' : 'pending';

      const { error } = await supabase
        .from('bookings')
        .insert({
          barber_id: newBooking.barberId,
          booking_date: newBooking.date,
          start_time: startSql,
          end_time: endSql,
          customer_name: newBooking.customerName,
          phone: newBooking.phone,
          email: newBooking.email || null,
          notes: newBooking.notes || null,
          status: initialStatus
        });

      if (error) throw error;
      
      if (initialStatus === 'rejected') {
        toast.warning('Booking berhasil ditambahkan dengan status Ditolak (nomor mencurigakan)');
      } else {
        toast.success('Booking berhasil ditambahkan');
      }
      
      setAddDialogOpen(false);
      setNewBooking({
        barberId: '',
        date: format(new Date(), 'yyyy-MM-dd'),
        startTime: '',
        customerName: '',
        phone: '',
        email: '',
        notes: ''
      });
      fetchBookings();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleOpenEdit = (booking: Booking) => {
    setEditingBooking(booking);
    setEditFormData({
      customerName: booking.customer_name,
      phone: booking.phone,
      email: booking.email || '',
      notes: booking.notes || '',
      status: booking.status
    });
    setEditDialogOpen(true);
  };

  const handleEditBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingBooking) return;
    if (!editFormData.customerName || !editFormData.phone) {
      toast.error('Nama dan Telepon wajib diisi');
      return;
    }

    setIsLoading(true);
    try {
      const { error } = await supabase
        .from('bookings')
        .update({
          customer_name: editFormData.customerName,
          phone: editFormData.phone,
          email: editFormData.email || null,
          notes: editFormData.notes || null,
          status: editFormData.status
        })
        .eq('id', editingBooking.id);

      if (error) throw error;
      toast.success('Booking berhasil diperbarui');
      setEditDialogOpen(false);
      setEditingBooking(null);
      fetchBookings();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleApproveClick = (b: Booking) => {
    if (whatsappEnabled) {
      const bookingAppUrl = import.meta.env.VITE_BOOKING_APP_URL || 
        (window.location.origin.includes('localhost:8080') ? 'http://localhost:5173' : window.location.origin);
      const cleanBaseUrl = bookingAppUrl.endsWith('/') ? bookingAppUrl.slice(0, -1) : bookingAppUrl;
      const confirmUrl = `${cleanBaseUrl}/confirm/${b.confirmation_token}`;
      const message = `Halo ${b.customer_name}, booking Anda di Space Style:

Barber: ${b.barbers?.name || '-'}
Tanggal: ${b.booking_date}
Jam: ${b.start_time.slice(0, 5)} - ${b.end_time.slice(0, 5)}

Mohon konfirmasi kehadiran Anda melalui link berikut:
${confirmUrl}

Terima kasih!`;

      const cleanPhone = b.phone.replace(/\D/g, "").replace(/^0/, "62");
      const url = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}`;

      setWaConfirmUrl(confirmUrl);
      setWaMessage(message);
      setWaUrl(url);
      setWaDialogBooking(b);
    } else {
      handleUpdateStatus(b.id, 'approved');
    }
  };

  const handleUpdateStatus = async (bookingId: string, status: Booking['status']) => {
    try {
      const { error } = await supabase
        .from('bookings')
        .update({ status })
        .eq('id', bookingId);
      
      if (error) throw error;
      
      const statusLabels = {
        approved: 'disetujui',
        confirmed: 'dikonfirmasi',
        rejected: 'ditolak',
        cancelled: 'dibatalkan',
        pending: 'di-pending'
      };
      
      toast.success(`Booking berhasil ${statusLabels[status]}`);
      fetchBookings();
    } catch (err: any) {
      toast.error('Gagal memperbarui status: ' + err.message);
    }
  };

  const handleDeleteBooking = async (id: string) => {
    if (!confirm('Yakin ingin menghapus data booking ini secara permanen?')) return;

    try {
      const { error } = await supabase
        .from('bookings')
        .delete()
        .eq('id', id);

      if (error) throw error;
      toast.success('Booking berhasil dihapus');
      fetchBookings();
    } catch (err: any) {
      toast.error(err.message);
    }
  };

  const getStatusBadge = (status: Booking['status']) => {
    const styles = {
      pending: 'bg-yellow-500/10 text-yellow-600 dark:text-yellow-400 border border-yellow-500/20',
      approved: 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border border-blue-500/20',
      confirmed: 'bg-green-500/10 text-green-600 dark:text-green-400 border border-green-500/20',
      rejected: 'bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/20',
      cancelled: 'bg-gray-500/10 text-gray-600 dark:text-gray-400 border border-gray-500/20'
    };
    return (
      <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold uppercase tracking-wider ${styles[status]}`}>
        {status === 'pending' ? 'Pending' : 
         status === 'approved' ? 'Approved' : 
         status === 'confirmed' ? 'Confirmed' : 
         status === 'rejected' ? 'Rejected' : 'Cancelled'}
      </span>
    );
  };

  const activeBookings = bookings.filter(b => b.status !== 'rejected');
  const rejectedBookings = bookings.filter(b => b.status === 'rejected');

  const filteredBookings = activeBookings.filter(b => {
    const matchesSearch = b.customer_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      b.phone.includes(searchQuery) ||
      (b.barbers?.name || '').toLowerCase().includes(searchQuery.toLowerCase());
    
    const matchesStatus = statusFilter === 'all' || b.status === statusFilter;
    
    return matchesSearch && matchesStatus;
  });

  const filteredRejectedBookings = rejectedBookings.filter(b => {
    return b.customer_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      b.phone.includes(searchQuery) ||
      (b.barbers?.name || '').toLowerCase().includes(searchQuery.toLowerCase());
  });

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Daftar Booking</h1>
          <p className="text-muted-foreground">Kelola jadwal booking potong rambut pelanggan</p>
        </div>
        <Button onClick={() => setAddDialogOpen(true)} className="gap-2 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-white font-medium shadow-md hover:shadow-lg transition-all duration-200">
          <Plus className="h-4 w-4" />
          Tambah Booking
        </Button>
      </div>

      <Card className="border-border bg-card/60 backdrop-blur-sm">
        <CardHeader className="pb-4">
          <div className="flex flex-col md:flex-row md:items-center gap-4 justify-between">
            <div className="relative flex-1 max-w-sm">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Cari nama, telepon, atau barber..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9 bg-background/50 border-muted"
              />
            </div>
            <div className="flex flex-wrap gap-2">
              {['all', 'pending', 'approved', 'confirmed', 'cancelled'].map(status => {
                const isActive = statusFilter === status;
                const label = status === 'all' ? 'Semua' : status.toUpperCase();
                return (
                  <button
                    key={status}
                    onClick={() => setStatusFilter(status)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all duration-200 uppercase tracking-wider border ${
                      isActive 
                        ? 'bg-amber-500 text-white border-amber-500 shadow-sm' 
                        : 'bg-background/40 hover:bg-muted text-muted-foreground border-border'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto rounded-lg border border-border">
            <Table>
              <TableHeader className="bg-muted/50">
                <TableRow>
                  <TableHead className="font-semibold text-foreground">Pelanggan</TableHead>
                  <TableHead className="font-semibold text-foreground">Barber</TableHead>
                  <TableHead className="font-semibold text-foreground">Tanggal</TableHead>
                  <TableHead className="font-semibold text-foreground">Jam</TableHead>
                  <TableHead className="font-semibold text-foreground">Status</TableHead>
                  <TableHead className="font-semibold text-foreground">Catatan</TableHead>
                  <TableHead className="text-right font-semibold text-foreground">Aksi</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoading ? (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center py-12">
                      <Clock className="h-6 w-6 animate-spin text-amber-500 mx-auto mb-2" />
                      <span className="text-sm text-muted-foreground">Memuat data booking...</span>
                    </TableCell>
                  </TableRow>
                ) : filteredBookings.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center py-12 text-muted-foreground">
                      <Calendar className="h-8 w-8 text-muted-foreground/40 mx-auto mb-2" />
                      {searchQuery ? 'Tidak ada booking yang cocok' : 'Belum ada data booking'}
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredBookings.map((b) => (
                    <TableRow key={b.id} className="hover:bg-muted/20 transition-colors">
                      <TableCell className="font-medium py-3.5">
                        <div>
                          <p className="font-semibold text-foreground">{b.customer_name}</p>
                          <p className="text-xs text-muted-foreground">{b.phone}</p>
                          {b.email && <p className="text-xs text-muted-foreground/80">{b.email}</p>}
                        </div>
                      </TableCell>
                      <TableCell className="font-medium text-foreground/90">{b.barbers?.name || '-'}</TableCell>
                      <TableCell className="text-foreground/90">
                        {format(new Date(b.booking_date + 'T00:00:00'), 'dd MMMM yyyy', { locale: localeId })}
                      </TableCell>
                      <TableCell className="text-foreground/90 font-medium">
                        {b.start_time.slice(0, 5)} - {b.end_time.slice(0, 5)}
                      </TableCell>
                      <TableCell>{getStatusBadge(b.status)}</TableCell>
                      <TableCell className="max-w-[200px] truncate text-xs text-muted-foreground italic">
                        {b.notes ? `"${b.notes}"` : '-'}
                      </TableCell>
                      <TableCell className="text-right py-3.5">
                        <div className="flex justify-end gap-1.5">
                          {b.status === 'pending' && (
                            <>
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-8 text-xs text-green-600 border-green-200 hover:bg-green-500/10 flex items-center gap-1.5"
                                onClick={() => handleApproveClick(b)}
                              >
                                {whatsappEnabled ? (
                                  <>
                                    <MessageSquare className="h-3.5 w-3.5" />
                                    Kirim WA
                                  </>
                                ) : (
                                  <>
                                    <Check className="h-3.5 w-3.5" />
                                    Setuju
                                  </>
                                )}
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-8 text-xs text-red-600 border-red-200 hover:bg-red-500/10 flex items-center gap-1"
                                onClick={() => handleUpdateStatus(b.id, 'rejected')}
                              >
                                <X className="h-3.5 w-3.5" />
                                Tolak
                              </Button>
                            </>
                          )}
                          {(b.status === 'approved' || b.status === 'confirmed') && (
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-8 text-xs text-amber-600 border-amber-200 hover:bg-amber-500/10"
                              onClick={() => handleUpdateStatus(b.id, 'cancelled')}
                            >
                              Batal
                            </Button>
                          )}
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-8 w-8 text-muted-foreground hover:text-amber-500 hover:bg-amber-500/10"
                            onClick={() => setDetailBooking(b)}
                            title="Lihat Detail"
                          >
                            <Eye className="h-4 w-4" />
                          </Button>
                          <Button size="icon" variant="ghost" className="h-8 w-8 text-muted-foreground" onClick={() => handleOpenEdit(b)}>
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button size="icon" variant="ghost" className="h-8 w-8 text-destructive" onClick={() => handleDeleteBooking(b.id)}>
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {/* Tabel Booking Ditolak */}
      <Card className="border-border bg-card/40 backdrop-blur-sm border-destructive/20 mt-6">
        <CardHeader className="pb-4">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-lg font-bold text-foreground flex items-center gap-2">
                <X className="h-5 w-5 text-red-500" />
                Booking Ditolak / Dibatalkan Sistem
              </CardTitle>
              <p className="text-xs text-muted-foreground mt-1">Daftar booking yang ditolak secara otomatis atau manual</p>
            </div>
            <span className="text-xs bg-red-500/10 text-red-600 dark:text-red-400 border border-red-500/20 px-2.5 py-0.5 rounded-full font-semibold">
              {filteredRejectedBookings.length} Booking
            </span>
          </div>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto rounded-lg border border-border">
            <Table>
              <TableHeader className="bg-muted/50">
                <TableRow>
                  <TableHead className="font-semibold text-foreground">Pelanggan</TableHead>
                  <TableHead className="font-semibold text-foreground">Barber</TableHead>
                  <TableHead className="font-semibold text-foreground">Tanggal</TableHead>
                  <TableHead className="font-semibold text-foreground">Jam</TableHead>
                  <TableHead className="font-semibold text-foreground">Status</TableHead>
                  <TableHead className="font-semibold text-foreground">Catatan</TableHead>
                  <TableHead className="text-right font-semibold text-foreground">Aksi</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredRejectedBookings.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center py-8 text-muted-foreground">
                      <X className="h-8 w-8 text-muted-foreground/30 mx-auto mb-2" />
                      Tidak ada booking ditolak
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredRejectedBookings.map((b) => (
                    <TableRow key={b.id} className="hover:bg-muted/10 transition-colors opacity-80 hover:opacity-100">
                      <TableCell className="font-medium py-3">
                        <div>
                          <p className="font-semibold text-foreground">{b.customer_name}</p>
                          <p className="text-xs text-muted-foreground">{b.phone}</p>
                          {b.email && <p className="text-xs text-muted-foreground/80">{b.email}</p>}
                        </div>
                      </TableCell>
                      <TableCell className="font-medium text-foreground/90">{b.barbers?.name || '-'}</TableCell>
                      <TableCell className="text-foreground/90">
                        {format(new Date(b.booking_date + 'T00:00:00'), 'dd MMMM yyyy', { locale: localeId })}
                      </TableCell>
                      <TableCell className="text-foreground/90 font-medium">
                        {b.start_time.slice(0, 5)} - {b.end_time.slice(0, 5)}
                      </TableCell>
                      <TableCell>{getStatusBadge(b.status)}</TableCell>
                      <TableCell className="max-w-[200px] truncate text-xs text-muted-foreground italic">
                        {b.notes ? `"${b.notes}"` : '-'}
                      </TableCell>
                      <TableCell className="text-right py-3">
                        <div className="flex justify-end gap-1.5">
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-8 w-8 text-green-600 hover:text-green-700 hover:bg-green-500/10"
                            onClick={() => handleUpdateStatus(b.id, 'pending')}
                            title="Pulihkan Booking (Set Pending)"
                          >
                            <Clock className="h-4 w-4" />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="h-8 w-8 text-muted-foreground hover:text-amber-500 hover:bg-amber-500/10"
                            onClick={() => setDetailBooking(b)}
                            title="Lihat Detail"
                          >
                            <Eye className="h-4 w-4" />
                          </Button>
                          <Button size="icon" variant="ghost" className="h-8 w-8 text-muted-foreground" onClick={() => handleOpenEdit(b)}>
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <Button size="icon" variant="ghost" className="h-8 w-8 text-destructive" onClick={() => handleDeleteBooking(b.id)}>
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      {/* Add Booking Dialog */}
      <Dialog open={addDialogOpen} onOpenChange={setAddDialogOpen}>
        <DialogContent className="max-w-md bg-card border-border">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-foreground">Tambah Booking Baru</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleCreateBooking} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="barber">Pilih Barber *</Label>
              <Select
                value={newBooking.barberId}
                onValueChange={(val) => setNewBooking(prev => ({ ...prev, barberId: val }))}
              >
                <SelectTrigger className="bg-background border-muted">
                  <SelectValue placeholder="Pilih barber..." />
                </SelectTrigger>
                <SelectContent className="bg-card border-border">
                  {barbers.map(barber => (
                    <SelectItem key={barber.id} value={barber.id} className="hover:bg-muted focus:bg-muted">
                      {barber.name} ({barber.session_duration_minutes} mnt)
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="date">Tanggal Booking *</Label>
              <Input
                id="date"
                type="date"
                value={newBooking.date}
                min={format(new Date(), 'yyyy-MM-dd')}
                onChange={(e) => setNewBooking(prev => ({ ...prev, date: e.target.value }))}
                className="bg-background border-muted"
                required
              />
            </div>

            {newBooking.barberId && (
              <div className="space-y-1.5">
                <Label>Pilih Jam *</Label>
                {slotsLoading ? (
                  <div className="flex items-center gap-2 py-2 text-sm text-muted-foreground">
                    <Clock className="h-4 w-4 animate-spin text-amber-500" />
                    <span>Mengecek slot tersedia...</span>
                  </div>
                ) : availableSlots.length === 0 ? (
                  <p className="text-xs text-destructive bg-destructive/10 p-2.5 rounded-lg border border-destructive/20 font-medium">
                    Tidak ada slot tersedia untuk tanggal atau barber ini.
                  </p>
                ) : (
                  <div className="grid grid-cols-4 gap-1.5 max-h-40 overflow-y-auto p-1 border border-border rounded-lg bg-background/50">
                    {availableSlots.map(slot => (
                      <button
                        type="button"
                        key={slot.start}
                        disabled={!slot.available}
                        onClick={() => setNewBooking(prev => ({ ...prev, startTime: slot.start }))}
                        className={`p-2 text-xs font-semibold rounded-lg border transition-all duration-200 ${
                          newBooking.startTime === slot.start
                            ? 'bg-amber-500 text-white border-amber-500 shadow-sm'
                            : slot.available
                            ? 'bg-background hover:bg-muted text-foreground border-muted cursor-pointer'
                            : 'bg-muted/40 text-muted-foreground/40 border-muted/20 cursor-not-allowed opacity-50'
                        }`}
                      >
                        {slot.start}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="customerName">Nama Pelanggan *</Label>
              <Input
                id="customerName"
                value={newBooking.customerName}
                onChange={(e) => setNewBooking(prev => ({ ...prev, customerName: e.target.value }))}
                className="bg-background border-muted"
                placeholder="Masukkan nama pelanggan"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="phone">Nomor Telepon *</Label>
              <Input
                id="phone"
                value={newBooking.phone}
                onChange={(e) => setNewBooking(prev => ({ ...prev, phone: e.target.value }))}
                className="bg-background border-muted"
                placeholder="Contoh: 08123456789"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="email">Email (opsional)</Label>
              <Input
                id="email"
                type="email"
                value={newBooking.email}
                onChange={(e) => setNewBooking(prev => ({ ...prev, email: e.target.value }))}
                className="bg-background border-muted"
                placeholder="Contoh: pelanggan@gmail.com"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="notes">Catatan (opsional)</Label>
              <Textarea
                id="notes"
                value={newBooking.notes}
                onChange={(e) => setNewBooking(prev => ({ ...prev, notes: e.target.value }))}
                className="bg-background border-muted min-h-[60px]"
                placeholder="Catatan tambahan (opsional)"
              />
            </div>

            <DialogFooter className="pt-2 gap-2">
              <Button type="button" variant="outline" onClick={() => setAddDialogOpen(false)} className="border-muted hover:bg-muted">
                Batal
              </Button>
              <Button type="submit" disabled={isLoading || slotsLoading || !newBooking.startTime} className="bg-amber-500 hover:bg-amber-600 text-white font-semibold shadow-sm">
                {isLoading ? 'Menyimpan...' : 'Simpan'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Booking Dialog */}
      <Dialog open={editDialogOpen} onOpenChange={setEditDialogOpen}>
        <DialogContent className="max-w-md bg-card border-border">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-foreground">Edit Data Booking</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleEditBooking} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="editName">Nama Pelanggan *</Label>
              <Input
                id="editName"
                value={editFormData.customerName}
                onChange={(e) => setEditFormData(prev => ({ ...prev, customerName: e.target.value }))}
                className="bg-background border-muted"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="editPhone">Nomor Telepon *</Label>
              <Input
                id="editPhone"
                value={editFormData.phone}
                onChange={(e) => setEditFormData(prev => ({ ...prev, phone: e.target.value }))}
                className="bg-background border-muted"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="editEmail">Email (opsional)</Label>
              <Input
                id="editEmail"
                type="email"
                value={editFormData.email}
                onChange={(e) => setEditFormData(prev => ({ ...prev, email: e.target.value }))}
                className="bg-background border-muted"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="editNotes">Catatan (opsional)</Label>
              <Textarea
                id="editNotes"
                value={editFormData.notes}
                onChange={(e) => setEditFormData(prev => ({ ...prev, notes: e.target.value }))}
                className="bg-background border-muted min-h-[60px]"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="editStatus">Status Booking</Label>
              <Select
                value={editFormData.status}
                onValueChange={(val) => setEditFormData(prev => ({ ...prev, status: val as Booking['status'] }))}
              >
                <SelectTrigger className="bg-background border-muted">
                  <SelectValue placeholder="Pilih status..." />
                </SelectTrigger>
                <SelectContent className="bg-card border-border">
                  <SelectItem value="pending" className="hover:bg-muted focus:bg-muted">PENDING</SelectItem>
                  <SelectItem value="approved" className="hover:bg-muted focus:bg-muted">APPROVED</SelectItem>
                  <SelectItem value="confirmed" className="hover:bg-muted focus:bg-muted">CONFIRMED</SelectItem>
                  <SelectItem value="rejected" className="hover:bg-muted focus:bg-muted">REJECTED</SelectItem>
                  <SelectItem value="cancelled" className="hover:bg-muted focus:bg-muted">CANCELLED</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <DialogFooter className="pt-2 gap-2">
              <Button type="button" variant="outline" onClick={() => setEditDialogOpen(false)} className="border-muted hover:bg-muted">
                Batal
              </Button>
              <Button type="submit" disabled={isLoading} className="bg-amber-500 hover:bg-amber-600 text-white font-semibold shadow-sm">
                {isLoading ? 'Menyimpan...' : 'Simpan'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Detail Booking Dialog */}
      <Dialog open={!!detailBooking} onOpenChange={(open) => !open && setDetailBooking(null)}>
        <DialogContent className="max-w-md bg-card border-border">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-foreground flex items-center gap-2">
              <Calendar className="h-5 w-5 text-amber-500" />
              Detail Booking
            </DialogTitle>
          </DialogHeader>
          {detailBooking && (
            <div className="space-y-4 pt-2">
              <div className="grid grid-cols-3 gap-2 py-1.5 border-b border-border/50 text-sm">
                <span className="text-muted-foreground font-medium">Pelanggan</span>
                <span className="col-span-2 text-foreground font-semibold">{detailBooking.customer_name}</span>
              </div>
              <div className="grid grid-cols-3 gap-2 py-1.5 border-b border-border/50 text-sm">
                <span className="text-muted-foreground font-medium">No. Telepon</span>
                <span className="col-span-2 text-foreground font-mono">{detailBooking.phone}</span>
              </div>
              <div className="grid grid-cols-3 gap-2 py-1.5 border-b border-border/50 text-sm">
                <span className="text-muted-foreground font-medium">Email</span>
                <span className="col-span-2 text-foreground">{detailBooking.email || '-'}</span>
              </div>
              <div className="grid grid-cols-3 gap-2 py-1.5 border-b border-border/50 text-sm">
                <span className="text-muted-foreground font-medium">Barber</span>
                <span className="col-span-2 text-foreground font-semibold">{detailBooking.barbers?.name || '-'}</span>
              </div>
              <div className="grid grid-cols-3 gap-2 py-1.5 border-b border-border/50 text-sm">
                <span className="text-muted-foreground font-medium">Tanggal</span>
                <span className="col-span-2 text-foreground">
                  {format(new Date(detailBooking.booking_date + 'T00:00:00'), 'dd MMMM yyyy', { locale: localeId })}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 py-1.5 border-b border-border/50 text-sm">
                <span className="text-muted-foreground font-medium">Waktu / Jam</span>
                <span className="col-span-2 text-foreground font-medium">
                  {detailBooking.start_time.slice(0, 5)} - {detailBooking.end_time.slice(0, 5)}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 py-1.5 border-b border-border/50 text-sm">
                <span className="text-muted-foreground font-medium">Status</span>
                <span className="col-span-2">{getStatusBadge(detailBooking.status)}</span>
              </div>
              <div className="space-y-1.5 pt-2">
                <span className="text-muted-foreground text-sm font-medium">Catatan Lengkap</span>
                <div className="p-3 bg-muted/60 border border-border rounded-lg text-sm text-foreground italic whitespace-pre-wrap min-h-[60px] max-h-40 overflow-y-auto">
                  {detailBooking.notes ? detailBooking.notes : 'Tidak ada catatan'}
                </div>
              </div>
              <DialogFooter className="pt-2">
                <Button onClick={() => setDetailBooking(null)} className="w-full bg-amber-500 hover:bg-amber-600 text-white font-semibold shadow-sm">
                  Tutup
                </Button>
              </DialogFooter>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* WhatsApp Manual Confirmation Dialog */}
      <Dialog open={!!waDialogBooking} onOpenChange={(open) => !open && setWaDialogBooking(null)}>
        <DialogContent className="max-w-md bg-card border-border">
          <DialogHeader>
            <DialogTitle className="text-lg font-bold text-foreground">Konfirmasi via WhatsApp</DialogTitle>
          </DialogHeader>
          {waDialogBooking && (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label>Pratinjau Pesan</Label>
                <Textarea
                  readOnly
                  rows={9}
                  value={waMessage}
                  className="bg-muted text-xs font-mono border-muted resize-none focus-visible:ring-0 focus-visible:ring-offset-0"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <Button
                  variant="outline"
                  onClick={() => {
                    navigator.clipboard.writeText(waMessage);
                    toast.success('Pesan WhatsApp disalin');
                  }}
                  className="border-muted hover:bg-muted text-xs"
                >
                  <Copy className="h-3.5 w-3.5 mr-1.5 text-muted-foreground" />
                  Salin Pesan
                </Button>
                <Button
                  variant="outline"
                  onClick={() => {
                    navigator.clipboard.writeText(waConfirmUrl);
                    toast.success('Link konfirmasi disalin');
                  }}
                  className="border-muted hover:bg-muted text-xs"
                >
                  <LinkIcon className="h-3.5 w-3.5 mr-1.5 text-muted-foreground" />
                  Salin Link
                </Button>
              </div>

              <Button
                onClick={() => {
                  window.open(waUrl, '_blank', 'noopener,noreferrer');
                  setWaDialogBooking(null);
                }}
                className="w-full bg-green-600 hover:bg-green-700 text-white font-semibold flex items-center justify-center gap-2"
              >
                <MessageSquare className="h-4 w-4" />
                Buka WhatsApp
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
