"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/context/AuthContext";
import { displayInitial, displayName } from "@/lib/display-name";
import { apiFetch, asList } from "@/api/http";
import { isTicketActiveStatus } from "@/lib/ticket-status";
import TicketPackShop from "@/components/TicketPackShop";
import {
    getWatched,
    onFavoritesChange,
    onWatchedChange,
    remoteFavoriteCards,
    type LibraryCard,
} from "@/lib/library";
import EventCard from "@/components/media/EventCard";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import LanguageSwitcher from "@/components/LanguageSwitcher";
import { useT } from "@/lib/i18n/I18nProvider";

const PACK_KEYS = new Set(["alap", "ezust", "arany", "gyemant"]);
const TICKET_STATUS_KEYS = new Set(["pending", "paid", "failed", "cancelled", "refunded", "active", "used"]);

function fill(template: string, values: Record<string, string | number>) {
    return Object.entries(values).reduce(
        (text, [key, value]) => text.replaceAll(`{${key}}`, String(value)),
        template,
    );
}

function NotificationPrefs() {
    const { t } = useT();
    const [prefs, setPrefs] = useState({
        notifyNewShow: true,
        notify24h: true,
        notify1h: true,
        notifyLive: true,
        emailEnabled: true,
    });
    const [saved, setSaved] = useState("");

    useEffect(() => {
        apiFetch("/notifications/prefs")
            .then((data) => setPrefs((p) => ({ ...p, ...data })))
            .catch(() => undefined);
    }, []);

    const toggle = async (key: keyof typeof prefs) => {
        const next = { ...prefs, [key]: !prefs[key] };
        setPrefs(next);
        setSaved("");
        try {
            const savedPrefs = await apiFetch("/notifications/prefs", {
                method: "PATCH",
                body: JSON.stringify(next),
            });
            setPrefs((p) => ({ ...p, ...savedPrefs }));
            setSaved(t("profile.notifySaved"));
        } catch {
            setPrefs(prefs);
            setSaved(t("profile.notifyFailed"));
        }
    };

    const rows: { key: keyof typeof prefs; label: string }[] = [
        { key: "notifyNewShow", label: t("profile.notifyNew") },
        { key: "notify24h", label: t("profile.notify24h") },
        { key: "notify1h", label: t("profile.notify1h") },
        { key: "notifyLive", label: t("profile.notifyLive") },
        { key: "emailEnabled", label: t("profile.notifyEmail") },
    ];

    return (
        <div className="mb-8 rounded-2xl border border-white/10 bg-zinc-950 p-5">
            <h2 className="mb-1 text-xl font-extrabold">{t("profile.notifyTitle")}</h2>
            <p className="mb-4 text-sm text-zinc-400">{t("profile.notifyLead")}</p>
            <ul className="space-y-2">
                {rows.map((row) => (
                    <li key={row.key}>
                        <label className="flex cursor-pointer items-center gap-3 text-sm">
                            <input
                                type="checkbox"
                                className="size-4 accent-yellow-400"
                                checked={Boolean(prefs[row.key])}
                                onChange={() => toggle(row.key)}
                            />
                            {row.label}
                        </label>
                    </li>
                ))}
            </ul>
            {saved && <p className="mt-3 text-sm text-zinc-400">{saved}</p>}
        </div>
    );
}

type Tab = "purchases" | "private" | "favorites" | "watched";

const REFERRAL_STATUS_KEY: Record<string, string> = {
    pending: "profile.referralPending",
    completed: "profile.referralCompleted",
    rewarded: "profile.referralRewarded",
};

