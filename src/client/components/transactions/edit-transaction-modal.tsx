import {
  Modal, ModalBody, ModalContent, ModalFooter, ModalHeader, ModalTitle,
} from "@/client/components/common/modal";
import { Button } from "@/client/components/ui/button";
import DescriptionInput from "./description-input";
import { Label } from "@/client/components/ui/label";
import DatePicker from "@/client/components/common/date-picker";
import { useReducer, useEffect, useState } from "react";
import { currencies, type Currency } from "@/client/hooks/currencies";
import TransactionTypeSelect from "./transaction-type-select";
import { useTranslation } from "react-i18next";
import { useFetch, useMutation } from "@/client/hooks/use-api";
import WalletSelect from "@/client/components/wallets/wallet-select";
import { type Wallet as WalletType } from "@/server/db/wallet";
import { type NewTransaction } from "@/server/db/transaction";
import LoadingButton from "@/client/components/common/loading-button";
import { Skeleton } from "@/client/components/ui/skeleton";
import { DateTime } from "luxon";
import CategorySelect from "./category-select";
import RecurringSelect from "./recurring-select";
import { type RecurringItem } from "@/server/db/recurring";
import SplitFields, { splitReady, type SplitLine } from "./split-fields";
import { type TransactionWithCategory } from "@/server/db/transaction";
import { toast } from "sonner";
import { LEDGER_KEYS } from "@/client/lib/ledger";
import { formatMoney } from "@/client/lib/utils";
import AmountInput from "@/client/components/common/amount-input"

type TransactionType = "income" | "expense" | "transfer";

type Overdraft = { code: "overdraft"; balance: number; after: number; currency: string };
const overdraftIn = (error: Error): Overdraft | null => {
  const details = (error as { details?: Partial<Overdraft> }).details;
  return details?.code === "overdraft" ? (details as Overdraft) : null;
};

const LAST_WALLET = "moneyger:last-wallet";

interface EditTransactionModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave?: (transaction: any) => void;
  defaultTab?: TransactionType;
  /** Edit this one instead of adding. Its type and wallets stay as they are. */
  transaction?: TransactionWithCategory;
  /** Values to start a new one with */
  draft?: { description: string; amount?: number; walletId: string; categoryId?: string | null };
}

type State = {
  date?: Date;
  transactionType: TransactionType;
  /** As typed, so "0.50" can be entered */
  amount: string;
  description: string;
  selectedFirstWallet?: string;
  selectedSecondWallet?: string;
  selectedCategory?: string;
  selectedRecurring?: string;
  /** Parts of a split, or null for a single category */
  splits: SplitLine[] | null;
};

type Action =
  | { type: "reset"; payload: State }
  | { type: "set"; field: keyof State; value: any };

const initialState = (defaultTab: TransactionType): State => ({
  date: new Date(),
  transactionType: defaultTab,
  amount: "",
  description: "",
  selectedFirstWallet: undefined,
  selectedSecondWallet: undefined,
  selectedCategory: undefined,
  selectedRecurring: undefined,
  splits: null,
});

const stateOf = (transaction: TransactionWithCategory): State => ({
  date: new Date(transaction.transaction_date ?? Date.now()),
  transactionType: transaction.type as TransactionType,
  amount: String(Number(transaction.amount)),
  description: transaction.description ?? "",
  selectedFirstWallet: transaction.walletId,
  selectedCategory: transaction.categoryId ?? undefined,
  splits: transaction.splits?.length ? transaction.splits.map((s) => ({ categoryId: s.categoryId, amount: s.amount })) : null,
});

function reducer(state: State, action: Action): State {
  switch (action.type) {
  case "reset":
    return action.payload;
  case "set":
    return { ...state, [action.field]: action.value };
  default:
    return state;
  }
}

