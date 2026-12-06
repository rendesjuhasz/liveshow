import type { ReactNode } from "react";
import { routeMetadata } from "@/lib/route-metadata";

export function generateMetadata() {
    return routeMetadata("/wishes");
}

export default function WishesLayout({ children }: { children: ReactNode }) {
    return children;
}
