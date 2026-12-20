"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { usePathname, useRouter } from "next/navigation"
import { supabase } from "../lib/supabase"

const INACTIVITY_LIMIT_MS = 30 * 60 * 1000
const WARNING_BEFORE_MS = 2 * 60 * 1000
const VERIFY_EVERY_MS = 60 * 1000

export default function AuthGuard({ children }) {
  const pathname = usePathname()
  const router = useRouter()
  const lastActivityRef = useRef(Date.now())
  const checkingRef = useRef(false)
  const [status, setStatus] = useState("checking")
  const [remaining, setRemaining] = useState(INACTIVITY_LIMIT_MS)

  const goToLogin = useCallback(async (reason = "session-ended") => {
    try { await supabase.auth.signOut() } catch (_) {}
    setStatus("redirecting")
    router.replace(`/login?reason=${reason}`)
  }, [router])

  const verifyAccess = useCallback(async () => {
    if (checkingRef.current) return false
    checkingRef.current = true
    try {
      const { data: { user }, error } = await supabase.auth.getUser()
      if (error || !user) {
        await goToLogin("login-required")
        return false
      }

      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", user.id)
        .maybeSingle()

      if (profileError || !profile || !["admin", "staff"].includes(String(profile.role || "").toLowerCase())) {
        await goToLogin("access-denied")
        return false
      }

      const isStaffRoute = pathname === "/staff" || pathname.startsWith("/staff/")
      const role = String(profile.role).toLowerCase()
      if (isStaffRoute && role !== "staff" && role !== "admin") {
        await goToLogin("access-denied")
        return false
      }
      if (!isStaffRoute && role !== "admin") {
        router.replace("/staff")
        return false
      }

      setStatus("ready")
      return true
    } catch (_) {
      await goToLogin("login-required")
      return false
    } finally {
      checkingRef.current = false
    }
  }, [goToLogin, pathname, router])

  useEffect(() => {
    if (pathname === "/login" || pathname.startsWith("/login/")) {
      setStatus("public")
      return
    }
    setStatus("checking")
    lastActivityRef.current = Date.now()
    verifyAccess()
  }, [pathname, verifyAccess])

  useEffect(() => {
    if (status !== "ready") return

    let lastRecorded = 0
    const recordActivity = () => {
      const now = Date.now()
      if (now - lastRecorded < 1000) return
      lastRecorded = now
      lastActivityRef.current = now
    }
    const activityEvents = ["pointerdown", "keydown", "mousemove", "touchstart", "scroll"]
    activityEvents.forEach((event) => window.addEventListener(event, recordActivity, { passive: true }))

    const timer = window.setInterval(async () => {
      const elapsed = Date.now() - lastActivityRef.current
      const timeLeft = Math.max(0, INACTIVITY_LIMIT_MS - elapsed)
      setRemaining(timeLeft)
      if (timeLeft <= 0) {
        window.clearInterval(timer)
        await goToLogin("inactivity")
        return
      }
      if (elapsed > 0 && Math.floor(elapsed / VERIFY_EVERY_MS) !== Math.floor((elapsed - 1000) / VERIFY_EVERY_MS)) {
        await verifyAccess()
      }
    }, 1000)

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        const elapsed = Date.now() - lastActivityRef.current
        if (elapsed >= INACTIVITY_LIMIT_MS) goToLogin("inactivity")
        else verifyAccess()
      }
    }
    document.addEventListener("visibilitychange", handleVisibility)

    return () => {
      window.clearInterval(timer)
      activityEvents.forEach((event) => window.removeEventListener(event, recordActivity))
      document.removeEventListener("visibilitychange", handleVisibility)
    }
  }, [status, goToLogin, verifyAccess])

  if (status === "public") return children
  if (status !== "ready") {
    return (
      <main className="min-h-screen bg-[#061226] text-white flex items-center justify-center">
        <p className="text-gray-300">Checking your secure session...</p>
      </main>
    )
  }

  const showWarning = remaining <= WARNING_BEFORE_MS
  const minutes = Math.floor(remaining / 60000)
  const seconds = Math.floor((remaining % 60000) / 1000)

  return (
    <>
      {children}
      {showWarning && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-labelledby="session-warning-title">
          <div className="w-full max-w-md rounded-2xl border border-orange-500/40 bg-[#0b1d33] p-6 text-white shadow-2xl">
            <h2 id="session-warning-title" className="text-xl font-semibold">Session about to expire</h2>
            <p className="mt-3 text-gray-300">You will be logged out after 30 minutes of inactivity.</p>
            <p className="mt-2 text-orange-300">Automatic logout in {minutes}:{String(seconds).padStart(2, "0")}.</p>
            <button
              type="button"
              onClick={() => { lastActivityRef.current = Date.now(); setRemaining(INACTIVITY_LIMIT_MS) }}
              className="mt-5 w-full rounded-lg bg-orange-500 px-4 py-3 font-semibold text-white hover:bg-orange-600"
            >Stay Logged In
            </button>
          </div>
        </div>
      )}
    </>
  )
}
