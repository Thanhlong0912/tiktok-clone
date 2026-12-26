import React from "react"
import SideNavMain from "./SideNavMain"
import TopNav from "./TopNav"
import { usePathname } from "next/navigation"

export default function MainLayout({ children }: { children: React.ReactNode }) {
    const pathname = usePathname()
    const isHome = pathname === '/'

    return (
        <>
            <a
                href="#main"
                className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[60] focus:rounded-md focus:bg-surface focus:px-4 focus:py-2 focus:font-semibold focus:text-ink"
            >
                Skip to content
            </a>
            {/* Top bar: hidden over the immersive mobile feed, shown everywhere else */}
            <div className={isHome ? 'hidden md:block' : 'block'}>
                <TopNav />
            </div>
            <div className={`mx-auto flex w-full justify-between ${isHome ? 'max-w-none px-0' : 'px-0 lg:px-2.5'}`}>
                {/* Left rail: desktop/tablet only — mobile uses the bottom nav */}
                <div className="hidden md:block">
                    <SideNavMain />
                </div>
                <main id="main" tabIndex={-1} className="w-full min-w-0 outline-none">
                    {children}
                </main>
            </div>
        </>
    )
}
