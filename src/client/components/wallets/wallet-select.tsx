import { currencies } from "@/client/hooks/currencies";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/client/components/ui/select";
import { Label } from "@/client/components/ui/label";
import { cn } from "@/client/lib/utils";

type WalletSelectProps = {
  wallets: { id: string; name: string; currency: string }[];
  /** A wallet id, "" for nothing picked, or "all" when allLabel is given */
  value: string;
  onSelect: (value: string) => void;
  label?: string;
  /** Adds a first "all wallets" choice, for filters */
  allLabel?: string;
}

export default function WalletSelect({ wallets, value, onSelect, label, allLabel }: WalletSelectProps) {
  const currency = wallets.find((wallet) => wallet.id === value)?.currency;

  return (
    <div className="min-w-0 space-y-1.5">
      {label && <Label>{label}</Label>}
      <div className="flex">
        <Select value={value} onValueChange={onSelect}>
          <SelectTrigger aria-label={label ?? allLabel} className={cn("w-full shadow-none", currency && "rounded-e-none")}>
            <SelectValue placeholder={label ?? allLabel} />
          </SelectTrigger>
          <SelectContent>
            {allLabel && <SelectItem value="all">{allLabel}</SelectItem>}
            {wallets.map((wallet) => (
              <SelectItem key={wallet.id} value={wallet.id}>{wallet.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        {currency && (
          <span className="inline-flex items-center rounded-e border border-s-0 border-input bg-background px-3 text-sm text-muted-foreground">
            {currencies(currency)?.symbol}
          </span>
        )}
      </div>
    </div>
  );
}
