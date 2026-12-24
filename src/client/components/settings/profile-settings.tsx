import { useState, useEffect } from "react";
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from "@/client/components/ui/card";
import { Label } from "@/client/components/ui/label";
import { Input } from "@/client/components/ui/input";
import LoadingButton from "@/client/components/common/loading-button";
import { LanguageSelect } from "@/client/components/common/language-select";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { changeEmail, updateUser } from "@/client/hooks/use-session";
import { useFetch, useMutation } from "@/client/hooks/use-api";
import { type User } from "@/server/db/user";
import { ErrorAlert } from "@/client/components/common/error-alert";
import { Popover, PopoverContent, PopoverTrigger } from "@/client/components/ui/popover";
import { Button } from "@/client/components/ui/button";
import { Calendar } from "@/client/components/ui/calendar";
import { CalendarDays, X } from "lucide-react";

export default function ProfileSettings({...props}) {
  const {data: userSettings, isLoading, error} = useFetch<User>("/api/user/me", { queryKey: ["user", "me"] });
  const { session } = props;
  const queryClient = useQueryClient();
  const [email, setEmail] = useState(userSettings?.email ?? "");
  const [name, setName] = useState(userSettings?.name ?? "");
  const [payday, setPayday] = useState<string>(userSettings?.payday?.toString() ?? "not_set");
  const [language, setLanguage] = useState<string | undefined>("en");

  const { t } = useTranslation("settings");

  useEffect(() => {
    const savedLocale = document.cookie
      .split("; ")
      .find(row => row.startsWith("locale="))
      ?.split("=")[1] ?? "en";
    setLanguage(savedLocale);
  }, []);
  
  useEffect(() => {
    if (userSettings) {
      setEmail(userSettings?.email ?? "");
      setName(userSettings.name ?? "");
      setPayday(userSettings?.payday?.toString() ?? "not_set");
    }
  }, [userSettings]);
  const { mutateAsync: saveUserSettingsMutation, isPending} = useMutation<{ payday?: number | null }, { message: string }>("/api/user", "POST", { invalidates: [["user", "me"], ["forecast"]] });
  if (!session) {
    return null;
  }

  const saveBasicSettings = async () => {
    if (!userSettings) return;
    try {
      await saveUserSettingsMutation({
        payday: payday === "not_set" ? null : Number(payday),
      });
      if (name !== (userSettings.name ?? "") && name) {
        await updateUser({
          name,
        });
        await Promise.all([["user", "me"], ["session"]].map((queryKey) => queryClient.invalidateQueries({ queryKey })));
      }
      if (email.toLowerCase() !== userSettings.email.toLowerCase()) {
        const { error: emailError } = await changeEmail({ newEmail: email, callbackURL: "/settings" });
        if (emailError) {
          toast.error(emailError.message ?? t("email_change_failed"));
          throw new Error(emailError.message);
        }
        toast.info(t("email_change_sent", { email }));
        setEmail(userSettings.email);
      }
      const currentLocale = document.cookie
        .split("; ")
        .find(row => row.startsWith("locale="))
        ?.split("=")[1] ?? "en";
      if (language !== currentLocale) {
        document.cookie = `locale=${language}; path=/; max-age=31536000`;
        window.location.reload();
      }
      toast.success(t("settings_saved"));
    } catch (saveError) {
      toast.error(saveError instanceof Error ? saveError.message : t("settings_save_failed"));
    }
  }

  return (
    <Card {...props} className="w-full">
      <CardHeader>
        <CardTitle className="flex items-center">
          {t("profile")}
        </CardTitle>
        <CardDescription>{t("profile_description")}</CardDescription>
      </CardHeader>
      <CardContent>
        {error && <ErrorAlert error={error} className="mb-4" />}
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="name">{t("name")}</Label>
            <Input id="name" type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder={t("name")} disabled={isLoading} className="w-full"/>
          </div>
          <div className="space-y-2">
            <Label htmlFor="email">{t("email")}</Label>
            <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} disabled={isLoading} className="w-full"/>
          </div>
          <div className="space-y-2">
            <Label htmlFor="payday">{t("payday")}</Label>
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  id="payday"
                  variant="outline"
                  disabled={isLoading}
                  className="w-full justify-between font-normal"
                >
                  <span className="flex items-center gap-2">
                    <CalendarDays className="h-4 w-4 text-muted-foreground" />
                    {payday === "not_set"
                      ? t("payday_not_set")
                      : (() => {
                        const n = Number(payday)
                        const suffix = n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th"
                        return `${n}${suffix} of each month`
                      })()}
                  </span>
                  {payday !== "not_set" && (
                    <span
                      role="button"
                      tabIndex={0}
                      onClick={(e) => {
                        e.stopPropagation()
                        setPayday("not_set")
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.stopPropagation()
                          setPayday("not_set")
                        }
                      }}
                      className="ml-2 rounded-sm p-1 hover:bg-accent"
                      aria-label="Clear payday"
                    >
                      <X className="h-3.5 w-3.5 opacity-60" />
                    </span>
                  )}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="start">
                <Calendar
                  mode="single"
                  month={new Date(2026, 0, 1)}
                  selected={payday !== "not_set" ? new Date(2026, 0, Number(payday)) : undefined}
                  onSelect={(d) => {
                    if (!d) return
                    setPayday(String(d.getDate()))
                  }}
                  showOutsideDays={false}
                  classNames={{ nav: "hidden", caption: "flex justify-center pt-2 pb-1" }}
                  className="rounded-md"
                />
                <div className="border-t px-3 py-2 flex items-center justify-between">
                  <p className="text-xs text-muted-foreground">Last day handles 29–31</p>
                  <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => setPayday("not_set")}>
                    {t("payday_not_set")}
                  </Button>
                </div>
              </PopoverContent>
            </Popover>
            <p className="text-xs text-muted-foreground">Repeats monthly — counted only when you actually got paid that month</p>
          </div>
          <div className="space-y-2">
            <LanguageSelect
              language={language} 
              setLanguage={(lang) => lang ? setLanguage(lang) : setLanguage("")}
            />
          </div>
        </div>
      </CardContent>
      <CardFooter>
        <LoadingButton
          variant="default"
          className="w-full sm:w-auto"
          onClick={async () => {
            await saveBasicSettings();
          }}
          loading={isPending || isLoading}
          disabled={isPending || isLoading}
        >
          {t("save_changes")}
        </LoadingButton>
      </CardFooter>
    </Card>
  )
}