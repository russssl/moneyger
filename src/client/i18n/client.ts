import i18n from "i18next"
import { initReactI18next } from "react-i18next"
import en from "./locales/en.json"

// The language picker stores its choice in this cookie
const saved = /(?:^|; )locale=([^;]+)/.exec(document.cookie)?.[1]

void i18n
  .use(initReactI18next)
  .init({
    resources: {
      en: {
        translation: en,
        ...en,
      },
    },
    lng: saved ?? navigator.language,
    fallbackLng: "en",
    interpolation: {
      escapeValue: false,
      prefix: "{",
      suffix: "}",
    },
  })

export default i18n
