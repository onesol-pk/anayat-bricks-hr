"use client"

import Link from "next/link"
import { useEffect, useMemo, useRef, useState } from "react"
import { usePathname, useRouter } from "next/navigation"
import { createClient } from "@supabase/supabase-js"

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
)

const LABOUR_SECTIONS = [
  {
    key: "patheer",
    title: "Patheer",
    subtitle: "New bricks laid",
    brickTypes: ["gutka", "tile", "special"],
    accent: "text-orange-300",
  },
  {
    key: "bharai",
    title: "Bharai",
    subtitle: "Bricks added to kiln",
    brickTypes: ["gutka", "tile", "special"],
    accent: "text-emerald-300",
  },
  {
    key: "nakasi",
    title: "Nakasi",
    subtitle: "Sorted bricks out of kiln",
    brickTypes: ["awal", "dome", "tirak", "tile", "special", "kachi kali"],
    accent: "text-sky-300",
  },
  {
    key: "loading",
    title: "Loading",
    subtitle: "Dispatched bricks",
    brickTypes: ["awal", "dome", "tirak", "tile", "special", "kachi kali"],
    accent: "text-violet-300",
  },
]

const KACHA_TYPES = ["gutka", "special", "tile"]
const FINISHED_TYPES = ["awal", "dome", "tirak", "tile", "special", "kachi kali"]

const MENU_GROUPS = [
  { title: "Overview", items: [{ href: "/admin", label: "Dashboard" }] },
  {
    title: "Operations",
    items: [
      { href: "/workers", label: "Workers" },
      { href: "/work-entry", label: "Work Entry" },
      { href: "/ledger", label: "Ledger" },
      { href: "/sale", label: "Sale" },
    ],
  },
  {
    title: "Customers",
    items: [
      { href: "/customers", label: "Customers" },
      { href: "/customer-payments", label: "Customer Payments" },
    ],
  },
  {
    title: "Financials",
    items: [
      { href: "/advances", label: "Advances" },
      { href: "/additions", label: "Additions" },
      { href: "/deductions", label: "Deductions" },
      { href: "/expenses", label: "Expenses" },
      { href: "/income", label: "Income" },
      { href: "/rokar", label: "Rokar" },
    ],
  },
]

function getTodayDateInput() {
  const now = new Date()
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000)
  return local.toISOString().split("T")[0]
}

function formatNumber(value) {
  return new Intl.NumberFormat("en-PK", { maximumFractionDigits: 0 }).format(
    Math.round(Number(value) || 0)
  )
}

function titleCase(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase())
}

function emptyReport() {
  return Object.fromEntries(
    LABOUR_SECTIONS.map((section) => [
      section.key,
      Object.fromEntries(
        section.brickTypes.map((type) => [type, { bricks: 0, amount: 0, entries: 0 }])
      ),
    ])
  )
}

function sumBy(items, getter) {
  return items.reduce((sum, item) => sum + (Number(getter(item)) || 0), 0)
}

async function fetchAllPages(buildQuery) {
  const pageSize = 1000
  let offset = 0
  let allRows = []

  while (true) {
    const { data, error } = await buildQuery().range(offset, offset + pageSize - 1)
    if (error) throw error
    const rows = data || []
    allRows = allRows.concat(rows)
    if (rows.length < pageSize) break
    offset += pageSize
  }

  return allRows
}

function getSalesSummary(sales) {
  const groups = new Map()

  sales.forEach((sale) => {
    const key = sale.sale_group_id || `sale-row-${sale.id}`
    const current = groups.get(key) || {
      total: 0,
      paidCandidates: [],
      quantity: 0,
    }
    current.total += Number(sale.total_amount) || 0
    current.quantity += Number(sale.quantity) || 0
    current.paidCandidates.push(Number(sale.paid_amount) || 0)
    groups.set(key, current)
  })

  const grouped = [...groups.values()]
  const totalAmount = sumBy(grouped, (group) => group.total)
  const amountReceived = sumBy(grouped, (group) =>
    group.paidCandidates.length ? Math.max(...group.paidCandidates) : 0
  )
  const quantitySold = sumBy(grouped, (group) => group.quantity)

  return {
    totalAmount,
    amountReceived,
    quantitySold,
    outstanding: totalAmount - amountReceived,
  }
}

