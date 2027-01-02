"use client"

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import {
  fetchAccountStatus,
  isRecoveryLink,
  isVerificationLink,
  onSessionChange,
  readCurrentUser,
  RESET_PASSWORD_PATH,
  signIn,
  signOut,
  signUp,
  VERIFY_EMAIL_PATH,
} from '@/data/auth';
import { shouldCheckUser, type VerifiedUser } from '@/data/authUser';
import { fetchProfile } from '@/data/profiles';
import { setHasViewer } from '@/data/viewerSignals';
import { showToast } from '@/browser/toast';
import type { User } from '@/domain/profile';
import { usePostStore } from './posts';

export interface UserContextTypes {
  user: User | null;
  /**
   * True until the first auth check settles. `user` is null both before and
   * after that check, so anything that acts on "logged out" -- a redirect, a
   * login prompt -- has to wait for this to be false or it fires against a
   * signed-in visitor whose session simply has not loaded yet.
   */
  isCheckingUser: boolean;
  /** Resolves to whether they are signed in now -- see signUp. */
  register: (name: string, email: string, password: string, captchaToken?: string) => Promise<boolean>;
  login: (email: string, password: string, captchaToken?: string) => Promise<void>;
  logout: () => Promise<void>;
  checkUser: () => Promise<void>;
}

/** An account whose profile row is missing still counts as loaded. */
const NO_PROFILE = { name: '', bio: '', image: '' }

const UserContext = createContext<UserContextTypes | null>(null);

const UserProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const router = useRouter()
  const [user, setUser] = useState<User | null>(null);
  // Starts true: on the very first render nobody knows yet whether there is a
  // session. Only ever flipped to false, so a later auth change cannot make a
  // gated page flash its loading state again.
  const [isCheckingUser, setIsCheckingUser] = useState<boolean>(true);

  // The newest check wins. Signing in or out starts another while the first may
  // still be waiting on the network, and a late answer from the old one would
  // put the previous session back.
  const latestCheckRef = useRef<number>(0)
  const verifiedRef = useRef<VerifiedUser>(null)

  const checkUser = useCallback(async () => {
    const check = ++latestCheckRef.current
    const isStale = () => check !== latestCheckRef.current

    try {
      const authUser = await readCurrentUser()
      // undefined: the server could not be reached. Whoever was signed in a
      // moment ago still is.
      if (isStale() || authUser === undefined) return
      if (!authUser) {
        verifiedRef.current = null
        setUser(null)
        return
      }

      const [profile, accountStatus] = await Promise.all([
        fetchProfile(authUser.id)
          .then((row) => row ?? NO_PROFILE)
          .catch((error) => {
            console.error(error)
            return null
          }),
        fetchAccountStatus().catch((error) => {
          console.error(error)
          return undefined
        }),
      ])
      if (isStale()) return
      // Not while pending: coming back to this tab from the inbox then checks
      // again, and finds the account active.
      if (profile && accountStatus === 'ACTIVE') verifiedRef.current = { id: authUser.id, at: Date.now() }

      setUser((current) => {
        const known = current?.id === authUser.id ? current : null
        const account = {
          email: authUser.email ?? '',
          accountStatus: accountStatus ?? known?.accountStatus,
        }
        // Signed in, but the profile did not load: keep the one on screen.
        if (!profile && known) return { ...known, ...account }

        return {
          id: authUser.id,
          ...account,
          name: profile?.name || authUser.user_metadata?.name,
          bio: profile?.bio ?? '',
          image: profile?.image ?? '',
        }
      });
    } catch (error) {
      // Not an answer about the session, so nobody is signed out over it.
      console.error(error)
    } finally {
      if (!isStale()) setIsCheckingUser(false)
    }
  }, []);

  useEffect(() => {
    checkUser().then(() => {
      // Supabase sends the link to the home page when the right address is not
      // on its list of allowed ones. It would sign them in and stop there.
      const target = isRecoveryLink ? RESET_PASSWORD_PATH : isVerificationLink ? VERIFY_EMAIL_PATH : null
      if (target && window.location.pathname !== target) router.push(target)
    })

    return onSessionChange((event, userId) => {
      // From the event, not from `user`: this is the session requests are sent
      // with, and it is known before the profile has loaded.
      usePostStore.getState().setViewer(userId ?? null)
      setHasViewer(Boolean(userId))
      if (shouldCheckUser(event, userId, verifiedRef.current, Date.now())) checkUser()
    })
  }, [checkUser, router]);

  const register = useCallback(async (name: string, email: string, password: string, captchaToken?: string) => {
    try {
      const isSignedIn = await signUp(name, email, password, captchaToken)
      if (isSignedIn) await checkUser()
      return isSignedIn
    } catch (error) {
      console.error(error);
      throw error;
    }
  }, [checkUser]);

  const login = useCallback(async (email: string, password: string, captchaToken?: string) => {
    try {
      await signIn(email, password, captchaToken)
      await checkUser();
    } catch (error) {
      console.error(error);
      throw error;
    }
  }, [checkUser]);

  const logout = useCallback(async () => {
    try {
      await signOut()

      latestCheckRef.current += 1
      verifiedRef.current = null
      setUser(null);
      setIsCheckingUser(false)
      router.refresh()
    } catch (error) {
      console.error(error);
      showToast('Could not log out. Check your connection and try again.', 'error')
    }
  }, [router]);

  // A new object here re-renders every useUser() consumer.
  const value = useMemo(
    () => ({ user, isCheckingUser, register, login, logout, checkUser }),
    [user, isCheckingUser, register, login, logout, checkUser]
  )

  return (
      <UserContext.Provider value={value}>
          {children}
      </UserContext.Provider>
  );
};

export default UserProvider;

export const useUser = () => useContext(UserContext)
