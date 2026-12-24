import { WALLET_COLORS } from "@/walletColors";
import { Trash } from "lucide-react";
import { useReducer, useState, useEffect, useMemo } from "react";
import {
  Modal,
  ModalBody,
  ModalContent,
  ModalHeader,
  ModalTitle,
} from "@/client/components/common/modal";
import { Button } from "@/client/components/ui/button";
import { Input } from "@/client/components/ui/input";
import { Label } from "@/client/components/ui/label";
import { Switch } from "@/client/components/ui/switch";
import CurrencySelect from "@/client/components/common/currency-select";
import { Skeleton } from "@/client/components/ui/skeleton";
import { useConfirmDelete } from "@/client/components/common/confirm-delete";
import { useFetch, useMutation } from "@/client/hooks/use-api";
import { toast } from "sonner";
import { LEDGER_KEYS } from "@/client/lib/ledger";
import { type NewWallet, type Wallet } from "@/server/db/wallet";
import LoadingButton from "@/client/components/common/loading-button";
import { useTranslation } from "react-i18next";
import { ErrorAlert } from "@/client/components/common/error-alert";
import { currencies } from "@/client/hooks/currencies";
import { IconPicker, type IconName } from "@/client/components/ui/icon-picker";
import AmountInput from "@/client/components/common/amount-input"

interface EditWalletModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: () => void;
  id?: string;
  onDelete?: (id: string) => void;
  defaultIsSavingAccount?: boolean;
}

type WalletFormState = {
  walletName: string;
  currency: string;
  balance: number | null;
  isSavingAccount: boolean;
  savingAccountGoal: number | null;
  iconName: IconName | undefined;
  color: string | undefined;
};

type WalletFormAction =
  | { type: "SET_WALLET_NAME"; payload: string }
  | { type: "SET_CURRENCY"; payload: string }
  | { type: "SET_BALANCE"; payload: number | null }
  | { type: "SET_IS_SAVING_ACCOUNT"; payload: boolean }
  | { type: "SET_SAVING_ACCOUNT_GOAL"; payload: number | null }
  | { type: "SET_ICON_NAME"; payload: IconName | undefined }
  | { type: "SET_COLOR"; payload: string }
  | { type: "RESET"; payload: WalletFormState };

const initialState: WalletFormState = {
  walletName: "",
  currency: "",
  balance: null,
  isSavingAccount: false,
  savingAccountGoal: null,
  iconName: undefined,
  color: undefined,
};

function walletFormReducer(
  state: WalletFormState,
  action: WalletFormAction,
): WalletFormState {
  switch (action.type) {
  case "SET_WALLET_NAME":
    return { ...state, walletName: action.payload };
  case "SET_COLOR":
    return { ...state, color: action.payload };
  case "SET_CURRENCY":
    return { ...state, currency: action.payload };
  case "SET_BALANCE":
    return { ...state, balance: action.payload };
  case "SET_IS_SAVING_ACCOUNT":
    return { ...state, isSavingAccount: action.payload };
  case "SET_SAVING_ACCOUNT_GOAL":
    return { ...state, savingAccountGoal: action.payload };
  case "SET_ICON_NAME":
    return { ...state, iconName: action.payload };
  case "RESET":
    return { ...action.payload };
  default:
    return state;
  }
}

