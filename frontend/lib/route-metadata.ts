import type { Metadata } from "next";
import { headers } from "next/headers";
import { DEFAULT_LOCALE, isLocale } from "./i18n/messages";
import { metadataForPath } from "./seo";

/** Cookie nélkül — jogi / statikus oldalak ISR-hez. */
export function staticRouteMetadata(path: string): Promise<Metadata> {
    return metadataForPath(path, DEFAULT_LOCALE);
}

export async function routeMetadata(path: string): Promise<Metadata> {
    const hdr = await headers();
    const fromHeader = hdr.get("x-locale");
    const locale = isLocale(fromHeader) ? fromHeader : DEFAULT_LOCALE;
    return metadataForPath(path, locale);
}

export function paramId(value: string | string[] | undefined) {
    return decodeURIComponent(String(Array.isArray(value) ? value[0] : value || "").trim());
}
