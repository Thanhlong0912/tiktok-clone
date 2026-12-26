"use client"

import dynamic from "next/dynamic";
import { useGeneralStore } from "../stores/general";
import AuthOverlay from "./AuthOverlay";
import ClientOnly from "./ClientOnly";
import ToastHost from "./Toast";

// Loaded when opened. It carries the image cropper and decoder, and this file
// is in the root layout, so importing it directly shipped both to every page.
const EditProfileOverlay = dynamic(() => import("./profile/EditProfileOverlay"), { ssr: false });

export default function AllOverlays() {
  const isLoginOpen = useGeneralStore((state) => state.isLoginOpen);
  const isEditProfileOpen = useGeneralStore((state) => state.isEditProfileOpen);
  return (
    <>
        <ClientOnly>
          {isLoginOpen ? <AuthOverlay /> : null}
          {isEditProfileOpen ? <EditProfileOverlay /> : null}
          <ToastHost />
        </ClientOnly>
    </>
  )
}
