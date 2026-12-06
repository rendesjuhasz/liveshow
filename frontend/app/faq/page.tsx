"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "@/api/http";
import FaqList, { type FaqItem } from "@/components/FaqList";
import { useT } from "@/lib/i18n/I18nProvider";

export default function FaqPage() {
    const { t } = useT();
    const [items, setItems] = useState<FaqItem[]>([]);
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        apiFetch("/faq")
            .then((data) => setItems(Array.isArray(data) ? data : []))
            .catch((err) => setError(err.message || t("faq.loadFailed")))
            .finally(() => setLoading(false));
    }, [t]);

    return (
        <div className="min-h-dvh bg-background px-4 py-10 text-white sm:py-16">
            <div className="max-w-3xl mx-auto">
                <h1 className="mb-3 text-3xl font-bold md:text-4xl">{t("faq.title")}</h1>
                <p className="text-neutral-400 mb-8">{t("faq.lead")}</p>
                {loading && <p>{t("faq.loading")}</p>}
                {error && <p className="text-red-400">{error}</p>}
                {!loading && !error && <FaqList items={items} />}
            </div>
        </div>
    );
}
