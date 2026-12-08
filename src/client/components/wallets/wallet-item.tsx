import { cn } from "@/client/lib/utils";
import { type Wallet } from "@/server/db/wallet";
import { Progress } from "@/client/components/ui/progress";
import { ChevronRight, Target } from "lucide-react";
import { Icon } from "@/client/components/ui/icon-picker";
import { useTranslation } from "react-i18next";
import { Link } from "@tanstack/react-router";
import { useWalletColors } from "@/client/hooks/use-wallet-colors";

interface WalletItemProps {
  wallet: Wallet;
  onClick: (id: string) => void;
  iconSize?: string;
  textSizes?: {
    walletName: string;
    walletCurrency: string;
    balance: string;
  };
  layout?: "list" | "grid" | "compact";
  showProgressDetails?: boolean;
  className?: string;
  showDetails?: boolean;
}

export default function WalletItem({
  wallet,
  onClick,
  textSizes = {
    walletName: "text-sm",
    walletCurrency: "text-xs",
    balance: "text-sm",
  },
  layout = "list",
  showProgressDetails = false,
  className,
  showDetails = true,
}: WalletItemProps) {
  const { t } = useTranslation("finances");
  const color = useWalletColors();
  const isSavingAccount = wallet.isSavingAccount ?? false;
  const goal = Number(wallet.savingAccountGoal ?? 0);
  const balance = Number(wallet.balance);
  const isGoalReached = goal > 0 && balance >= goal;
  const remaining = goal > 0 ? Math.max(goal - balance, 0) : 0;
  const progress = goal > 0 ? Math.min((balance / goal) * 100, 100) : 0;

  const isGrid = layout === "grid";
  const isCompact = layout === "compact";

  return (
    <div
      onClick={() => onClick(wallet.id)}
      style={{ borderLeft: `4px solid ${color(wallet.id)}` }}
      className={cn(
        "flex flex-col",
        "rounded-lg border",
        isCompact ? "p-2.5 sm:p-3" : "p-3",
        "hover:bg-muted/60",
        "active:bg-muted",
        "cursor-pointer",
        !isCompact && "mb-1",
        "transition-colors",
        "touch-manipulation",
        isGoalReached && isGrid && "border-positive",
        className
      )}
    >
      <div className={cn(
        "flex items-center justify-between w-full",
        isGrid && "flex-col gap-2 mb-2",
        !isGrid && !isCompact && "mb-2"
      )}>
        <div className={cn(
          "flex items-center gap-2",
          isGrid && "flex-col text-center",
          isCompact && "gap-2"
        )}>
          {wallet.iconName && <Icon name={wallet.iconName} className="h-4 w-4 shrink-0 text-muted-foreground" />}
          <div className={cn(
            "flex flex-col",
            isGrid && "items-center"
          )}>
            <div className={cn(
              "flex items-center gap-1.5",
              isGrid && "justify-center"
            )}>
              <span className={cn(
                isGrid ? "font-medium text-sm" : textSizes.walletName,
                "font-medium"
              )}>
                {wallet.name ?? "Unnamed Wallet"}
              </span>
              {isSavingAccount && (
                <Target className={cn(
                  isGrid ? "h-3.5 w-3.5" : "h-3 w-3",
                  "text-primary"
                )} />
              )}
            </div>
            <span className={cn(
              isGrid ? "text-xs" : textSizes.walletCurrency,
              "text-muted-foreground"
            )}>
              {wallet.currency}
            </span>
          </div>
        </div>
        <div className={cn(
          "flex flex-col",
          isGrid ? "items-center" : "items-end",
          isCompact && "gap-0.5"
        )}>
          <div className={cn("flex items-center gap-1", isGrid && "flex-col")}>
            <span className={cn(
              isGrid ? "font-semibold text-base" : textSizes.balance,
              "font-medium"
            )}>
              {Number(wallet.balance).toLocaleString("en-US", {
                style: "currency",
                currency: wallet.currency
              })}
            </span>
            {showDetails && (
              <Link to="/transactions" search={{ walletId: wallet.id }} onClick={(e) => e.stopPropagation()} title={t("show_details")} aria-label={t("show_details")} className="flex items-center justify-center rounded p-1.5 text-muted-foreground hover:text-foreground hover:bg-muted touch-manipulation">
                <ChevronRight className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
              </Link>
            )}
          </div>
          {isSavingAccount && goal > 0 && (
            <span className={cn(
              isGrid ? "text-xs" : "text-[10px]",
              "text-muted-foreground"
            )}>
              {isGrid ? (
                <>
                  {t("goal")}: {goal.toLocaleString("en-US", {
                    style: "currency",
                    currency: wallet.currency
                  })}
                </>
              ) : (
                goal.toLocaleString("en-US", {
                  style: "currency",
                  currency: wallet.currency
                })
              )}
            </span>
          )}
        </div>
      </div>
      {isSavingAccount && goal > 0 && (
        <div className={cn(
          "space-y-1.5",
          isGrid && "space-y-1.5",
          isCompact && "mt-1"
        )}>
          <Progress 
            style={{ "--wallet": color(wallet.id) } as React.CSSProperties}
            value={balance} 
            max={goal}
            className={cn(
              isGrid ? "h-1.5" : "h-1",
              "[&>div]:bg-[var(--wallet)]",
              isGoalReached && "bg-muted [&>div]:bg-positive"
            )}
          />
          {showProgressDetails && (
            <div className={cn(
              "flex items-center justify-between",
              isGrid ? "text-xs" : "text-xs"
            )}>
              <span className={cn(
                "text-muted-foreground",
                isGoalReached && "text-positive font-medium"
              )}>
                {progress.toFixed(1)}% {t("complete")}
              </span>
              <div className="flex items-center gap-2">
                {isGoalReached ? (
                  <span className="text-positive font-medium text-xs">
                    {t("goal_reached")}!
                  </span>
                ) : (
                  <span className="text-xs text-muted-foreground">
                    {t("remaining")}: {remaining.toLocaleString("en-US", {
                      style: "currency",
                      currency: wallet.currency
                    })}
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