export default function EditTransactionModal({
  open,
  onOpenChange,
  onSave,
  defaultTab = "expense",
  transaction,
  draft,
}: EditTransactionModalProps) {
  const { t, i18n } = useTranslation("finances");
  const { t: tService } = useTranslation("service");
  const { t: tGeneral } = useTranslation("general");
  const locale = i18n.language;
  const [state, dispatch] = useReducer(reducer, initialState(defaultTab));
  const {
    date,
    transactionType,
    description,
    selectedFirstWallet,
    selectedSecondWallet,
    selectedCategory,
    selectedRecurring,
    splits,
  } = state;
  const amount = Number(state.amount);

  const { data: walletsData, isLoading: isLoadingWallets } = useFetch<WalletType[]>(open ? "/api/wallets" : null, { queryKey: ["wallets", "list"] });
  const createTransaction = useMutation<any, NewTransaction & { confirmOverdraft?: boolean; recurring?: { id: string; date: string } }>("/api/transactions", "POST", {
    invalidates: LEDGER_KEYS,
  });
  const updateTransaction = useMutation<Record<string, unknown>, unknown>(() => `/api/transactions/${transaction?.id}`, "POST", {
    invalidates: LEDGER_KEYS,
  });
  const editing = !!transaction;
  const [overdraft, setOverdraft] = useState<Overdraft | null>(null);

  const sameWallet = selectedFirstWallet && selectedSecondWallet && selectedFirstWallet === selectedSecondWallet;
  // A transfer needs a destination; income and expenses need a category
  const canSave = selectedFirstWallet && date && amount > 0 && !sameWallet &&
    (transactionType === "transfer" ? editing || selectedSecondWallet : splits ? splitReady(amount, splits) : selectedCategory);

  const { data: recurringData } = useFetch<RecurringItem[]>(open ? "/api/recurring" : null, { queryKey: ["recurring"] });
  const attached = recurringData?.find((item) => item.id === transaction?.recurringId);
  const payable = transaction?.recurringId ? [] : (recurringData ?? []).filter((item) => item.type === transactionType);
  const paying = payable.find((item) => item.id === selectedRecurring);

  const wallets = walletsData ?? [];
  const firstWallet = wallets.find((w) => w.id === selectedFirstWallet);
  const secondWallet = wallets.find((w) => w.id === selectedSecondWallet);
  
  const currencyData: Currency | undefined = firstWallet?.currency ? currencies(firstWallet.currency) : undefined;
  const toCurrencyCode = secondWallet?.currency;
  const fromCurrencyCode = firstWallet?.currency;
  
  const shouldFetchExchangeRate = open && !editing && transactionType === "transfer" && fromCurrencyCode && toCurrencyCode && fromCurrencyCode !== toCurrencyCode;
  const { data: exchangeRateData } = useFetch<{ rate: number; timestamp: number; isStale: boolean }>(shouldFetchExchangeRate ? `/api/wallets/exchange-rate?from=${fromCurrencyCode}&to=${toCurrencyCode}` : null);
  const { rate, timestamp, isStale } = exchangeRateData ?? { rate: 1, timestamp: 0, isStale: false };
  useEffect(() => {
    const blank = initialState(defaultTab);
    dispatch({
      type: "reset",
      payload: open && transaction ? stateOf(transaction) : draft ? { ...blank, description: draft.description, amount: draft.amount === undefined ? "" : String(draft.amount), selectedFirstWallet: draft.walletId, selectedCategory: draft.categoryId ?? undefined } : blank,
    });
  }, [open, defaultTab, transaction, draft?.description, draft?.amount, draft?.walletId, draft?.categoryId]);

  useEffect(() => { setOverdraft(null); }, [open, state.amount, date, selectedFirstWallet, transactionType]);

  // Most entries go to the same wallet as the one before
  useEffect(() => {
    if (!open || transaction || selectedFirstWallet || !walletsData?.length) return;
    const last = localStorage.getItem(LAST_WALLET);
    const wallet = walletsData.find((w) => w.id === last) ?? (walletsData.length === 1 ? walletsData[0] : undefined);
    if (wallet) dispatch({ type: "set", field: "selectedFirstWallet", value: wallet.id });
  }, [open, transaction, selectedFirstWallet, walletsData]);

  const addTransaction = (confirmOverdraft = false) => {
    if (!selectedFirstWallet || !date) return;

    const parts = transactionType !== "transfer" && splits ? splits.map((s) => ({ categoryId: s.categoryId, amount: Number(s.amount) })) : undefined;
    const category = transactionType === "transfer" || parts ? undefined : selectedCategory;

    if (transaction) {
      // The picker gives a day only, so the time of day is kept
      const original = new Date(transaction.transaction_date ?? Date.now());
      const moved = new Date(date);
      moved.setHours(original.getHours(), original.getMinutes(), original.getSeconds(), original.getMilliseconds());
      updateTransaction.mutate(
        { amount, transaction_date: moved, description, categoryId: category, splits: parts, recurring: paying && { id: paying.id, date: paying.nextDate } },
        {
          onSuccess: () => onOpenChange(false),
          onError: (error) => toast.error(error.message),
        }
      );
      return;
    }

    createTransaction.mutate(
      {
        walletId: selectedFirstWallet,
        toWalletId: transactionType === "transfer" ? selectedSecondWallet : undefined,
        amount,
        transaction_date: date,
        description,
        categoryId: category,
        splits: parts,
        type: transactionType,
        recurring: paying && { id: paying.id, date: paying.nextDate },
        confirmOverdraft: confirmOverdraft || undefined,
      },
      {
        onSuccess: (result) => {
          localStorage.setItem(LAST_WALLET, selectedFirstWallet);
          onSave?.(result);
          onOpenChange(false);
        },
        onError: (error) => {
          const warning = overdraftIn(error);
          if (warning) setOverdraft(warning);
          else toast.error(error.message);
        },
      }
    );
  };

  const setTransactionType = (value: TransactionType) => {
    dispatch({ type: "set", field: "transactionType", value });
    dispatch({ type: "set", field: "selectedCategory", value: undefined });
    dispatch({ type: "set", field: "splits", value: null });
    dispatch({ type: "set", field: "selectedRecurring", value: undefined });
  };

  const pickRecurring = (item?: RecurringItem) => {
    const filled = (from?: RecurringItem) => ({
      amount: from && (from.estimate ?? Number(from.amount)).toFixed(2),
      description: from?.description,
      selectedCategory: from?.categoryId ?? undefined,
      selectedFirstWallet: from?.walletId,
      selectedSecondWallet: from?.toWalletId ?? undefined,
    });
    const before = filled(paying);
    const next = filled(item);
    dispatch({ type: "set", field: "selectedRecurring", value: item?.id });
    if (!item) return;
    if (!state.amount || Number(state.amount) === Number(before.amount)) dispatch({ type: "set", field: "amount", value: next.amount });
    if (!description || description === before.description) dispatch({ type: "set", field: "description", value: next.description });
    if (!splits && (!selectedCategory || selectedCategory === before.selectedCategory)) dispatch({ type: "set", field: "selectedCategory", value: next.selectedCategory });
    if (editing) return;
    dispatch({ type: "set", field: "selectedFirstWallet", value: next.selectedFirstWallet });
    dispatch({ type: "set", field: "selectedSecondWallet", value: next.selectedSecondWallet });
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    if (event.defaultPrevented || target.closest("[role=listbox], [data-radix-popper-content-wrapper]")) return;

    const keyToType: Record<string, TransactionType> = {
      e: "expense",
      i: "income",
      t: "transfer",
    };

    // Enter in a text field saves; on buttons and pickers it keeps its usual meaning
    if (event.key === "Enter" && target.tagName === "INPUT") {
      event.preventDefault();
      if (canSave && !createTransaction.isPending && !updateTransaction.isPending) addTransaction(!!overdraft);
      return;
    }

    const pressedKey = event.key.toLowerCase();
    // Only trigger if the event target is not an input, textarea, or contenteditable element
    const isInputLike =
      target.role === "combobox" ||
      target.tagName === "INPUT" ||
      target.tagName === "TEXTAREA" ||
      target.isContentEditable;

    if (!editing && !isInputLike && !event.ctrlKey && !event.metaKey && !event.altKey && keyToType[pressedKey]) {
      setTransactionType(keyToType[pressedKey]);
    }
  };

  return (
    <Modal open={open} onOpenChange={onOpenChange}>
      <ModalContent onKeyDown={handleKeyDown}>
        <ModalHeader>
          <ModalTitle>{t(editing ? "edit_transaction" : "add_transaction")}</ModalTitle>
        </ModalHeader>
        <ModalBody>
          <div className="grid gap-3 w-full min-w-0">
            {!open ? null : (
              isLoadingWallets ? (
                <div className="grid gap-3 w-full min-w-0">
                  <Skeleton className="h-10 w-full" />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 w-full min-w-0">
                    <div className="min-w-0 space-y-2">
                      <Skeleton className="h-4 w-16" />
                      <Skeleton className="h-10 w-full" />
                    </div>
                    <div className="min-w-0 space-y-2">
                      <Skeleton className="h-4 w-16" />
                      <Skeleton className="h-10 w-full" />
                    </div>
                  </div>
                  <div className="min-w-0 space-y-2">
                    <Skeleton className="h-4 w-24" />
                    <Skeleton className="h-10 w-full" />
                  </div>
                  <div className="min-w-0 space-y-2">
                    <Skeleton className="h-4 w-32" />
                    <Skeleton className="h-10 w-full" />
                  </div>
                  <div className="min-w-0 space-y-2">
                    <Skeleton className="h-4 w-24" />
                    <Skeleton className="h-10 w-full" />
                  </div>
                  <div className="min-w-0 space-y-2">
                    <Skeleton className="h-4 w-20" />
                    <Skeleton className="h-20 w-full" />
                  </div>
                </div>
              ) : wallets.length === 0 ? (
                <div className="border-l-2 border-destructive py-1 pl-3 text-sm">{t("no_wallet_warning")}</div>
              ) : (
                <>
                  {!editing && (
                    <TransactionTypeSelect
                      value={transactionType}
                      setValue={setTransactionType}
                    />
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 w-full min-w-0">
                    <div className="min-w-0">
                      <Label>{tGeneral("amount")}</Label>
                      <AmountInput
                        value={state.amount}
                        onValueChange={(value) => dispatch({ type: "set", field: "amount", value })}
                        autoFocus={!editing}
                        addon={currencyData?.symbol}
                        currency={firstWallet?.currency}
                        placeholder={tGeneral("enter_amount")}
                      />
                    </div>
                    <div className="min-w-0">
                      <Label>{tGeneral("date")}</Label>
                      <DatePicker
                        value={date}
                        onChange={(value) => value && dispatch({ type: "set", field: "date", value })}
                        placeholder={tGeneral("select_date")}
                      />
                    </div>
                  </div>
                  {editing ? (
                    <p className="text-sm text-muted-foreground">
                      {transaction.transfers?.[0]?.toWallet?.name ? `${transaction.wallet.name} → ${transaction.transfers[0].toWallet.name}` : transaction.wallet.name}
                    </p>
                  ) : <WalletSelect
                    wallets={wallets}
                    value={selectedFirstWallet ?? ""}
                    label={transactionType === "transfer" ? tGeneral("from_wallet") : tGeneral("wallet")}
                    onSelect={(value) => dispatch({ type: "set", field: "selectedFirstWallet", value })}
                  />}
                  {transactionType === "transfer" && selectedFirstWallet && selectedSecondWallet && rate !== 1 && (
                    <div className="border-l-2 border-foreground py-1 pl-3 font-mono text-sm">
                      <p>
                        {`1 ${fromCurrencyCode} = ${Number(rate.toPrecision(6))} ${toCurrencyCode}`}
                      </p>
                      {amount > 0 && (
                        <p>
                          {t("you_will_receive")}: {(amount * rate).toFixed(2)} {toCurrencyCode}
                        </p>
                      )}
                      {isStale && timestamp && (
                        <p className="mt-1 text-xs text-muted-foreground">
                          {t("last_updated")}: {DateTime.fromMillis(timestamp).setLocale(locale).toFormat("LLL dd, y 'at' HH:mm")}
                        </p>
                      )}
                    </div>
                  )}

                  {transactionType === "transfer" && !editing && (
                    <WalletSelect
                      wallets={wallets}
                      value={selectedSecondWallet ?? ""}
                      label={tGeneral("to_wallet")}
                      onSelect={(value) => dispatch({ type: "set", field: "selectedSecondWallet", value })}
                    />
                  )}

                  {sameWallet && transactionType === "transfer" && (
                    <div className="border-l-2 border-amber-500 py-1 pl-3 text-sm">
                      {t("same_wallet_warning")}
                    </div>
                  )}
                  {overdraft && (
                    <div className="border-l-2 border-negative py-1 pl-3 text-sm" role="alert">
                      {t("overdraft_warning", { wallet: firstWallet?.name ?? "", after: formatMoney(overdraft.after, overdraft.currency), balance: formatMoney(overdraft.balance, overdraft.currency) })}
                    </div>
                  )}
                  <div className="min-w-0">
                    <Label>{tGeneral("description")}</Label>
                    <DescriptionInput
                      type={transactionType}
                      suggest={!editing && transactionType !== "transfer"}
                      placeholder={tGeneral("enter_description")}
                      value={description}
                      onChange={(value) => dispatch({ type: "set", field: "description", value })}
                      onPick={(picked) => {
                        dispatch({ type: "set", field: "description", value: picked.description });
                        if (wallets.some((w) => w.id === picked.walletId)) dispatch({ type: "set", field: "selectedFirstWallet", value: picked.walletId });
                        if (picked.categoryId && !splits) dispatch({ type: "set", field: "selectedCategory", value: picked.categoryId });
                      }}
                    />
                  </div>
                  {transactionType !== "transfer" && (splits ? (
                    <SplitFields
                      type={transactionType}
                      total={amount}
                      lines={splits}
                      onChange={(value) => dispatch({ type: "set", field: "splits", value })}
                      onCancel={() => dispatch({ type: "set", field: "splits", value: null })}
                    />
                  ) : (
                    <div>
                      <CategorySelect
                        transactionType={transactionType}
                        selectedCategory={selectedCategory}
                        onCategoryChange={(categoryId) => dispatch({ type: "set", field: "selectedCategory", value: categoryId })}
                      />
                      <Button
                        type="button" variant="ghost" size="sm" className="mt-1 h-auto px-0 py-1 text-xs"
                        onClick={() => dispatch({ type: "set", field: "splits", value: [{ categoryId: selectedCategory ?? "", amount: "" }, { categoryId: "", amount: "" }] })}
                      >
                        {t("split_categories")}
                      </Button>
                    </div>
                  ))}
                  {payable.length > 0 && <RecurringSelect items={payable} value={selectedRecurring} onSelect={pickRecurring} />}
                  {attached && <p className="text-sm text-muted-foreground">{t("pays_recurring_attached", { name: attached.description })}</p>}
                </>
              )
            )}
          </div>
        </ModalBody>
        <ModalFooter className="flex flex-row justify-between items-center gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)} className="flex-1 sm:flex-initial">
            {tService("cancel")}
          </Button>
          {wallets.length > 0 && (
            <LoadingButton 
              onClick={() => addTransaction(!!overdraft)}
              disabled={!canSave} 
              loading={createTransaction.isPending || updateTransaction.isPending} 
              className="flex-1 sm:flex-initial sm:min-w-28"
            >
              {overdraft ? t("save_anyway") : tService("save")}
            </LoadingButton>
          )}
        </ModalFooter>
      </ModalContent>
    </Modal>
  );
}
