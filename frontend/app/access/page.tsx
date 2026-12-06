"use client";

import LocaleLink from "@/components/LocaleLink";
import { useT } from "@/lib/i18n/I18nProvider";

export default function AccessDeniedPage() {
    const { t } = useT();
    return (
        <div className="mx-auto max-w-lg px-4 py-24 text-white">
            <p className="text-lg">{t("access.denied")}</p>
            <LocaleLink href="/" className="mt-6 inline-block text-accent underline">
                {t("access.home")}
            </LocaleLink>
        </div>
    );
}
