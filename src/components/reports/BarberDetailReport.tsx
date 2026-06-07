import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { User } from "lucide-react";
import { useEffect, useState } from "react";
import { BarberDetailTransaction } from "./BarberDetailTransaction";

interface Barber {
  id: string;
  name: string;
}

interface BarberDetailReportProps {
  dateFrom: string;
  dateTo: string;
}

export function BarberDetailReport({
  dateFrom,
  dateTo,
}: BarberDetailReportProps) {
  const [barbers, setBarbers] = useState<Barber[]>([]);
  const [selectedBarberId, setSelectedBarberId] = useState<string>("");

  useEffect(() => {
    fetchBarbers();
  }, []);

  const fetchBarbers = async () => {
    const { data } = await supabase
      .from("barbers")
      .select("id, name")
      .eq("is_active", true)
      .order("name");

    if (data) {
      setBarbers(data);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <User className="h-5 w-5" />
          Laporan Detail per Barber
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-6">
        <Select value={selectedBarberId} onValueChange={setSelectedBarberId}>
          <SelectTrigger className="w-full md:w-[300px]">
            <SelectValue placeholder="Pilih Barber" />
          </SelectTrigger>
          <SelectContent>
            {barbers.map((barber) => (
              <SelectItem key={barber.id} value={barber.id}>
                {barber.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {selectedBarberId && (
          <BarberDetailTransaction
            dateFrom={dateFrom}
            dateTo={dateTo}
            barberId={selectedBarberId}
          />
        )}
      </CardContent>
    </Card>
  );
}
