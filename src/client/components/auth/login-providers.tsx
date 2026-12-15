import { useState, useEffect } from "react";
import { Switch } from "@/client/components/ui/switch";
import { Input } from "@/client/components/ui/input";
import { Label } from "@/client/components/ui/label";
import { ErrorAlert } from "@/client/components/common/error-alert";
import LoadingButton from "@/client/components/common/loading-button";
import { useNavigate } from "@tanstack/react-router";
import { Eye, EyeOff, Key, Shield } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import { type SocialProvider, signIn, getLastUsedLoginMethod, sendVerificationEmail } from "@/client/hooks/use-session";
import { authClient } from "@/client/hooks/auth-client";
import { Button } from "@/client/components/ui/button";
import { Link } from "@tanstack/react-router";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/client/components/ui/input-otp";

const passwordButtonStyle = "absolute inset-y-0 end-0 flex h-full w-9 items-center justify-center rounded-e-lg text-muted-foreground/60 outline-offset-2 transition-colors hover:text-foreground focus:z-10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring/70 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50";

function ProviderButton({ provider, onClick, last, t }: { provider: SocialProvider, onClick: () => void, last: boolean, t: (key: string) => string }) {
  return (
    <Button type="button" onClick={onClick} variant="outline"
      className="w-full h-10 text-sm flex items-center justify-center hover:bg-accent/50 transition-colors group relative overflow-hidden">
      <div className="flex items-center gap-2.5">
        <span className="flex h-4 w-4 items-center justify-center text-muted-foreground [&_svg]:h-4 [&_svg]:w-4">
          {provider.icon}
        </span>
        <span className="font-medium">{provider.name}</span>
      </div>
      {last && (
        <span className="absolute right-3 flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded bg-accent" aria-hidden="true" />
          <span className="text-xs font-medium text-accent">{t("last_used")}</span>
        </span>
      )}
    </Button>
  );
}

