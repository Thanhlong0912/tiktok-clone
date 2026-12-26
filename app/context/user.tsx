"use client"

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, ReactNode } from 'react';
import { supabase } from "@/libs/supabase"
import { User, UserContextTypes } from '../types';
import { useRouter } from 'next/navigation';
import { usePostStore } from '../stores/post';
import { readAuthUser, shouldCheckUser, type VerifiedUser } from '../utils/authUser';
import { setHasViewer } from '../utils/feed';
import useGetProfileByUserId from '../hooks/useGetProfileByUserId';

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
      const authUser = await readAuthUser(supabase.auth)
      // undefined: the server could not be reached. Whoever was signed in a
      // moment ago still is.
      if (isStale() || authUser === undefined) return
      if (!authUser) {
        verifiedRef.current = null
        setUser(null)
        return
      }

      const profile = await useGetProfileByUserId(authUser.id).catch((error) => {
        console.error(error)
        return null
      })
      if (isStale()) return
      if (profile) verifiedRef.current = { id: authUser.id, at: Date.now() }

      setUser((current) => {
        // Signed in, but the profile did not load: keep the one on screen.
        if (!profile && current?.id === authUser.id) return current

        return {
          id: authUser.id,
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
    checkUser()

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      // From the event, not from `user`: this is the session requests are sent
      // with, and it is known before the profile has loaded.
      usePostStore.getState().setViewer(session?.user.id ?? null)
      setHasViewer(Boolean(session))
      if (shouldCheckUser(event, session?.user.id, verifiedRef.current, Date.now())) checkUser()
    })

    return () => subscription.unsubscribe()
  }, [checkUser]);

  const register = useCallback(async (name: string, email: string, password: string) => {

    try {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { data: { name } },
      })

      if (error) throw error

      // The profile row is created by the on_auth_user_created trigger.
      if (!data.session) {
        throw new Error('Please confirm your email address before logging in.')
      }

      await checkUser()

    } catch (error) {
      console.error(error);
      throw error;
    }
  }, [checkUser]);

  const login = useCallback(async (email: string, password: string) => {
    try {
      const { error } = await supabase.auth.signInWithPassword({ email, password })

      if (error) throw error

      await checkUser();
    } catch (error) {
      console.error(error);
      throw error;
    }
  }, [checkUser]);

  const logout = useCallback(async () => {
    try {
      const { error } = await supabase.auth.signOut()

      if (error) throw error

      latestCheckRef.current += 1
      verifiedRef.current = null
      setUser(null);
      setIsCheckingUser(false)
      router.refresh()
    } catch (error) {
      console.error(error);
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
