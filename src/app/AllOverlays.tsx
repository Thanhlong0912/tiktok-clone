"use client"

import dynamic from "next/dynamic";
import { useGeneralStore } from "@/state/ui";
import AuthOverlay from "@/features/auth/AuthOverlay";
import EmailPendingBanner from "@/features/auth/EmailPendingBanner";
import ClientOnly from "@/ui/ClientOnly";
import ToastHost from "@/ui/Toast";

// Loaded when opened. It carries the image cropper and decoder, and this file
// is in the root layout, so importing it directly shipped both to every page.
const EditProfileOverlay = dynamic(() => import("@/features/profile/EditProfileOverlay"), { ssr: false });

export default function AllOverlays() {
  const isLoginOpen = useGeneralStore((state) => state.isLoginOpen);
  const isEditProfileOpen = useGeneralStore((state) => state.isEditProfileOpen);
  return (
    <>
        <ClientOnly>
          {isLoginOpen ? <AuthOverlay /> : null}
          {isEditProfileOpen ? <EditProfileOverlay /> : null}
          <EmailPendingBanner />
          <ToastHost />
        </ClientOnly>
    </>
  )
}