function PasskeyButton({ onClick, t }: { onClick: () => void, t: (key: string) => string }) {
  return (
    <Button variant="outline" onClick={onClick} className="w-full h-10 text-sm flex items-center justify-center hover:bg-accent/50 transition-colors group relative overflow-hidden">
      <span className="flex items-center gap-2.5">
        <Key size={16} className="text-muted-foreground" />
        <span className="font-medium">{t("passkey")}</span>
      </span>
    </Button>
  );
}
export default function LoginProviders({ providers }: { providers: SocialProvider[] }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [isVisible, setIsVisible] = useState<boolean>(false);
  const [lastLoginMethod, setLastLoginMethod] = useState<string | null>(null);
  const [requiresTwoFactor, setRequiresTwoFactor] = useState(false);
  const [twoFactorCode, setTwoFactorCode] = useState("");
  const [twoFactorLoading, setTwoFactorLoading] = useState(false);
  const [useBackupCode, setUseBackupCode] = useState(false);
  const [trustDevice, setTrustDevice] = useState(false);
  const [emailNotVerified, setEmailNotVerified] = useState(false);
  const [resendLoading, setResendLoading] = useState(false);
  const [resendSuccess, setResendSuccess] = useState(false);

  const queryClient = useQueryClient();
  const { t } = useTranslation("register_login");
  const navigate = useNavigate();

  // The session is put in the cache here: the dashboard would otherwise read the "not logged in" answer saved before signing in and send you back
  async function finishLogin() {
    const { data: session } = await authClient.getSession({ query: { disableCookieCache: true } });
    if (!session) {
      setError(t("session_not_saved"));
      return;
    }
    queryClient.setQueryData(["session"], session);
    void navigate({ to: "/dashboard" });
  }

  useEffect(() => {
    // Only get the last login method on the client side to avoid hydration issues
    const lastMethod = getLastUsedLoginMethod();
    setLastLoginMethod(lastMethod);
  }, []);

  useEffect(() => {
    // 1.7 passkeys through browser autofill — conditional mediation
    let cancelled = false
    const triggerAutofill = async () => {
      try {
        if (typeof window === "undefined" || !window.PublicKeyCredential) return
        const isCMA = (window.PublicKeyCredential as unknown as { isConditionalMediationAvailable?: () => Promise<boolean> }).isConditionalMediationAvailable
        if (!isCMA) return
        const available = await isCMA.call(window.PublicKeyCredential)
        if (!available || cancelled) return
        await signIn.passkey({
          autoFill: true,
          fetchOptions: {
            onSuccess: async () => {
              await finishLogin()
            },
          },
        })
      } catch {
        // ignore — autofill not available or no passkey
      }
    }
    void triggerAutofill()
    return () => {
      cancelled = true
    }
  }, [queryClient, navigate]);

  const handleResendVerification = async () => {
    if (!email) {
      setError(t("please_provide_email_password"));
      return;
    }
    setResendLoading(true);
    setResendSuccess(false);
    setError("");
    try {
      const res = await sendVerificationEmail({ email, callbackURL: "/" });
      if ((res as unknown as { error?: { message?: string } })?.error) {
        setError((res as unknown as { error: { message?: string } }).error.message ?? t("unknown_error"));
      } else {
        setResendSuccess(true);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : t("unknown_error"));
    } finally {
      setResendLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setLoading(true);
      setError("");
      setEmailNotVerified(false);
      setResendSuccess(false);

      if (!email || !password) {
        setError(t("please_provide_email_password"));
        return;
      }

      const res = await signIn.email(
        { email, password },
        {
          onSuccess: (ctx) => {
            const data = ctx.data as unknown as { twoFactorRedirect?: boolean };
            if (data?.twoFactorRedirect) {
              setRequiresTwoFactor(true);
            }
          },
        }
      ) as unknown as { data?: { twoFactorRedirect?: boolean }; error?: { message?: string; code?: string } };

      if ((res as unknown as { data?: { twoFactorRedirect?: boolean } })?.data?.twoFactorRedirect) {
        setRequiresTwoFactor(true);
        return;
      }

      if (res.error?.message || (res as unknown as { error?: { code?: string } })?.error?.code) {
        const code = (res as unknown as { error?: { code?: string } })?.error?.code ?? "";
        const msg = res.error?.message ?? "";
        const isNotVerified = code === "EMAIL_NOT_VERIFIED" || msg.toLowerCase().includes("email not verified") || msg.toLowerCase().includes("not verified") || msg.toLowerCase().includes("verification");
        if (isNotVerified) {
          setEmailNotVerified(true);
          setError(t("email_not_verified"));
          return;
        }
        setError(msg || t("unknown_error"));
        return;
      }

      await finishLogin();
    } catch (e) {
      console.error(e);
      setError(t("unknown_error"));
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyTwoFactor = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (useBackupCode) {
      await handleVerifyBackupCode();
      return;
    }
    if (twoFactorCode.length !== 6) {
      setError(t("enter_6_digit_code_error"));
      return;
    }
    setTwoFactorLoading(true);
    setError("");
    try {
      const res = await (authClient as unknown as {
        twoFactor: { verifyTotp: (opts: { code: string; trustDevice?: boolean }) => Promise<{ error?: { message?: string } }> };
      }).twoFactor.verifyTotp({ code: twoFactorCode, trustDevice });
      if (res.error) {
        setError(res.error.message || t("invalid_code_try_backup"));
        return;
      }
      await finishLogin();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("unknown_error"));
    } finally {
      setTwoFactorLoading(false);
    }
  };

  const handleVerifyBackupCode = async () => {
    if (!twoFactorCode) {
      setError(t("enter_backup_code_error"));
      return;
    }
    setTwoFactorLoading(true);
    setError("");
    try {
      const res = await (authClient as unknown as {
        twoFactor: { verifyBackupCode: (opts: { code: string; trustDevice?: boolean }) => Promise<{ error?: { message?: string } }> };
      }).twoFactor.verifyBackupCode({ code: twoFactorCode, trustDevice });
      if (res.error) {
        setError(res.error.message || t("invalid_backup_code"));
        return;
      }
      await finishLogin();
    } catch (err) {
      setError(err instanceof Error ? err.message : t("unknown_error"));
    } finally {
      setTwoFactorLoading(false);
    }
  };

  const signInWithProvider = async (provider: SocialProvider) => {
    await signIn.social({
      provider: provider.provider,
    });
  }

  const [oidcConfig, setOidcConfig] = useState<{ enabled: boolean; name: string; providerId: string } | null>(() => {
    if (typeof window !== "undefined") {
      const w = window as unknown as { __OIDC_CONFIG__?: { enabled: boolean; name: string; providerId: string } }
      // Only trust the server-injected config when it is actually enabled. The inline value is
      // baked into the cached HTML at server startup, so it can be stale/disabled (e.g. the
      // server booted before OIDC env was available). Returning null here lets the effect below
      // fall back to the authoritative /api/oidc-config endpoint instead of permanently hiding
      // the button based on a stale inline value.
      if (w.__OIDC_CONFIG__?.enabled) return w.__OIDC_CONFIG__
    }
    return null
  })

  useEffect(() => {
    if (oidcConfig) return
    fetch("/api/oidc-config")
      .then((r) => (r.ok ? r.json() : null))
      .then((data: unknown) => {
        if (data && typeof data === "object" && "enabled" in data && (data as { enabled: boolean }).enabled) {
          setOidcConfig(data as { enabled: boolean; name: string; providerId: string })
        }
      })
      .catch(() => {
        /* ignore */
      })
  }, [oidcConfig])

  const signInWithOIDC = async (providerId: string) => {
    // genericOAuth registers as social provider; 1.7 also supports signIn.social for OIDC
    try {
      await (signIn as unknown as { social: (opts: { provider: string }) => Promise<void> }).social({ provider: providerId });
    } catch {
      // fallback to oauth2 endpoint for older genericOAuth
      await (signIn as unknown as { oauth2: (opts: { providerId: string }) => Promise<void> }).oauth2({ providerId });
    }
  }

  const logInWithPasskey = async () => {
    await signIn.passkey({
      autoFill: false,
      fetchOptions: {
        onSuccess: async () => {
          await finishLogin();
        },
        onError: (ctx) => {
          setError(ctx.error.message ?? t("unknown_error"));
        },
      },
    });
  }

  if (requiresTwoFactor) {
    return (
      <form className="space-y-4" onSubmit={handleVerifyTwoFactor} noValidate>
        <div className="text-center space-y-1">
          <h3 className="text-sm font-medium">{t("two_factor_code")}</h3>
          <p className="text-xs text-muted-foreground">
            {useBackupCode ? t("enter_backup_code") : t("enter_6_digit_authenticator")}
          </p>
        </div>
        <div className="flex justify-center py-2">
          {useBackupCode ? (
            <Input
              placeholder={t("enter_backup_code")}
              value={twoFactorCode}
              onChange={(e) => setTwoFactorCode(e.target.value)}
              className="h-10 text-sm text-center font-mono"
              autoFocus
            />
          ) : (
            <InputOTP maxLength={6} value={twoFactorCode} onChange={setTwoFactorCode}>
              <InputOTPGroup>
                <InputOTPSlot index={0} />
                <InputOTPSlot index={1} />
                <InputOTPSlot index={2} />
                <InputOTPSlot index={3} />
                <InputOTPSlot index={4} />
                <InputOTPSlot index={5} />
              </InputOTPGroup>
            </InputOTP>
          )}
        </div>
        <label className="flex items-center justify-between gap-3 text-sm">
          {t("trust_device")}
          <Switch checked={trustDevice} onCheckedChange={setTrustDevice} />
        </label>
        {error && <ErrorAlert error={error} />}
        <LoadingButton
          loading={twoFactorLoading}
          className="w-full h-10 text-sm font-medium"
          type="submit"
          disabled={useBackupCode ? !twoFactorCode : twoFactorCode.length !== 6}
          onClick={useBackupCode ? (e) => { e.preventDefault(); void handleVerifyBackupCode(); } : undefined}
        >
          {t("verify")}
        </LoadingButton>
        <div className="flex flex-col gap-2 text-center">
          <button
            type="button"
            onClick={() => {
              setUseBackupCode(!useBackupCode)
              setTwoFactorCode("")
              setError("")
            }}
            className="text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground"
          >
            {useBackupCode ? t("use_authenticator_code") : t("use_backup_code")}
          </button>
          <button
            type="button"
            onClick={() => {
              setRequiresTwoFactor(false)
              setTwoFactorCode("")
              setUseBackupCode(false)
              setError("")
            }}
            className="text-xs text-muted-foreground hover:text-foreground"
          >
            {t("back_to_login")}
          </button>
        </div>
      </form>
    )
  }

  return (
    <>
      <form className="space-y-4" onSubmit={handleSubmit} noValidate>
        <div className="space-y-3.5">
          <div className="space-y-1.5">
            <Label htmlFor="email" className="text-sm font-medium">
              {t("email")}
            </Label>
            <Input
              id="email"
              placeholder={t("email")}
              type="email"
              inputMode="email"
              autoComplete="username webauthn"
              autoCapitalize="none"
              spellCheck={false}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="h-10 text-[16px] sm:text-sm"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="password" className="text-sm font-medium">
              {t("password")}
            </Label>
            <div className="relative">
              <Input
                id="password"
                className="pe-9 h-10 text-[16px] sm:text-sm"
                placeholder={t("password")}
                type={isVisible ? "text" : "password"}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
              <button
                className={passwordButtonStyle}
                type="button"
                onClick={() => setIsVisible(!isVisible)}
                aria-label={isVisible ? t("hide_password") : t("show_password")}
                aria-pressed={isVisible}
                aria-controls="password"
              >
                {isVisible ? (
                  <EyeOff size={16} strokeWidth={2} aria-hidden="true" />
                ) : (
                  <Eye size={16} strokeWidth={2} aria-hidden="true" />
                )}
              </button>
            </div>
          </div>
        </div>
        {error && <ErrorAlert error={error} className="mt-3" />}
        {emailNotVerified && (
          <div className="rounded-md border border-amber-200 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-900 p-3 space-y-2">
            <p className="text-sm text-amber-800 dark:text-amber-200">{t("verify_email_required_desc")}</p>
            {resendSuccess && <p className="text-xs text-positive">{t("verification_email_sent")}</p>}
            <LoadingButton loading={resendLoading} onClick={handleResendVerification} variant="outline" className="w-full h-9 text-sm" type="button">
              {t("resend_verification_email")}
            </LoadingButton>
          </div>
        )}
        <LoadingButton loading={loading} className="w-full mt-4 h-10 text-sm font-medium" type="submit">
          {t("login")}
        </LoadingButton>
        <div className="text-center">
          <Link
            to="/forgot-password"
            className="inline-flex min-h-[44px] items-center px-2 text-sm text-muted-foreground underline underline-offset-4 decoration-muted-foreground/30 hover:text-foreground hover:decoration-foreground/40 transition-colors"
          >
            {t("forgot_password")}
          </Link>
        </div>
      </form>
      <div className="relative my-5">
        <div className="absolute inset-0 flex items-center">
          <span className="w-full border-t" />
        </div>
        <div className="relative flex justify-center">
          <span className="bg-background px-3 text-xs tracking-wide uppercase text-muted-foreground">
            {t("or_continue_with")}
          </span>
        </div>
      </div>
      <div className="space-y-2">
        {providers.map((provider) => (
          <ProviderButton
            key={provider.provider}
            provider={provider}
            onClick={() => signInWithProvider(provider)}
            last={lastLoginMethod === provider.provider}
            t={t}
          />
        ))}
        <PasskeyButton onClick={() => logInWithPasskey()} t={t} />
        {oidcConfig?.enabled && (
          <Button
            type="button"
            variant="outline"
            onClick={() => void signInWithOIDC(oidcConfig.providerId).catch((e) => setError(e instanceof Error ? e.message : t("unknown_error")))}
            className="w-full h-10 text-sm flex items-center justify-center hover:bg-accent/50 transition-colors"
          >
            <span className="flex items-center gap-2.5">
              <Shield className="h-4 w-4 text-muted-foreground" />
              <span className="font-medium">{t("continue_with_oidc", { name: oidcConfig.name })}</span>
            </span>
          </Button>
        )}
      </div>
    </>
  );
}
