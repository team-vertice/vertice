import "i18next";
import type pt from "@shared/i18n/locales/pt/common.json";

declare module "i18next" {
  interface CustomTypeOptions {
    defaultNS: "translation";
    resources: {
      translation: typeof pt;
    };
  }
}