export default function AdminDashboard() {
  const router = useRouter()
  const pathname = usePathname()
  const closeTimerRef = useRef(null)
  const todayDate = useMemo(() => getTodayDateInput(), [])

  const [drawerMounted, setDrawerMounted] = useState(false)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [dateFrom, setDateFrom] = useState(todayDate)
  const [dateTo, setDateTo] = useState(todayDate)
  const [appliedRange, setAppliedRange] = useState({ from: todayDate, to: todayDate })
  const [loading, setLoading] = useState(true)
  const [workEntries, setWorkEntries] = useState([])
  const [sales, setSales] = useState([])
  const [expenses, setExpenses] = useState([])
  const [workersCount, setWorkersCount] = useState(0)

  function openDrawer() {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current)
      closeTimerRef.current = null
    }
    setDrawerMounted(true)
    requestAnimationFrame(() => setDrawerOpen(true))
  }

  function closeDrawer() {
    setDrawerOpen(false)
    closeTimerRef.current = setTimeout(() => setDrawerMounted(false), 260)
  }

  useEffect(() => {
    fetchDashboard(todayDate, todayDate)
    return () => {
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function fetchDashboard(fromDate = dateFrom, toDate = dateTo) {
    const rangeFrom = fromDate <= toDate ? fromDate : toDate
    const rangeTo = fromDate <= toDate ? toDate : fromDate
    setLoading(true)

    try {
      // Pull work and sales history through the selected end date so stock is a
      // historical closing balance, while the UI summaries use the chosen range.
      const [allWorkEntries, allSales, periodExpenses, workersRes] = await Promise.all([
        fetchAllPages(() =>
          supabase
            .from("work_entries")
            .select("id, worker_id, date, created_at, worker_type, brick_type, bricks, rate_per_1000, total_amount")
            .lte("date", rangeTo)
            .order("date", { ascending: true })
        ),
        fetchAllPages(() =>
          supabase
            .from("sales")
            .select("id, sale_group_id, brick_type, quantity, total_amount, paid_amount, sale_date")
            .lte("sale_date", rangeTo)
            .order("sale_date", { ascending: true })
        ),
        fetchAllPages(() =>
          supabase
            .from("expenses")
            .select("id, expense_type, amount, expense_date")
            .gte("expense_date", rangeFrom)
            .lte("expense_date", rangeTo)
            .order("expense_date", { ascending: false })
        ),
        supabase.from("workers").select("id"),
      ])

      if (workersRes.error) throw workersRes.error

      setWorkEntries(allWorkEntries)
      setSales(allSales)
      setExpenses(periodExpenses)
      setWorkersCount(workersRes.data?.length || 0)
      setAppliedRange({ from: rangeFrom, to: rangeTo })
    } catch (error) {
      alert(error.message || "Failed to load dashboard")
    } finally {
      setLoading(false)
    }
  }

  async function handleLogout() {
    const { error } = await supabase.auth.signOut()
    if (error) {
      alert(error.message)
      return
    }
    router.push("/login")
    router.refresh()
  }

  function handleSubmit(event) {
    event.preventDefault()
    fetchDashboard(dateFrom, dateTo)
  }

  function handleToday() {
    const today = getTodayDateInput()
    setDateFrom(today)
    setDateTo(today)
    fetchDashboard(today, today)
  }

  const dashboardData = useMemo(() => {
    const { from, to } = appliedRange
    const periodWork = workEntries.filter((entry) => entry.date >= from && entry.date <= to)
    const periodSales = sales.filter((sale) => sale.sale_date >= from && sale.sale_date <= to)

    const report = emptyReport()
    periodWork.forEach((entry) => {
      const workerType = String(entry.worker_type || "").toLowerCase()
      const brickType = String(entry.brick_type || "").toLowerCase()
      if (!report[workerType]?.[brickType]) return
      report[workerType][brickType].bricks += Number(entry.bricks) || 0
      report[workerType][brickType].amount += Number(entry.total_amount) || 0
      report[workerType][brickType].entries += 1
    })

    const stockWork = workEntries.reduce(
      (acc, entry) => {
        const workerType = String(entry.worker_type || "").toLowerCase()
        const brickType = String(entry.brick_type || "").toLowerCase()
        const qty = Number(entry.bricks) || 0
        if (workerType === "patheer" && KACHA_TYPES.includes(brickType)) {
          acc.patheer[brickType] += qty
        }
        if (workerType === "bharai" && KACHA_TYPES.includes(brickType)) {
          acc.bharaiByType[brickType] += qty
          acc.bharaiTotal += qty
        }
        if (workerType === "nakasi" && FINISHED_TYPES.includes(brickType)) {
          acc.nakasiByType[brickType] += qty
          acc.nakasiTotal += qty
        }
        return acc
      },
      {
        patheer: Object.fromEntries(KACHA_TYPES.map((type) => [type, 0])),
        bharaiByType: Object.fromEntries(KACHA_TYPES.map((type) => [type, 0])),
        bharaiTotal: 0,
        nakasiByType: Object.fromEntries(FINISHED_TYPES.map((type) => [type, 0])),
        nakasiTotal: 0,
      }
    )

    const stockSales = sales.reduce(
      (acc, sale) => {
        const brickType = String(sale.brick_type || "").toLowerCase()
        if (FINISHED_TYPES.includes(brickType)) {
          acc[brickType] += Number(sale.quantity) || 0
        }
        return acc
      },
      Object.fromEntries(FINISHED_TYPES.map((type) => [type, 0]))
    )

    const kachaByType = Object.fromEntries(
      KACHA_TYPES.map((type) => [type, stockWork.patheer[type] - stockWork.bharaiByType[type]])
    )
    const bhattaTotal = stockWork.bharaiTotal - stockWork.nakasiTotal
    const finishedByType = Object.fromEntries(
      FINISHED_TYPES.map((type) => [type, stockWork.nakasiByType[type] - stockSales[type]])
    )

    const stock = {
      kachaByType,
      kachaTotal: sumBy(Object.values(kachaByType), (value) => value),
      bhattaTotal,
      finishedByType,
      finishedTotal: sumBy(Object.values(finishedByType), (value) => value),
    }

    const salesSummary = getSalesSummary(periodSales)
    const totalExpenses = sumBy(expenses, (expense) => expense.amount)
    const expenseBreakdownMap = expenses.reduce((acc, expense) => {
      const key = titleCase(expense.expense_type || "Uncategorised")
      acc[key] = (acc[key] || 0) + (Number(expense.amount) || 0)
      return acc
    }, {})
    const expenseBreakdown = Object.entries(expenseBreakdownMap).sort((a, b) => b[1] - a[1])
    const patheerProduction = sumBy(Object.values(report.patheer), (item) => item.bricks)
    const totalExpenseTransactions = expenses.length

    return {
      report,
      stock,
      salesSummary,
      totalExpenses,
      expenseBreakdown,
      totalExpenseTransactions,
      patheerProduction,
      totalSales: salesSummary.totalAmount,
      netCashMovement: salesSummary.amountReceived - totalExpenses,
    }
  }, [workEntries, sales, expenses, appliedRange])

  function DrawerMenu() {
    return (
      <div className="flex h-full flex-col">
        <div className="border-b border-white/10 px-5 py-5">
          <Link href="/admin" onClick={closeDrawer} className="block">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-orange-500/20 bg-orange-500/15">
                <span className="text-xl text-orange-300">🧱</span>
              </div>
              <div>
                <p className="text-sm uppercase tracking-[0.25em] text-gray-400">Anayat Sons Bricks</p>
                <h2 className="text-lg font-bold text-white">Dashboard</h2>
              </div>
            </div>
          </Link>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto px-4 py-5">
          {MENU_GROUPS.map((group) => (
            <div key={group.title}>
              <p className="mb-3 px-2 text-xs uppercase tracking-[0.25em] text-gray-500">{group.title}</p>
              <div className="space-y-1">
                {group.items.map((item) => {
                  const isActive = item.href === "/admin" ? pathname === "/admin" : pathname?.startsWith(item.href)
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={closeDrawer}
                      className={`flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 transition ${
                        isActive
                          ? "border-orange-500/25 bg-orange-500/15 text-orange-200"
                          : "border-white/10 bg-white/5 text-gray-200 hover:bg-white/10"
                      }`}
                    >
                      <span className="font-medium">{item.label}</span>
                      <span className="text-xs text-gray-400">→</span>
                    </Link>
                  )
                })}
              </div>
            </div>
          ))}
        </div>

        <div className="border-t border-white/10 p-4">
          <button onClick={handleLogout} className="w-full rounded-2xl border border-rose-500/20 bg-rose-500/15 px-4 py-3 font-semibold text-rose-200 transition hover:bg-rose-500/20">
            Logout
          </button>
        </div>
      </div>
    )
  }

  const cardClass = "rounded-2xl border border-white/10 bg-[#0f223a] p-4 shadow-lg"
  const innerClass = "rounded-xl border border-white/10 bg-white/[0.04] p-3"

  return (
    <div className="min-h-screen bg-[#061226] text-white lg:flex">
      <aside className="fixed left-0 top-0 z-40 hidden h-screen w-64 border-r border-white/10 bg-[#081a2f] lg:flex">
        <DrawerMenu />
      </aside>

      <div className="flex-1 lg:ml-64">
        <header className="sticky top-0 z-40 border-b border-white/10 bg-[#061226]/95 backdrop-blur-xl">
          <div className="flex items-center justify-between px-4 py-3 md:px-6">
            <button onClick={openDrawer} className="rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xl leading-none transition hover:bg-white/10 lg:hidden" aria-label="Open menu">☰</button>
            <div className="flex-1 text-center">
              <p className="mb-1 text-[10px] uppercase tracking-[0.3em] text-orange-400">Anayat Sons Bricks</p>
              <h1 className="text-sm font-bold sm:text-base">248 R.B, Dalowal, Samundri Road, Faisalabad</h1>
            </div>
            <button onClick={handleLogout} className="rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm transition hover:bg-white/10">Logout</button>
          </div>
        </header>

        {drawerMounted && (
          <div className="fixed inset-0 z-50 lg:hidden">
            <button aria-label="Close sidebar overlay" className={`absolute inset-0 bg-black/60 transition-opacity duration-300 ${drawerOpen ? "opacity-100" : "opacity-0"}`} onClick={closeDrawer} />
            <aside className={`absolute left-0 top-0 h-full w-[88%] max-w-sm border-r border-white/10 bg-[#081a2f] shadow-2xl transition-transform duration-300 ease-out ${drawerOpen ? "translate-x-0" : "-translate-x-full"}`}>
              <div className="flex items-center justify-between border-b border-white/10 p-4">
                <div>
                  <p className="text-xs uppercase tracking-[0.25em] text-gray-400">Kiln Ops</p>
                  <h2 className="text-lg font-bold">Menu</h2>
                </div>
                <button onClick={closeDrawer} className="rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-xl leading-none transition hover:bg-white/10" aria-label="Close menu">✕</button>
              </div>
              <DrawerMenu />
            </aside>
          </div>
        )}

        <main className="px-3 py-4 md:px-6 md:py-5">
          <div className="mx-auto max-w-[1600px] space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">Dashboard</h2>
                <p className="mt-1 text-sm text-gray-400">Production, stock, sales and expense overview.</p>
              </div>
              <p className="text-xs text-gray-500">Workers tracked: {formatNumber(workersCount)}</p>
            </div>

            <section className="rounded-2xl border border-white/10 bg-[#0f223a] p-4 shadow-lg">
              <form onSubmit={handleSubmit} className="flex flex-col gap-3 lg:flex-row lg:items-end">
                <div className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="text-xs text-gray-400">
                    FROM
                    <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="mt-1 w-full rounded-xl border border-white/10 bg-[#081a2f] px-3 py-2.5 text-sm text-white outline-none focus:border-orange-500" />
                  </label>
                  <label className="text-xs text-gray-400">
                    TO
                    <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="mt-1 w-full rounded-xl border border-white/10 bg-[#081a2f] px-3 py-2.5 text-sm text-white outline-none focus:border-orange-500" />
                  </label>
                </div>
                <div className="flex gap-2">
                  <button type="submit" disabled={loading} className="rounded-xl bg-orange-500 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-orange-400 disabled:opacity-60">{loading ? "Loading…" : "Apply Filter"}</button>
                  <button type="button" onClick={handleToday} disabled={loading} className="rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm font-semibold text-gray-200 transition hover:bg-white/10 disabled:opacity-60">Today</button>
                </div>
                <div className="text-xs text-gray-500 lg:ml-auto lg:text-right">
                  <p>Activity: {appliedRange.from} → {appliedRange.to}</p>
                  <p>Stock position as of {appliedRange.to}</p>
                </div>
              </form>
            </section>

            <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
              {[
                { label: "Total Production", value: formatNumber(dashboardData.patheerProduction), suffix: "bricks laid", color: "text-orange-300" },
                { label: "Total Sales", value: `Rs ${formatNumber(dashboardData.totalSales)}`, suffix: "sale value", color: "text-sky-300" },
                { label: "Total Expenses", value: `Rs ${formatNumber(dashboardData.totalExpenses)}`, suffix: "recorded expenses", color: "text-rose-300" },
                { label: "Net Cash Movement", value: `Rs ${formatNumber(dashboardData.netCashMovement)}`, suffix: "received − expenses", color: dashboardData.netCashMovement >= 0 ? "text-emerald-300" : "text-rose-300" },
              ].map((item) => (
                <div key={item.label} className={cardClass}>
                  <p className="text-xs font-medium text-gray-400 sm:text-sm">{item.label}</p>
                  <p className={`mt-2 break-words text-xl font-bold tabular-nums sm:text-2xl ${item.color}`}>{item.value}</p>
                  <p className="mt-1 text-[11px] text-gray-500">{item.suffix}</p>
                </div>
              ))}
            </section>

            <section className="space-y-3">
              <div className="flex items-end justify-between">
                <div>
                  <h3 className="text-lg font-bold">Labour Activity</h3>
                  <p className="text-xs text-gray-500">Quantities and earnings during the selected period.</p>
                </div>
                <span className="text-xs text-gray-500">4 work groups</span>
              </div>
              <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
                {LABOUR_SECTIONS.map((section) => {
                  const sectionData = dashboardData.report[section.key]
                  const sectionTotal = sumBy(Object.values(sectionData), (item) => item.bricks)
                  const sectionAmount = sumBy(Object.values(sectionData), (item) => item.amount)
                  const sectionEntries = sumBy(Object.values(sectionData), (item) => item.entries)
                  return (
                    <section key={section.key} className={cardClass}>
                      <div className="mb-3 flex items-start justify-between gap-3">
                        <div>
                          <h4 className={`text-base font-bold ${section.accent}`}>{section.title}</h4>
                          <p className="text-xs text-gray-500">{section.subtitle}</p>
                        </div>
                        <div className="text-right">
                          <p className="text-lg font-bold tabular-nums">{formatNumber(sectionTotal)}</p>
                          <p className="text-[11px] text-gray-500">{formatNumber(sectionEntries)} entries</p>
                        </div>
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        {section.brickTypes.map((type) => {
                          const item = sectionData[type]
                          return (
                            <div key={type} className={innerClass}>
                              <p className="truncate text-[10px] uppercase tracking-wide text-gray-500">{titleCase(type)}</p>
                              <p className="mt-1 text-sm font-semibold tabular-nums sm:text-base">{formatNumber(item.bricks)}</p>
                              <p className="mt-1 text-[10px] text-gray-500">{formatNumber(item.entries)} rec</p>
                            </div>
                          )
                        })}
                      </div>
                      <div className="mt-3 flex items-center justify-between border-t border-white/10 pt-2 text-xs">
                        <span className="text-gray-500">Total labour amount</span>
                        <span className="font-semibold text-gray-200">Rs {formatNumber(sectionAmount)}</span>
                      </div>
                    </section>
                  )
                })}
              </div>
            </section>

            <section className="space-y-3">
              <div className="flex items-end justify-between">
                <div>
                  <h3 className="text-lg font-bold">Stock Position</h3>
                  <p className="text-xs text-gray-500">Closing balances calculated up to {appliedRange.to}.</p>
                </div>
                <span className="text-xs text-gray-500">Historical as-of balance</span>
              </div>
              <div className="grid grid-cols-1 gap-3 xl:grid-cols-3">
                <section className={cardClass}>
                  <div className="mb-3 flex items-center justify-between">
                    <div>
                      <h4 className="font-bold text-orange-300">Kacha Stock</h4>
                      <p className="text-[11px] text-gray-500">Patheer − Bharai</p>
                    </div>
                    <p className="text-lg font-bold tabular-nums">{formatNumber(dashboardData.stock.kachaTotal)}</p>
                  </div>
                  <div className="space-y-2">
                    {KACHA_TYPES.map((type) => (
                      <div key={type} className="flex items-center justify-between border-t border-white/5 pt-2 text-sm">
                        <span className="text-gray-400">{titleCase(type)}</span>
                        <span className="font-semibold tabular-nums">{formatNumber(dashboardData.stock.kachaByType[type])}</span>
                      </div>
                    ))}
                  </div>
                </section>

                <section className={cardClass}>
                  <div className="mb-3 flex items-center justify-between">
                    <div>
                      <h4 className="font-bold text-emerald-300">Bhatta Stock</h4>
                      <p className="text-[11px] text-gray-500">Total Bharai − total Nakasi</p>
                    </div>
                    <p className="text-lg font-bold tabular-nums">{formatNumber(dashboardData.stock.bhattaTotal)}</p>
                  </div>
                  <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3">
                    <p className="text-xs text-gray-400">Remaining bricks in kiln</p>
                    <p className="mt-1 text-2xl font-bold tabular-nums text-emerald-300">{formatNumber(dashboardData.stock.bhattaTotal)}</p>
                    <p className="mt-1 text-[10px] text-gray-500">No category conversion is assumed.</p>
                  </div>
                </section>

                <section className={cardClass}>
                  <div className="mb-3 flex items-center justify-between">
                    <div>
                      <h4 className="font-bold text-sky-300">Finished Stock</h4>
                      <p className="text-[11px] text-gray-500">Nakasi − sales</p>
                    </div>
                    <p className="text-lg font-bold tabular-nums">{formatNumber(dashboardData.stock.finishedTotal)}</p>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {FINISHED_TYPES.map((type) => (
                      <div key={type} className={innerClass}>
                        <p className="truncate text-[10px] uppercase tracking-wide text-gray-500">{titleCase(type)}</p>
                        <p className="mt-1 text-sm font-semibold tabular-nums">{formatNumber(dashboardData.stock.finishedByType[type])}</p>
                      </div>
                    ))}
                  </div>
                </section>
              </div>
            </section>

            <section className="grid grid-cols-1 gap-3 xl:grid-cols-2">
              <section className={cardClass}>
                <div className="mb-3 flex items-center justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-bold">Daily Sales</h3>
                    <p className="text-xs text-gray-500">Selected date range</p>
                  </div>
                  <Link href="/sale" className="text-xs font-semibold text-orange-300 hover:text-orange-200">Open Sales →</Link>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { label: "Quantity Sold", value: formatNumber(dashboardData.salesSummary.quantitySold) },
                    { label: "Total Sales", value: `Rs ${formatNumber(dashboardData.salesSummary.totalAmount)}` },
                    { label: "Amount Received", value: `Rs ${formatNumber(dashboardData.salesSummary.amountReceived)}` },
                    { label: "Outstanding Balance", value: `Rs ${formatNumber(dashboardData.salesSummary.outstanding)}` },
                  ].map((item) => (
                    <div key={item.label} className={innerClass}>
                      <p className="text-[11px] text-gray-500">{item.label}</p>
                      <p className="mt-1 break-words text-base font-bold tabular-nums">{item.value}</p>
                    </div>
                  ))}
                </div>
              </section>

              <section className={cardClass}>
                <div className="mb-3 flex items-center justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-bold">Daily Expenses</h3>
                    <p className="text-xs text-gray-500">Selected date range</p>
                  </div>
                  <Link href="/expenses" className="text-xs font-semibold text-orange-300 hover:text-orange-200">Open Expenses →</Link>
                </div>
                <div className="mb-3 flex items-end justify-between gap-3">
                  <div>
                    <p className="text-[11px] text-gray-500">Total Expenses</p>
                    <p className="text-2xl font-bold tabular-nums text-rose-300">Rs {formatNumber(dashboardData.totalExpenses)}</p>
                  </div>
                  <p className="text-right text-xs text-gray-500">{formatNumber(dashboardData.totalExpenseTransactions)} transactions</p>
                </div>
                <div className="space-y-2 border-t border-white/10 pt-3">
                  <p className="text-xs font-semibold text-gray-300">Expense Breakdown</p>
                  {dashboardData.expenseBreakdown.length === 0 ? (
                    <p className="text-xs text-gray-500">No expenses in this period.</p>
                  ) : (
                    dashboardData.expenseBreakdown.slice(0, 6).map(([type, amount]) => (
                      <div key={type} className="flex items-center justify-between gap-3 text-sm">
                        <span className="truncate text-gray-400">{type}</span>
                        <span className="font-medium tabular-nums">Rs {formatNumber(amount)}</span>
                      </div>
                    ))
                  )}
                  {dashboardData.expenseBreakdown.length > 6 && (
                    <p className="text-[10px] text-gray-500">Showing top 6 categories.</p>
                  )}
                </div>
              </section>
            </section>

            {loading && <p className="py-2 text-center text-xs text-gray-500">Refreshing dashboard data…</p>}
          </div>
        </main>
      </div>
    </div>
  )
}
