import { HTTPException } from "hono/http-exception";
import { type ContentfulStatusCode } from "hono/utils/http-status";
import type en from "@/client/i18n/locales/en.json";

export type ErrorCode = keyof (typeof en)["errors"];
export type ErrorParams = Record<string, string | number>;

export class AppError extends HTTPException {
  constructor(status: ContentfulStatusCode, readonly code: ErrorCode, readonly params?: ErrorParams) {
    super(status, { message: code });
  }
}

export const errorCode = (code: ErrorCode) => code;
