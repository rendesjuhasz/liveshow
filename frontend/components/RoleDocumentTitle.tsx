"use client";

import { useLayoutEffect } from "react";
import { usePathname } from "next/navigation";
import { appSurfaceKey, isAdminAppPath, isStreamerChromePath } from "@/lib/roles";
import { stripLocalePrefix } from "@/lib/i18n/paths";
import { useT } from "@/lib/i18n/I18nProvider";

export default function RoleDocumentTitle() {
    const pathname = usePathname();
    const { t } = useT();
    const { path } = stripLocalePrefix(pathname || "/");
    const staff = isAdminAppPath(path) || isStreamerChromePath(path);
    const title = `${t(appSurfaceKey(pathname))} · LiveShow`;

    useLayoutEffect(() => {
        if (!staff) return;
        const apply = () => {
            if (document.title !== title) document.title = title;
        };
        apply();
        const tag = document.querySelector("title");
        const observer = new MutationObserver(apply);
        observer.observe(tag || document.head, {
            childList: true,
            subtree: true,
            characterData: true,
        });
        return () => observer.disconnect();
    }, [staff, title]);

    return null;
}
