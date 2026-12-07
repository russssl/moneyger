import {
  Plus,
  ArrowRightLeft,
  Wallet,
  Minus,
} from "lucide-react"
import { Button } from "@/client/components/ui/button"
import { useTranslation } from "react-i18next"
import EditTransactionModal from "@/client/components/transactions/edit-transaction-modal"
import { useState } from "react";
import { cn } from "@/client/lib/utils";
import EditWalletModal from "@/client/components/wallets/edit-wallet-modal";

export function QuickActions({ className }: { className?: string }) {
  const { t } = useTranslation("quick_actions")
  const [newTransactionModalOpen, setNewTransactionModalOpen] = useState(false);
  const [newWalletModalOpen, setNewWalletModalOpen] = useState(false);
  const [newTransactionType, setNewTransactionType] = useState<"income" | "expense" | "transfer">("income");
  const handleTransactionModalOpen = (type: "income" | "expense" | "transfer") => {
    setNewTransactionType(type);
    setNewTransactionModalOpen(true);
  }

  return (
    <div className={cn("flex flex-wrap gap-2", className)}>
      <Button size="sm" onClick={() => handleTransactionModalOpen("expense")}><Minus className="mr-1.5 h-4 w-4" />{t("add_expense")}</Button>
      <Button size="sm" variant="outline" onClick={() => handleTransactionModalOpen("income")}><Plus className="mr-1.5 h-4 w-4" />{t("add_income")}</Button>
      <Button size="sm" variant="outline" onClick={() => handleTransactionModalOpen("transfer")}><ArrowRightLeft className="mr-1.5 h-4 w-4" />{t("add_transfer")}</Button>
      <Button size="sm" variant="outline" onClick={() => setNewWalletModalOpen(true)}><Wallet className="mr-1.5 h-4 w-4" />{t("add_wallet")}</Button>
      <EditTransactionModal
        key={newTransactionType}
        open={newTransactionModalOpen}
        defaultTab={newTransactionType}
        onSave={() => {
          setNewTransactionModalOpen(false);
        }}
        onOpenChange={setNewTransactionModalOpen}
      />
      <EditWalletModal
        open={newWalletModalOpen}
        onOpenChange={setNewWalletModalOpen}
        onSave={() => {
          setNewWalletModalOpen(false);
        }}
        onDelete={() => {
          setNewWalletModalOpen(false);
        }}
      />
    </div>
  )
}
