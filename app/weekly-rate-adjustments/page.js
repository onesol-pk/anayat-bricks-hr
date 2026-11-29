
"use client"

import { useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { createClient } from "@supabase/supabase-js"

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
)

function getFriday(dateValue) {
  const date = new Date(`${dateValue}T12:00:00`)
  const day = date.getDay()
  const difference = day >= 5 ? day - 5 : day + 2
  date.setDate(date.getDate() - difference)
  return date.toISOString().split("T")[0]
}

function getToday() {
  const now = new Date()
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000)
  return local.toISOString().split("T")[0]
}

function formatMoney(value) {
  return new Intl.NumberFormat("en-PK", {
    maximumFractionDigits: 2,
  }).format(Number(value) || 0)
}

export default function WeeklyRateAdjustmentsPage() {
  const router = useRouter()

  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [role, setRole] = useState("")
  const [workers, setWorkers] = useState([])
  const [adjustments, setAdjustments] = useState([])
  const [history, setHistory] = useState([])

  const [workSummary, setWorkSummary] = useState({
  totalBricks: 0,
  originalEarnings: 0,
  averageRate: 0,
  entryCount: 0,
})

const [summaryLoading, setSummaryLoading] = useState(false)

  const [workerId, setWorkerId] = useState("")
  const [weekStart, setWeekStart] = useState(getFriday(getToday()))

useEffect(() => {
  const params = new URLSearchParams(window.location.search)
  const worker = params.get("worker")
  const week = params.get("week")

  if (worker) setWorkerId(worker)
  if (week) setWeekStart(getFriday(week))
}, [])
  const [agreedRate, setAgreedRate] = useState("")
  const [reason, setReason] = useState("")
  const [message, setMessage] = useState("")
  const [errorMessage, setErrorMessage] = useState("")

  const weekEnd = useMemo(() => {
    if (!weekStart) return ""
    const date = new Date(`${weekStart}T12:00:00`)
    date.setDate(date.getDate() + 6)
    return date.toISOString().split("T")[0]
  }, [weekStart])

  const selectedAdjustment = adjustments.find(
    (item) =>
      item.worker_id === workerId &&
      item.week_start === weekStart
  )

  const selectedHistory = history.filter(
    (item) => item.adjustment_id === selectedAdjustment?.id
  )

  async function loadData() {
    setLoading(true)
    setErrorMessage("")

    try {
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser()

      if (authError || !user) {
        router.replace("/login")
        return
      }

      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", user.id)
        .single()

      if (profileError) throw profileError

      const currentRole = String(profile.role || "").toLowerCase()

      if (!["admin", "staff"].includes(currentRole)) {
        router.replace("/login")
        return
      }

      setRole(currentRole)

      const [workersResult, adjustmentsResult, historyResult] =
        await Promise.all([
          supabase
            .from("workers")
            .select("id, name, status")
            .order("name"),

          supabase
            .from("weekly_rate_adjustments")
            .select("*")
            .order("week_start", { ascending: false }),

          supabase
          .from("weekly_rate_adjustment_history")
          .select(`
            *,
            profiles:changed_by (
              name
            )
          `)
          .order("changed_at", { ascending: false }),
        ])

      if (workersResult.error) throw workersResult.error
      if (adjustmentsResult.error) throw adjustmentsResult.error
      if (historyResult.error) throw historyResult.error

      setWorkers(workersResult.data || [])
      setAdjustments(adjustmentsResult.data || [])
      setHistory(historyResult.data || [])
    } catch (error) {
      setErrorMessage(error.message || "Unable to load information.")
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  
async function loadWorkSummary() {
  if (!workerId || !weekStart || !weekEnd) {
  setWorkSummary({
    totalBricks: 0,
    originalEarnings: 0,
    averageRate: 0,
    entryCount: 0,
  })
  setSummaryLoading(false)
  return
}

  setSummaryLoading(true)
  setErrorMessage("")

  try {
    const { data, error } = await supabase
      .from("work_entries")
      .select("bricks, rate_per_1000, total_amount")
      .eq("worker_id", workerId)
      .gte("date", weekStart)
      .lte("date", weekEnd)

    if (error) throw error

    const entries = data || []

    const totalBricks = entries.reduce(
      (sum, entry) => sum + (Number(entry.bricks) || 0),
      0
    )

    const originalEarnings = entries.reduce(
      (sum, entry) => sum + (Number(entry.total_amount) || 0),
      0
    )

    const weightedRate =
      totalBricks > 0
        ? entries.reduce(
            (sum, entry) =>
              sum +
              (Number(entry.bricks) || 0) *
                (Number(entry.rate_per_1000) || 0),
            0
          ) / totalBricks
        : 0

    setWorkSummary({
      totalBricks,
      originalEarnings,
      averageRate: weightedRate,
      entryCount: entries.length,
    })
  } catch (error) {
    setErrorMessage(
      error.message || "Could not load worker work entries."
    )
  } finally {
    setSummaryLoading(false)
  }
}

useEffect(() => {
  loadWorkSummary()
  // eslint-disable-next-line react-hooks/exhaustive-deps
}, [workerId, weekStart, weekEnd])


  async function saveAdjustment(event) {
    event.preventDefault()
    setMessage("")
    setErrorMessage("")

    if (role !== "admin") {
      setErrorMessage("Only Admin can change weekly rates.")
      return
    }

    if (!workerId || !weekStart || agreedRate === "" || !reason.trim()) {
      setErrorMessage("Please complete all fields.")
      return
    }

    if (getFriday(weekStart) !== weekStart) {
      setErrorMessage("Please select a Friday as the week start.")
      return
    }

    const rate = Number(agreedRate)

    if (!Number.isFinite(rate) || rate < 0) {
      setErrorMessage("Please enter a valid rate.")
      return
    }

    const confirmation = confirm(
      `Save the agreed rate of Rs ${formatMoney(rate)} per 1,000 bricks?`
    )

    if (!confirmation) return

    setSaving(true)

    try {
      const { data, error } = await supabase.rpc(
        "save_weekly_rate_adjustment",
        {
          p_worker_id: workerId,
          p_week_start: weekStart,
          p_agreed_rate: rate,
          p_reason: reason.trim(),
        }
      )

      if (error) throw error

      setMessage(
        `Adjustment saved successfully. Revised earnings: Rs ${formatMoney(
          data.revised_earnings
        )}. Peshgi credit: Rs ${formatMoney(data.peshgi_adjustment)}.`
      )

      setAgreedRate("")
      setReason("")

      await loadData()
    } catch (error) {
      setErrorMessage(error.message || "Could not save adjustment.")
    } finally {
      setSaving(false)
    }
  }

  function handleWeekChange(value) {
    setWeekStart(getFriday(value))
  }

  if (loading) {
    return (
      <main className="min-h-screen bg-[#061226] text-white flex items-center justify-center">
        <p className="text-gray-300">Loading weekly rate adjustments...</p>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-[#061226] text-white px-4 py-8 md:px-8">
      <div className="max-w-6xl mx-auto space-y-7">

        <header className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="text-orange-400 uppercase tracking-[0.3em] text-xs">
              Anayat Sons Bricks
            </p>
            <h1 className="text-3xl md:text-4xl font-bold mt-2">
              Weekly Rate Adjustments
            </h1>
            <p className="text-gray-400 mt-2">
              Review and manage agreed worker rates for each settlement week.
            </p>
          </div>

          <button
        onClick={() => router.push("/ledger")}
        className="rounded-xl border border-white/10 bg-white/5 px-5 py-3 hover:bg-white/10"
        >
      Back to Ledger
      </button>
        </header>

        {errorMessage && (
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-red-300">
            {errorMessage}
          </div>
        )}

        {message && (
          <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-emerald-300">
            {message}
          </div>
        )}

        <section className="rounded-3xl border border-white/10 bg-[#0f223a] p-6 space-y-5">
          <div>
            <h2 className="text-xl font-bold">Select Worker and Week</h2>
            <p className="text-gray-400 text-sm mt-1">
              Settlement week runs from Friday to Thursday.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <label className="block text-sm text-gray-400 mb-2">
                Worker
              </label>
              <select
                value={workerId}
                onChange={(e) => setWorkerId(e.target.value)}
                className="w-full rounded-xl bg-[#081a2f] border border-white/10 px-4 py-3"
              >
                <option value="">Select worker</option>
                {workers.map((worker) => (
                  <option key={worker.id} value={worker.id}>
                    {worker.name}
                    {worker.status === "terminated" ? " (Terminated)" : ""}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm text-gray-400 mb-2">
                Select any date in the required week
              </label>
              <input
                type="date"
                value={weekStart}
                onChange={(e) => handleWeekChange(e.target.value)}
                className="w-full rounded-xl bg-[#081a2f] border border-white/10 px-4 py-3"
              />
              <p className="text-sm text-orange-300 mt-2">
                Friday: {weekStart} — Thursday: {weekEnd}
              </p>
            </div>
          </div>
        </section>

        
<section className="rounded-3xl border border-white/10 bg-[#0f223a] p-6 space-y-4">
  <div>
    <h2 className="text-xl font-bold">Original Work Summary</h2>
    <p className="text-sm text-gray-400 mt-1">
      Based on existing Work Entries for the selected week.
    </p>
  </div>

  {summaryLoading ? (
    <p className="text-gray-400">Calculating work summary...</p>
  ) : (
    <>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div>
          <p className="text-sm text-gray-400">Total Bricks</p>
          <p className="text-xl font-bold">
            {formatMoney(workSummary.totalBricks)}
          </p>
        </div>

        <div>
          <p className="text-sm text-gray-400">Work Entries</p>
          <p className="text-xl font-bold">
            {workSummary.entryCount}
          </p>
        </div>

        <div>
          <p className="text-sm text-gray-400">Original Earnings</p>
          <p className="text-xl font-bold">
            Rs {formatMoney(workSummary.originalEarnings)}
          </p>
        </div>

        <div>
          <p className="text-sm text-gray-400">Weighted Average Rate</p>
          <p className="text-xl font-bold text-orange-300">
            Rs {formatMoney(workSummary.averageRate)}
          </p>
          <p className="text-xs text-gray-500">Per 1,000 bricks</p>
        </div>
      </div>

      {workSummary.entryCount === 0 && (
        <p className="text-amber-300 text-sm">
          No Work Entries found for this worker during the selected week.
        </p>
      )}
    </>
  )}
</section>


        {selectedAdjustment && (
          <section className="rounded-3xl border border-emerald-500/20 bg-[#0f223a] p-6 space-y-4">
            <h2 className="text-xl font-bold">Saved Adjustment</h2>

            <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
              <div>
                <p className="text-gray-400 text-sm">Total Bricks</p>
                <p className="text-xl font-bold">
                  {formatMoney(selectedAdjustment.total_bricks)}
                </p>
              </div>

              <div>
                <p className="text-gray-400 text-sm">Original Average Rate</p>
                <p className="text-xl font-bold">
                  Rs {formatMoney(selectedAdjustment.original_average_rate)}
                </p>
              </div>

              <div>
                <p className="text-gray-400 text-sm">Agreed Rate</p>
                <p className="text-xl font-bold text-orange-300">
                  Rs {formatMoney(selectedAdjustment.agreed_rate)}
                </p>
              </div>

              <div>
                <p className="text-gray-400 text-sm">Original Earnings</p>
                <p className="text-xl font-bold">
                  Rs {formatMoney(selectedAdjustment.original_earnings)}
                </p>
              </div>

              <div>
                <p className="text-gray-400 text-sm">Revised Earnings</p>
                <p className="text-xl font-bold text-emerald-300">
                  Rs {formatMoney(selectedAdjustment.revised_earnings)}
                </p>
              </div>

              <div>
                <p className="text-gray-400 text-sm">Peshgi Credit</p>
                <p className="text-xl font-bold text-orange-300">
                  Rs {formatMoney(selectedAdjustment.peshgi_adjustment)}
                </p>
              </div>
            </div>

            <p className="text-sm text-gray-400">
              Reason: {selectedAdjustment.reason}
            </p>
          </section>
        )}

        {role === "admin" && (
          <section className="rounded-3xl border border-orange-500/20 bg-[#0f223a] p-6">
            <h2 className="text-xl font-bold mb-2">
              {selectedAdjustment ? "Revise Agreed Rate" : "Create Weekly Rate Adjustment"}
            </h2>

            <p className="text-sm text-gray-400 mb-5">
              Saving a revised rate reverses the previous Peshgi credit before
              applying the new amount.
            </p>

            <form onSubmit={saveAdjustment} className="space-y-5">
              <div>
                <label className="block text-sm text-gray-400 mb-2">
                  Agreed Rate per 1,000 Bricks (Rs)
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={agreedRate}
                  onChange={(e) => setAgreedRate(e.target.value)}
                  placeholder="Enter agreed rate"
                  className="w-full rounded-xl bg-[#081a2f] border border-white/10 px-4 py-3"
                  required
                />
              </div>

              <div>
                <label className="block text-sm text-gray-400 mb-2">
                  Reason for Adjustment
                </label>
                <textarea
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Enter reason for the agreed rate"
                  rows={3}
                  className="w-full rounded-xl bg-[#081a2f] border border-white/10 px-4 py-3"
                  required
                />
              </div>

              <button
                type="submit"
                disabled={saving || !workerId || workSummary.totalBricks <= 0}
                className="rounded-xl bg-orange-500 px-6 py-3 font-bold text-white hover:bg-orange-600 disabled:opacity-50"
              >
                {saving ? "Saving..." : selectedAdjustment ? "Update Agreed Rate" : "Save Agreed Rate"}
              </button>
            </form>
          </section>
        )}

        <section className="rounded-3xl border border-white/10 bg-[#0f223a] p-6">
          <h2 className="text-xl font-bold mb-4">All Weekly Adjustments</h2>

          {adjustments.length === 0 ? (
            <p className="text-gray-400">No weekly rate adjustments recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="text-gray-400 border-b border-white/10">
                  <tr>
                    <th className="py-3 pr-4">Worker</th>
                    <th className="py-3 pr-4">Week</th>
                    <th className="py-3 pr-4">Original Rate</th>
                    <th className="py-3 pr-4">Agreed Rate</th>
                    <th className="py-3 pr-4">Peshgi Credit</th>
                  </tr>
                </thead>
                <tbody>
                  {adjustments.map((item) => (
                    <tr
                      key={item.id}
                      onClick={() => {
                        setWorkerId(item.worker_id)
                        setWeekStart(item.week_start)
                      }}
                      className="border-b border-white/5 hover:bg-white/5 cursor-pointer"
                    >
                      <td className="py-3 pr-4">
                        {workers.find((w) => w.id === item.worker_id)?.name || "Worker"}
                      </td>
                      <td className="py-3 pr-4">
                        {item.week_start} to {item.week_end}
                      </td>
                      <td className="py-3 pr-4">
                        Rs {formatMoney(item.original_average_rate)}
                      </td>
                      <td className="py-3 pr-4">
                        Rs {formatMoney(item.agreed_rate)}
                      </td>
                      <td className="py-3 pr-4">
                        Rs {formatMoney(item.peshgi_adjustment)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        
{selectedAdjustment && (
  <section className="rounded-3xl border border-white/10 bg-[#0f223a] p-6">
    <h2 className="text-xl font-bold mb-4">Adjustment Audit History</h2>

    {selectedHistory.length === 0 ? (
      <p className="text-gray-400">No history available.</p>
    ) : (
      <div className="space-y-4">
        {selectedHistory.map((item) => {
          const oldValues = item.old_values || null
          const newValues = item.new_values || {}

          const formatAuditNumber = (value, decimals = 0) =>
            Number(value ?? 0).toLocaleString("en-PK", {
              minimumFractionDigits: decimals,
              maximumFractionDigits: decimals,
            })

          const fields = [
            {
              label: "Total Bricks",
              oldValue: oldValues?.total_bricks,
              newValue: newValues.total_bricks,
            },
            {
              label: "Original Average Rate / 1,000",
              oldValue: oldValues?.original_average_rate,
              newValue: newValues.original_average_rate,
              decimals: 2,
            },
            {
              label: "Agreed Rate / 1,000",
              oldValue: oldValues?.agreed_rate,
              newValue: newValues.agreed_rate,
            },
            {
              label: "Original Earnings",
              oldValue: oldValues?.original_earnings,
              newValue: newValues.original_earnings,
            },
            {
              label: "Revised Earnings",
              oldValue: oldValues?.revised_earnings,
              newValue: newValues.revised_earnings,
            },
            {
              label: "Earnings Difference",
              oldValue: oldValues?.earnings_difference,
              newValue: newValues.earnings_difference,
            },
            {
              label: "Peshgi Credit",
              oldValue: oldValues?.peshgi_adjustment,
              newValue: newValues.peshgi_adjustment,
            },
          ]

          return (
            <div
              key={item.id}
              className="rounded-xl bg-[#081a2f] border border-white/5 p-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold">
                  {item.action === "INSERT"
                    ? "Adjustment Created"
                    : "Adjustment Updated"}
                </p>

                <span className="text-xs rounded-full bg-blue-500/15 text-blue-300 px-3 py-1">
                  {item.action}
                </span>
              </div>

              <p className="text-sm text-gray-400 mt-1">
                {new Date(item.changed_at).toLocaleString("en-PK")}
              </p>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
                <div className="rounded-lg bg-white/5 p-3">
                  <h3 className="font-semibold text-gray-300 mb-3">
                    Previous Values
                  </h3>

                  {!oldValues ? (
                    <p className="text-sm text-gray-400">
                      No previous adjustment — this was the first adjustment.
                    </p>
                  ) : (
                    <div className="space-y-2 text-sm">
                      {fields.map((field) => (
                        <div
                          key={field.label}
                          className="flex justify-between gap-3"
                        >
                          <span className="text-gray-400">{field.label}</span>
                          <span className="text-white text-right">
                            {field.oldValue == null
                            ? "—"
                            : field.label === "Total Bricks"
                              ? formatAuditNumber(field.oldValue)
                              : `Rs ${formatAuditNumber(
                                  field.oldValue,
                                  field.decimals || 0
                            )}`}
                          </span>
                        </div>
                      ))}
                      <p className="text-gray-400 pt-2 border-t border-white/10">
                        Reason: {oldValues.reason || "—"}
                      </p>
                    </div>
                  )}
                </div>

                <div className="rounded-lg bg-white/5 p-3">
                  <h3 className="font-semibold text-green-400 mb-3">
                    Saved Values
                  </h3>

                  <div className="space-y-2 text-sm">
                    {fields.map((field) => (
                      <div
                        key={field.label}
                        className="flex justify-between gap-3"
                      >
                        <span className="text-gray-400">{field.label}</span>
                        <span className="text-white text-right">
                          {field.newValue == null
                          ? "—"
                          : field.label === "Total Bricks"
                            ? formatAuditNumber(field.newValue)
                            : `Rs ${formatAuditNumber(
                                field.newValue,
                                field.decimals || 0
                            )}`}
                        </span>
                      </div>
                    ))}

                    <p className="text-gray-400 pt-2 border-t border-white/10">
                      Reason: {newValues.reason || "—"}
                    </p>
                  </div>
                </div>
              </div>

              <p className="text-xs text-gray-500 mt-3">
                Changed by: {item.profiles?.name || "Admin name unavailable"}
              </p>
            </div>
          )
        })}
      </div>
    )}
  </section>
)}


        <p className="text-xs text-gray-500 text-center">
          Original Work Entry rates are not changed by this page.
        </p>
      </div>
    </main>
  )
}