function ReferralSection() {
    const { t } = useT();
    const [data, setData] = useState<any>(null);
    const [copied, setCopied] = useState(false);
    const [error, setError] = useState("");
    const [origin, setOrigin] = useState("");

    useEffect(() => {
        setOrigin(window.location.origin);
        apiFetch("/referrals/me")
            .then(setData)
            .catch((err: any) => setError(err.message || t("profile.referralLoadFailed")));
    }, [t]);

    const link = origin && data?.referralCode ? `${origin}/register?ref=${data.referralCode}` : "";

    return (
        <div className="mb-8 rounded-2xl border border-white/10 bg-zinc-950 p-5">
            <h2 className="mb-1 text-xl font-extrabold">{t("profile.referralTitle")}</h2>
            <p className="mb-4 text-sm text-zinc-400">
                {fill(t("profile.referralLead"), {
                    min: data?.minimumPurchasedTickets ?? 10,
                    reward: data?.rewardTicketAmount ?? 5,
                })}
            </p>
            {error && <p className="mb-3 text-sm text-red-400">{error}</p>}
            {data && !data.enabled && (
                <p className="mb-3 text-sm text-zinc-500">{t("profile.referralOff")}</p>
            )}
            <div className="mb-4 flex flex-wrap items-center gap-2">
                <input
                    readOnly
                    className="h-11 min-w-[220px] flex-1 rounded-xl border border-white/10 bg-black px-3 text-sm"
                    value={link}
                />
                <Button
                    type="button"
                    variant="gold"
                    disabled={!link}
                    onClick={async () => {
                        if (!link) return;
                        await navigator.clipboard.writeText(link);
                        setCopied(true);
                        setTimeout(() => setCopied(false), 1600);
                    }}
                >
                    {copied ? t("profile.referralCopied") : t("share.copy")}
                </Button>
            </div>
            <div className="mb-4 grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-white/10 px-4 py-3">
                    <p className="text-xs text-zinc-400">{t("profile.referralSuccess")}</p>
                    <p className="text-2xl font-extrabold">{data?.successfulReferrals ?? 0}</p>
                </div>
                <div className="rounded-xl border border-white/10 px-4 py-3">
                    <p className="text-xs text-zinc-400">{t("profile.referralTickets")}</p>
                    <p className="text-2xl font-extrabold">{data?.totalRewardTickets ?? 0}</p>
                </div>
            </div>
            <h3 className="mb-2 text-sm font-semibold text-zinc-300">{t("profile.referralHistory")}</h3>
            {(data?.history || []).length === 0 && (
                <p className="text-sm text-zinc-500">{t("profile.referralEmpty")}</p>
            )}
            <ul className="space-y-2 text-sm">
                {(data?.history || []).map((row: any) => (
                    <li key={row.id} className="rounded-xl border border-white/10 px-4 py-3">
                        <span className="font-semibold">{row.referredName}</span>
                        {" · "}
                        {REFERRAL_STATUS_KEY[row.status] ? t(REFERRAL_STATUS_KEY[row.status]) : row.status}
                        {" · "}
                        {fill(t("profile.referralBought"), { n: row.qualifyingPurchaseTickets })}
                    </li>
                ))}
            </ul>
        </div>
    );
}

type MyTicket = {
    id: string;
    showId: string;
    price: number;
    status: string;
    createdAt: string;
    show?: {
        id: string;
        title: string;
        startTime: string;
        live?: boolean;
        streamId?: string | null;
        image?: string | null;
    };
};