export default function EditWalletModal({
  open,
  onOpenChange,
  onSave,
  onDelete,
  id,
  defaultIsSavingAccount = false,
}: EditWalletModalProps) {
  // Create mutations for wallet operations
  const { t } = useTranslation("finances");
  const createWallet = useMutation<any, NewWallet>("/api/wallets", "POST", {
    invalidates: LEDGER_KEYS,
  });
  const updateWallet = useMutation<any, Wallet>(`/api/wallets/${id}`, "POST", {
    invalidates: LEDGER_KEYS,
  });
  const {
    mutateAsync: deleteWallet,
    error: deleteError,
    isPending: deletionIsPending,
  } = useMutation<{id: string}, void>(
    (data) => `/api/wallets/${data.id}`,
    "DELETE",
    {
      invalidates: LEDGER_KEYS,
    }
  );
  const [state, dispatch] = useReducer(walletFormReducer, initialState);
  const [isInitialized, setIsInitialized] = useState(false);

  const { data: walletData } = useFetch<Wallet>(
    id ? `/api/wallets/${id}` : null,
    { queryKey: ["wallets", id] },
  );
  useEffect(() => {
    if (open) {
      if (id && walletData) {
        dispatch({
          type: "RESET",
          payload: {
            walletName: walletData.name,
            currency: walletData.currency,
            balance: walletData.balance != null ? Number(walletData.balance) : null,
            isSavingAccount: walletData.isSavingAccount ?? false,
            savingAccountGoal: walletData.savingAccountGoal != null ? Number(walletData.savingAccountGoal) : null,
            iconName: walletData.iconName as IconName | undefined,
            color: walletData.color ?? undefined,
          },
        });
        setIsInitialized(true);
      } else if (id && !walletData) {
        // edit mode but data not yet loaded
        setIsInitialized(false);
      } else if (!id) {
        // Reset to initial state when creating a new wallet
        dispatch({
          type: "RESET",
          payload: {
            walletName: "",
            currency: "",
            balance: null,
            isSavingAccount: defaultIsSavingAccount,
            savingAccountGoal: null,
            iconName: undefined,
            color: undefined,
          },
        });
        setIsInitialized(true);
      }
    }
    // Only run when modal is opened, id changes, or walletData changes
  }, [open, id, walletData, defaultIsSavingAccount]);

  const canSave = useMemo(() => {
    const hasValidName = state.walletName.trim().length > 0;
    const hasValidCurrency = state.currency.length > 0;
    return hasValidName && hasValidCurrency;
  }, [state.walletName, state.currency]);

  const { ask, dialog: confirmDialog } = useConfirmDelete();
  const handleDeleteWallet = (walletId: string) => ask({
    title: t("delete_wallet"),
    description: state.walletName,
    onConfirm: async () => {
      await deleteWallet({ id: walletId });
      onDelete?.(walletId);
      onOpenChange(false);
    },
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!canSave) {
      return;
    }

    const payload = {
      name: state.walletName,
      currency: state.currency,
      isSavingAccount: state.isSavingAccount,
      savingAccountGoal: state.savingAccountGoal ?? 0,
      iconName: state.iconName ?? undefined,
      color: state.color,
      ...(id ? {} : { balance: state.balance ?? undefined }),
    };

    try {
      if (id) {
        const mutation = updateWallet.mutateAsync({ ...payload, id });
        toast.promise(mutation, {
          loading: t("updating_wallet"),
          success: t("wallet_updated_successfully"),
          error: (error) =>
            error instanceof Error
              ? error.message
              : t("failed_to_update_wallet"),
        });
        await mutation;
      } else {
        const mutation = createWallet.mutateAsync({ ...payload, balance: state.balance ?? 0 });
        toast.promise(mutation, {
          loading: t("creating_wallet"),
          success: t("wallet_created_successfully"),
          error: (error) =>
            error instanceof Error
              ? error.message
              : t("failed_to_create_wallet"),
        });
        await mutation;
      }
      onSave();
      onOpenChange(false);
    } catch (error) {
      // Error is already handled by toast.promise
      console.error("Error saving wallet:", error);
    }
  };

  return (
    <Modal open={open} onOpenChange={onOpenChange}>
      <ModalContent>
        <ModalHeader>
          <ModalTitle>{id ? t("edit_wallet") : t("create_wallet")}</ModalTitle>
        </ModalHeader>
        <ModalBody>
          {!isInitialized ? (
            <form className="flex flex-col gap-4 pb-2">
              <div className="flex flex-col gap-2">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-10 w-full" />
              </div>
              <div className="flex flex-col gap-2">
                <Skeleton className="h-4 w-20" />
                <Skeleton className="h-10 w-full" />
              </div>
              <div className="flex flex-col gap-2">
                <Skeleton className="h-4 w-16" />
                <Skeleton className="h-10 w-full" />
              </div>
              <div className="flex flex-col gap-2">
                <Skeleton className="h-4 w-32" />
                <Skeleton className="h-10 w-full" />
              </div>
              <div className="flex flex-col gap-2">
                <Skeleton className="h-4 w-28" />
                <div className="flex items-center justify-between">
                  <Skeleton className="h-4 w-48" />
                  <Skeleton className="h-6 w-11 rounded" />
                </div>
              </div>
              <Skeleton className="h-10 w-full sm:w-auto sm:min-w-28 sm:self-end mt-4" />
            </form>
          ) : (
            <form onSubmit={handleSubmit} className="flex flex-col gap-4 pb-2">
              <div className="flex flex-col gap-2">
                {deleteError && (
                  <ErrorAlert
                    error={
                      deleteError instanceof Error
                        ? deleteError.message
                        : typeof deleteError === "string"
                          ? deleteError
                          : "Unknown error occurred"
                    }
                  />
                )}
                <Label htmlFor="wallet-name">{t("wallet_name")}</Label>
                <Input
                  id="wallet-name"
                  placeholder={t("wallet_name")}
                  value={state.walletName}
                  onChange={(e) =>
                    dispatch({ type: "SET_WALLET_NAME", payload: e.target.value })
                  }
                  required
                  className="w-full"
                />
              </div>
              <div className="flex flex-col gap-2">
                <CurrencySelect
                  selectedCurrency={state.currency}
                  setSelectedCurrency={(currency) =>
                    dispatch({ type: "SET_CURRENCY", payload: currency ?? "" })
                  }
                />
              </div>
              <div className="flex flex-col gap-2">
                <Label>{t("wallet_icon")}</Label>
                <IconPicker
                  value={state.iconName}
                  onValueChange={(icon) =>
                    dispatch({ type: "SET_ICON_NAME", payload: icon })
                  }
                  triggerPlaceholder={t("select_icon")}
                  modal={true}
                />
              </div>
              <div className="space-y-2">
                <Label>{t("wallet_color")}</Label>
                <div className="flex flex-wrap gap-2">
                  {WALLET_COLORS.map((option) => (
                    <button
                      key={option}
                      type="button"
                      aria-label={option}
                      aria-pressed={state.color === option}
                      onClick={() => dispatch({ type: "SET_COLOR", payload: option })}
                      className={`h-8 w-8 ${state.color === option ? "ring-2 ring-foreground ring-offset-2 ring-offset-background" : ""}`}
                      style={{ backgroundColor: option }}
                    />
                  ))}
                </div>
              </div>
              {!id && (
                <div className="flex flex-col gap-2">
                  <Label htmlFor="initial-balance">
                    {t("wallet_initial_balance")}
                  </Label>
                  <AmountInput
                    id="initial-balance"
                    placeholder={t("wallet_initial_balance")}
                    allowNegative
                    currency={state.currency}
                    value={state.balance}
                    onValueChange={(value) => dispatch({ type: "SET_BALANCE", payload: Number.isNaN(parseFloat(value)) ? null : parseFloat(value) })}
                    className="w-full"
                  />
                </div>
              )}
              <div className="flex flex-col gap-2">
                <Label htmlFor="saving-account">{t("saving_account")}</Label>
                <div className="flex items-center justify-between">
                  <span
                    className="text-sm text-muted-foreground cursor-pointer"
                    onClick={() =>
                      dispatch({
                        type: "SET_IS_SAVING_ACCOUNT",
                        payload: !state.isSavingAccount,
                      })
                    }
                  >
                    {t("saving_account_description")}
                  </span>
                  <Switch
                    id="saving-account"
                    checked={state.isSavingAccount}
                    onCheckedChange={(checked) =>
                      dispatch({
                        type: "SET_IS_SAVING_ACCOUNT",
                        payload: checked,
                      })
                    }
                  />
                </div>
                {state.isSavingAccount && (
                  <div className="flex flex-col gap-2 pt-1">
                    <Label htmlFor="saving-account-goal">
                      {t("saving_account_goal")}
                    </Label>
                    <AmountInput
                      value={state.savingAccountGoal}
                      onValueChange={(value) => {
                        const numValue = value === "" ? null : parseFloat(value);
                        dispatch({
                          type: "SET_SAVING_ACCOUNT_GOAL",
                          payload: numValue !== null && !isNaN(numValue) ? numValue : null,
                        });
                      }}
                      addon={currencies(state.currency)?.symbol}
                      currency={state.currency}
                      placeholder={t("saving_account_goal_placeholder")}
                      className="w-full"
                    />
                  </div>
                )}
              </div>

              {id ? (
                <div className="mt-4 flex flex-row items-center justify-between gap-3">
                  {onDelete && (
                    <Button type="button" variant="destructive" onClick={() => handleDeleteWallet(id)} disabled={deletionIsPending}>
                      <Trash className="h-4 w-4" />
                    </Button>
                  )}
                  <Button
                    type="submit"
                    disabled={!canSave || updateWallet.isPending}
                    className="ml-auto sm:min-w-28"
                  >
                    Update
                  </Button>
                </div>
              ) : (
                <LoadingButton
                  type="submit"
                  loading={createWallet.isPending}
                  disabled={!canSave || createWallet.isPending}
                  className="mt-4 w-full sm:w-auto sm:min-w-28 sm:self-end"
                >
                  Create
                </LoadingButton>
              )}
            </form>
          )}
        </ModalBody>
      </ModalContent>
      {confirmDialog}
    </Modal>
  );
}
