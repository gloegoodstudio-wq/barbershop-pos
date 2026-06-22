import { useState, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { toast } from 'sonner';
import { Loader2, MessageSquare, ShieldAlert } from 'lucide-react';

export default function Settings() {
  const [whatsappEnabled, setWhatsappEnabled] = useState(false);
  const [whatsappAutoReject, setWhatsappAutoReject] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    fetchSettings();
  }, []);

  const fetchSettings = async () => {
    setIsLoading(true);
    try {
      const { data, error } = await supabase
        .from('app_settings')
        .select('*');

      if (error) throw error;

      const settingsMap: Record<string, any> = {};
      (data || []).forEach(item => {
        settingsMap[item.key] = item.value;
      });

      setWhatsappEnabled(settingsMap.whatsapp_enabled === true || settingsMap.whatsapp_enabled === 'true');
      setWhatsappAutoReject(settingsMap.whatsapp_auto_reject === true || settingsMap.whatsapp_auto_reject === 'true');
    } catch (err: any) {
      toast.error('Gagal mengambil pengaturan: ' + err.message);
    } finally {
      setIsLoading(false);
    }
  };

  const handleToggleSetting = async (key: string, value: boolean, setter: (val: boolean) => void) => {
    setIsSaving(true);
    try {
      const { error } = await supabase
        .from('app_settings')
        .upsert({ key, value: String(value) }, { onConflict: 'key' });

      if (error) throw error;
      setter(value);
      toast.success('Pengaturan disimpan');
    } catch (err: any) {
      toast.error('Gagal menyimpan: ' + err.message);
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="h-8 w-8 animate-spin text-amber-500" />
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Pengaturan WhatsApp</h1>
        <p className="text-muted-foreground">
          Konfigurasi konfirmasi booking via WhatsApp dan sistem anti-spam
        </p>
      </div>

      <div className="grid gap-6 max-w-xl">
        <Card className="border-border bg-card/60 backdrop-blur-sm">
          <CardHeader className="flex flex-row items-center gap-4 space-y-0">
            <MessageSquare className="h-5 w-5 text-amber-500" />
            <div className="flex-1">
              <CardTitle className="text-lg">Konfirmasi via WhatsApp</CardTitle>
              <CardDescription>
                Kirim pesan konfirmasi manual via WhatsApp saat menyetujui booking
              </CardDescription>
            </div>
            <Switch
              checked={whatsappEnabled}
              disabled={isSaving}
              onCheckedChange={(checked) => handleToggleSetting('whatsapp_enabled', checked, setWhatsappEnabled)}
            />
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground border-t border-border/50 pt-4">
            Saat aktif, menyetujui booking (approve) akan membuka jendela modal untuk menyalin pesan 
            konfirmasi manual beserta tautan (link) kehadiran, serta mengalihkan ke WhatsApp Web/App.
          </CardContent>
        </Card>

        <Card className="border-border bg-card/60 backdrop-blur-sm">
          <CardHeader className="flex flex-row items-center gap-4 space-y-0">
            <ShieldAlert className="h-5 w-5 text-amber-500" />
            <div className="flex-1">
              <CardTitle className="text-lg">Auto-Reject Nomor Mencurigakan</CardTitle>
              <CardDescription>
                Tolak otomatis booking dengan nomor telepon yang tidak valid atau palsu
              </CardDescription>
            </div>
            <Switch
              checked={whatsappAutoReject}
              disabled={isSaving}
              onCheckedChange={(checked) => handleToggleSetting('whatsapp_auto_reject', checked, setWhatsappAutoReject)}
            />
          </CardHeader>
          <CardContent className="space-y-3 border-t border-border/50 pt-4">
            <p className="text-sm text-muted-foreground">
              Secara otomatis akan menolak (auto-reject) booking dengan nomor WhatsApp yang melanggar aturan berikut:
            </p>
            <ul className="list-disc pl-5 text-xs text-muted-foreground space-y-1">
              <li>Jumlah karakter nomor telepon kurang dari 10 digit atau lebih dari 13 digit.</li>
              <li>Nomor tidak diawali dengan kode negara/operator Indonesia yang valid (<code className="text-amber-500 font-mono">08</code>, <code className="text-amber-500 font-mono">+62 8</code>, <code className="text-amber-500 font-mono">628</code>, dll).</li>
            </ul>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