export default function ProfilePage() {
    const { user, ready, logout, refreshUser } = useAuth();
    const { t, formatMoney } = useT();
    const [name, setName] = useState("");
    const [nameMessage, setNameMessage] = useState("");
    const [nameError, setNameError] = useState("");
    const [balance, setBalance] = useState<number | null>(null);
    const [giftBalance, setGiftBalance] = useState(0);
    const [heldCount, setHeldCount] = useState(0);
    const [tickets, setTickets] = useState<MyTicket[]>([]);
    const [lots, setLots] = useState<any[]>([]);
    const [ticketsError, setTicketsError] = useState("");
    const [ticketsLoading, setTicketsLoading] = useState(false);
    const [resendNote, setResendNote] = useState("");
    const [tab, setTab] = useState<Tab>("purchases");
    const [favs, setFavs] = useState<LibraryCard[]>([]);
    const [watched, setWatched] = useState<LibraryCard[]>([]);
    const [privateRows, setPrivateRows] = useState<any[]>([]);

    const applyWallet = (d: any) => {
        const nextLots = Array.isArray(d?.lots) ? d.lots : [];
        setLots(nextLots);
        const total = Number(d?.balance || 0);
        const fromLots = nextLots.reduce((sum: number, lot: any) => {
            if (String(lot.status) !== "paid") return sum;
            const source = String(lot.source || "purchase");
            const groupKey = String(lot.groupKey || "");
            const isGift = source !== "purchase" || groupKey === "gift";
            return isGift ? sum + Number(lot.remainingCount || 0) : sum;
        }, 0);
        const fromApi = Number(d?.giftBalance ?? d?.giftbalance);
        const gift = Number.isFinite(fromApi) ? Math.max(fromApi, fromLots) : fromLots;
        setBalance(total);
        setGiftBalance(gift);
        setHeldCount(Math.max(0, Number(d?.heldCount) || 0));
    };

    useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        if (params.get("tab") === "private") setTab("private");
    }, []);

    useEffect(() => {
        if (!ready || !user) return;
        setName(user.name || "");
        setTicketsLoading(true);
        apiFetch("/tickets/my")
            .then((data) => {
                const list = Array.isArray(data) ? data : data?.tickets;
                setTickets(Array.isArray(list) ? list : []);
            })
            .catch((err: any) => setTicketsError(err.message || t("profile.ticketsLoadFailed")))
            .finally(() => setTicketsLoading(false));
        apiFetch("/tickets/balance")
            .then((d) => applyWallet(d))
            .catch(() => undefined);
        apiFetch("/private-requests")
            .then((data) => setPrivateRows(asList(data)))
            .catch(() =>
                apiFetch("/private-requests/mine")
                    .then((data) => setPrivateRows(asList(data)))
                    .catch(() => setPrivateRows([])),
            );
        refreshUser().catch(() => undefined);
    }, [ready, user?.id, t, refreshUser]);

    useEffect(() => {
        if (!user) return;
        const sync = () => setFavs(remoteFavoriteCards());
        sync();
        return onFavoritesChange(sync);
    }, [user?.id]);

    useEffect(() => {
        if (!user) return;
        const sync = () => setWatched(getWatched(user.id));
        sync();
        return onWatchedChange(sync);
    }, [user?.id]);

    if (!ready) {
        return <p className="px-6 py-20 text-zinc-400">{t("faq.loading")}</p>;
    }

    if (!user) {
        return (
            <div className="px-6 py-24 text-center">
                <p className="mb-4 text-zinc-300">{t("profile.signIn")}</p>
                <Button asChild variant="gold">
                    <Link href="/login">{t("profile.signInAction")}</Link>
                </Button>
            </div>
        );
    }

    const tabs: { id: Tab; label: string }[] = [
        { id: "purchases", label: t("profile.tabPurchases") },
        { id: "private", label: t("profile.tabPrivate") },
        { id: "favorites", label: t("profile.tabFavorites") },
        { id: "watched", label: t("profile.tabWatched") },
    ];

    return (
        <div className="mx-auto max-w-6xl px-4 py-8 md:px-10 md:py-10">
            <div className="mb-10 flex items-center gap-4">
                <div className="flex size-16 items-center justify-center rounded-2xl bg-accent text-2xl font-black text-black">
                    {displayInitial(user)}
                </div>
                <div className="min-w-0">
                    <h1 className="text-2xl font-extrabold">{displayName(user)}</h1>
                    <p className="truncate text-sm text-zinc-400">
                        {t("profile.title")} · {user.email}
                        {user.username ? ` · @${user.username}` : ""}
                    </p>
                    <p className="mt-1 text-sm text-accent">{user.xp ?? 0} XP</p>
                    {(user.badges || []).length > 0 && (
                        <div className="mt-3 space-y-2">
                            {(user.badges || [])
                                .filter((b, i, arr) => arr.findIndex((x) => x.key === b.key) === i)
                                .map((b) => {
                                    const known = b.key === "otletgazda";
                                    return (
                                    <div
                                        key={b.key}
                                        className="rounded-xl border border-accent/40 bg-accent/10 px-3 py-2 text-sm"
                                    >
                                        <p className="font-semibold text-accent">{known ? t("badge.otletgazda") : b.title}</p>
                                        <p className="text-zinc-400">{known ? t("badge.otletgazdaDesc") : b.description}</p>
                                    </div>
                                    );
                                })}
                        </div>
                    )}
                </div>
            </div>

            <form
                className="mb-8 flex flex-wrap items-end gap-3"
                onSubmit={async (e) => {
                    e.preventDefault();
                    setNameError("");
                    setNameMessage("");
                    try {
                        await apiFetch("/auth/profile", {
                            method: "PATCH",
                            body: JSON.stringify({ name }),
                        });
                        await refreshUser();
                        setNameMessage(t("profile.nameSaved"));
                    } catch (err: any) {
                        setNameError(err.message || t("profile.nameFailed"));
                    }
                }}
            >
                <label className="grid min-w-0 w-full flex-1 gap-1 text-sm sm:min-w-[220px]">
                    {t("profile.displayName")}
                    <input
                        className="h-11 w-full rounded-xl border border-white/10 bg-zinc-950 px-3 text-base"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        required
                    />
                </label>
                <Button type="submit" variant="gold">
                    {t("profile.saveName")}
                </Button>
                {nameMessage && <p className="text-sm text-green-400">{nameMessage}</p>}
                {nameError && <p className="text-sm text-red-400">{nameError}</p>}
            </form>

            <div className="mb-8 max-w-xs">
                <LanguageSwitcher />
            </div>

            <ReferralSection />

            <NotificationPrefs />

            <div className="mb-8 flex gap-2 overflow-x-auto pb-1 hide-scrollbar">
                {tabs.map((item) => (
                    <button
                        key={item.id}
                        type="button"
                        onClick={() => setTab(item.id)}
                        className={cn(
                            "shrink-0 rounded-xl px-4 py-2.5 text-sm font-semibold",
                            tab === item.id ? "bg-white text-black" : "bg-white/5 text-zinc-300 hover:bg-white/10",
                        )}
                    >
                        {item.label}
                    </button>
                ))}
            </div>

            {tab === "purchases" && (
                <div className="space-y-6">
                    <div className="grid gap-4 sm:grid-cols-2">
                        <div className="rounded-2xl border border-white/10 bg-zinc-950 p-5">
                            <p className="text-sm text-zinc-400">{t("tickets.balance")}</p>
                            <p className="text-3xl font-extrabold">
                                {balance == null ? "…" : `${Math.max(0, balance - giftBalance)} ${t("tickets.unit")}`}
                            </p>
                            {heldCount > 0 ? (
                                <p className="mt-2 text-sm text-zinc-400">{t("tickets.held").replace("{n}", String(heldCount))}</p>
                            ) : null}
                        </div>
                        <div className="rounded-2xl border border-white/10 bg-zinc-950 p-5">
                            <p className="text-sm text-zinc-400">{t("tickets.gift")}</p>
                            <p className="text-3xl font-extrabold">
                                {balance == null ? "…" : `${giftBalance} ${t("tickets.unit")}`}
                            </p>
                        </div>
                    </div>
                    <TicketPackShop
                        onBought={() => {
                            apiFetch("/tickets/balance")
                                .then((d) => applyWallet(d))
                                .catch(() => undefined);
                        }}
                    />
                    {lots.length > 0 && (
                        <ul className="space-y-2 text-sm">
                            {lots.map((lot) => {
                                const key = String(lot.groupKey || "");
                                const knownPack = PACK_KEYS.has(key);
                                const isGift =
                                    String(lot.source || "purchase") !== "purchase" || key === "gift";
                                const name = knownPack
                                    ? t(`pack.${key}`)
                                    : isGift
                                      ? t("tickets.gift")
                                      : String(lot.groupName || "");
                                const status = String(lot.status || "");
                                const statusLabel = status === "paid"
                                    ? t("tickets.paid")
                                    : TICKET_STATUS_KEYS.has(status)
                                      ? t(`tickets.status.${status}`)
                                      : status;
                                return (
                                    <li key={lot.id} className="rounded-xl border border-white/10 px-4 py-3">
                                        {isGift && knownPack ? `${t("tickets.gift")} · ` : ""}
                                        {name} · {lot.remainingCount}/{lot.ticketCount} {t("tickets.unit")} ·{" "}
                                        {formatMoney(Number(lot.unitValue) || 0)}/{t("tickets.unit")} · {statusLabel}
                                        {lot.source === "referral" ? ` · ${t("tickets.referralReward")}` : ""}
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                    {ticketsLoading && <p className="text-zinc-400">{t("profile.ticketsLoading")}</p>}
                    {ticketsError && <p className="text-red-400">{ticketsError}</p>}
                    {resendNote && <p className="text-emerald-400">{resendNote}</p>}
                    {tickets.map((ticket) => (
                        <div
                            key={ticket.id}
                            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-zinc-950 p-4"
                        >
                            <Link href={`/shows/${ticket.showId}`} className="min-w-0 hover:text-accent">
                                <p className="font-semibold">{ticket.show?.title || t("profile.eventFallback")}</p>
                                <p className="text-sm text-zinc-400">
                                    {formatMoney(Number(ticket.price) || 0)} ·{" "}
                                    {TICKET_STATUS_KEYS.has(String(ticket.status || "").toLowerCase())
                                        ? t(`tickets.status.${String(ticket.status || "").toLowerCase()}`)
                                        : ticket.status || "-"}
                                </p>
                            </Link>
                            {isTicketActiveStatus(ticket.status) && (
                                <button
                                    type="button"
                                    className="text-sm text-accent hover:underline"
                                    onClick={async () => {
                                        try {
                                            setResendNote("");
                                            await apiFetch(`/tickets/${ticket.id}/resend`, { method: "POST" });
                                            setTicketsError("");
                                            setResendNote(t("profile.resent"));
                                        } catch (err: any) {
                                            setResendNote("");
                                            setTicketsError(err.message || t("profile.resendFailed"));
                                        }
                                    }}
                                >
                                    {t("profile.resend")}
                                </button>
                            )}
                        </div>
                    ))}
                </div>
            )}

            {tab === "private" && (
                <div className="space-y-3">
                    <p className="text-sm text-zinc-400">{t("profile.privateLead")}</p>
                    {privateRows.length === 0 && (
                        <p className="text-zinc-400">{t("profile.privateEmpty")}</p>
                    )}
                    {privateRows.map((row) => (
                        <Link
                            key={row.id}
                            href={`/profile/private/${row.id}`}
                            className="flex items-center justify-between rounded-2xl border border-white/10 bg-zinc-950 p-4 hover:bg-white/5"
                        >
                            <div>
                                <p className="font-semibold">{row.topic}</p>
                                <p className="text-sm text-zinc-400">
                                    {row.status === "open"
                                        ? t("profile.privateOpen")
                                        : row.status === "awarded"
                                          ? t("profile.privateAwarded")
                                          : row.status === "paid"
                                            ? t("tickets.paid")
                                            : row.status}{" "}
                                    · {fill(t("profile.privateOffers"), { n: row.offers?.length || row.offerCount || 0 })}
                                </p>
                            </div>
                            <span className="text-sm text-accent">{t("profile.privateDetails")}</span>
                        </Link>
                    ))}
                </div>
            )}

            {tab === "favorites" && (
                <div className="flex flex-wrap gap-4">
                    {favs.length === 0 && <p className="text-zinc-400">{t("profile.favEmpty")}</p>}
                    {favs.map((f: LibraryCard) => (
                        <EventCard key={f.id} item={{ id: f.id, title: f.title, image: f.image, startTime: f.startTime }} />
                    ))}
                </div>
            )}

            {tab === "watched" && (
                <div className="flex flex-wrap gap-4">
                    {watched.length === 0 && <p className="text-zinc-400">{t("profile.watchedEmpty")}</p>}
                    {watched.map((f) => (
                        <EventCard key={f.id} item={{ id: f.id, title: f.title, image: f.image, startTime: f.startTime }} />
                    ))}
                </div>
            )}

            <Button variant="outline" className="mt-12" onClick={logout}>
                {t("nav.logout")}
            </Button>
        </div>
    );
}
