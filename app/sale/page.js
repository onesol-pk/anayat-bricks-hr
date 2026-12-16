"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import { useEffect, useMemo, useState } from "react"
import { createClient } from "@supabase/supabase-js"

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
)

const SALE_BRICK_TYPES = [
  "awal",
  "dome",
  "tirak",
  "tile",
  "special",
  "kachi kali",
  "roray",
]

const STOCK_BRICK_TYPES = [
  "awal",
  "dome",
  "tirak",
  "tile",
  "special",
  "kachi kali",
]

const TRACTOR_TYPES = ["russi", "messy", "fiat", "other"]

function getTodayDateInput() {
  const now = new Date()
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000)
  return local.toISOString().split("T")[0]
}

function formatMoney(value) {
  const number = Number(value) || 0
  return new Intl.NumberFormat("en-PK", {
    maximumFractionDigits: 0,
  }).format(Math.round(number))
}

function titleCase(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase())
}

function emptyStockMap() {
  return Object.fromEntries(STOCK_BRICK_TYPES.map((type) => [type, 0]))
}

function calculateStockFromMovements(movements = []) {
  const stock = emptyStockMap()

  for (const item of movements) {
    const brickType = String(item.brick_type || "").toLowerCase()
    const qty = Number(item.quantity) || 0
    const movementType = String(item.movement_type || "").toLowerCase()
    const sourceModule = String(item.source_module || "").toLowerCase()

    if (!STOCK_BRICK_TYPES.includes(brickType)) continue

    const isIn =
      movementType === "in" ||
      movementType === "add" ||
      movementType === "credit" ||
      sourceModule === "nakasi"

    const isOut =
      movementType === "out" ||
      movementType === "subtract" ||
      movementType === "debit" ||
      sourceModule === "sale"

    if (isIn) stock[brickType] += qty
    if (isOut) stock[brickType] -= qty
  }

  return stock
}

function makeRow(brickType = "awal") {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    brickType,
    quantity: "",
    rate: "",
  }
}

export default function SalePage() {
  const router = useRouter()
  const [customers, setCustomers] = useState([])
  const [sales, setSales] = useState([])
  const [stockMovements, setStockMovements] = useState([])
  const [drivers, setDrivers] = useState([])
  const [loading, setLoading] = useState(true)

  const [customerId, setCustomerId] = useState("")
  const [saleDate, setSaleDate] = useState(getTodayDateInput())
  const [paidAmount, setPaidAmount] = useState("")
  const [driverId, setDriverId] = useState("")
  const [tractorTripExpense, setTractorTripExpense] = useState("")
  const [tractorType, setTractorType] = useState("russi")
  const [notes, setNotes] = useState("")
  const [lineItems, setLineItems] = useState([makeRow("awal")])

  const [savedSale, setSavedSale] = useState(null)
  const [showSaleConfirmation, setShowSaleConfirmation] = useState(false)

  useEffect(() => {
    fetchData()
  }, [])

  useEffect(() => {
    if (!customerId && customers.length > 0) {
      setCustomerId(String(customers[0].id))
    }
  }, [customers, customerId])

  const selectedCustomer = useMemo(() => {
    return customers.find((customer) => String(customer.id) === String(customerId))
  }, [customers, customerId])

  const selectedDriver = useMemo(() => {
    return drivers.find((driver) => String(driver.id) === String(driverId)) || null
  }, [drivers, driverId])

  const customerType = String(selectedCustomer?.customer_type || "cash").toLowerCase()
  const isCashSale = customerType === "cash"

  const previousBalance = Number(
    selectedCustomer?.current_balance ?? selectedCustomer?.opening_balance ?? 0
  ) || 0

  const validLineItems = useMemo(() => {
    return lineItems
      .map((row) => ({
        id: row.id,
        brickType: String(row.brickType || "").toLowerCase(),
        quantity: Number(row.quantity) || 0,
        rate: Number(row.rate) || 0,
      }))
      .filter(
        (row) =>
          row.brickType &&
          row.quantity > 0 &&
          row.rate > 0
      )
  }, [lineItems])

  const totalQuantity = useMemo(() => {
    return validLineItems.reduce((sum, row) => sum + row.quantity, 0)
  }, [validLineItems])

  const grandTotal = useMemo(() => {
    return validLineItems.reduce((sum, row) => {
      return sum + (row.quantity / 1000) * row.rate
    }, 0)
  }, [validLineItems])

  const effectivePaidAmount = isCashSale ? grandTotal : Number(paidAmount) || 0

  const currentBalanceAfter = isCashSale
    ? previousBalance
    : previousBalance + grandTotal - effectivePaidAmount

  const stockMap = useMemo(() => {
    return calculateStockFromMovements(stockMovements)
  }, [stockMovements])

  const totalStock = useMemo(() => {
    return Object.values(stockMap).reduce((sum, value) => sum + value, 0)
  }, [stockMap])

  const receiptData = savedSale || {
    customer_name: selectedCustomer?.name || "",
    customer_phone: selectedCustomer?.phone || "",
    customer_type: customerType,
    sale_date: saleDate,
    total_quantity: totalQuantity,
    total_amount: grandTotal,
    paid_amount: effectivePaidAmount,
    balance_after:
  totalQuantity > 0
    ? currentBalanceAfter
    : previousBalance,
    driver_name: selectedDriver?.name || "",
    driver_phone: selectedDriver?.phone || "",
    driver_rate_per_1000: Number(selectedDriver?.driver_rate_per_1000) || 0,
    tractor_type: tractorType,
    tractor_trip_expense: Number(tractorTripExpense) || 0,
    notes: notes.trim(),
    line_items: validLineItems,
  }

  async function fetchData() {
    setLoading(true)

    try {
      const [customersRes, salesRes, stockRes, driversRes] = await Promise.all([
        supabase
          .from("customers")
          .select("id, name, phone, customer_type, opening_balance, current_balance, status")
          .eq("status", "active")
          .order("name", { ascending: true }),

        supabase
          .from("sales")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(50),

        supabase
          .from("stock_movements")
          .select("*")
          .order("created_at", { ascending: false }),

        supabase
          .from("workers")
          .select("id, name, phone, worker_type, status, driver_rate_per_1000")
          .eq("status", "active")
          .eq("worker_type", "driver")
          .order("name", { ascending: true }),
      ])

      if (customersRes.error) throw customersRes.error
      if (salesRes.error) throw salesRes.error
      if (stockRes.error) throw stockRes.error
      if (driversRes.error) throw driversRes.error

      setCustomers(customersRes.data || [])
      setSales(salesRes.data || [])
      setStockMovements(stockRes.data || [])
      setDrivers(driversRes.data || [])
    } catch (error) {
      alert(error.message || "Failed to load sale page")
    } finally {
      setLoading(false)
    }
  }

  function resetForm(keepCustomer = true) {
    setSaleDate(getTodayDateInput())
    setPaidAmount("")
    setDriverId("")
    setTractorTripExpense("")
    setTractorType("russi")
    setNotes("")
    setLineItems([makeRow("awal")])

    if (!keepCustomer) {
      setCustomerId("")
    }
  }

  function handleAddRow() {
    setLineItems((prev) => [...prev, makeRow("awal")])
  }

  function handleRemoveRow(rowId) {
    setLineItems((prev) => {
      if (prev.length === 1) return prev
      return prev.filter((row) => row.id !== rowId)
    })
  }

  function handleRowChange(rowId, field, value) {
    setLineItems((prev) =>
      prev.map((row) => {
        if (row.id !== rowId) return row
        return { ...row, [field]: value }
      })
    )
  }

  function handleSave(e) {
    e.preventDefault()

    if (!selectedCustomer) {
      alert("Please select a customer")
      return
    }

    if (!saleDate) {
      alert("Please select a date")
      return
    }

    const rows = validLineItems

    if (rows.length === 0) {
      alert("Please add at least one complete line item")
      return
    }

    setShowSaleConfirmation(true)
  }

  async function confirmSave() {
    if (loading) return
    const rows = validLineItems

    const saleGroupId = crypto.randomUUID()

    const saleRows = rows.map((row) => ({
      sale_group_id: saleGroupId,
      customer_id: selectedCustomer.id,
      customer_name: selectedCustomer.name,
      customer_phone: selectedCustomer.phone || "",
      customer_type: customerType,
      brick_type: row.brickType,
      quantity: row.quantity,
      rate: row.rate,
      total_amount: (row.quantity / 1000) * row.rate,
      paid_amount: isCashSale ? grandTotal : effectivePaidAmount,
      balance_after: isCashSale ? previousBalance : currentBalanceAfter,
      driver_id: selectedDriver?.id || null,
      driver_name: selectedDriver?.name || null,
      driver_phone: selectedDriver?.phone || null,
      tractor_type: tractorType,
      tractor_trip_expense: Number(tractorTripExpense) || 0,
      notes: notes.trim(),
      sale_type: customerType,
      sale_date: saleDate,
    }))

    setLoading(true)

    try {
      const { data: insertedSales, error: saleError } = await supabase
        .from("sales")
        .insert(saleRows)
        .select("*")

      if (saleError) {
        alert(saleError.message)
        return
      }

      // One driver work entry for the entire sale group, regardless of line count.
      if (selectedDriver) {
        const saleDay = new Date(`${saleDate}T00:00:00`)
        const daysSinceFriday = (saleDay.getDay() - 5 + 7) % 7
        saleDay.setDate(saleDay.getDate() - daysSinceFriday)
        const weekStart = `${saleDay.getFullYear()}-${String(saleDay.getMonth() + 1).padStart(2, "0")}-${String(saleDay.getDate()).padStart(2, "0")}`
        const driverRate = Number(selectedDriver.driver_rate_per_1000) || 0
        const driverEarning = (totalQuantity / 1000) * driverRate
        const distinctBrickTypes = [...new Set(rows.map((row) => row.brickType))]

        const { error: driverWorkError } = await supabase
          .from("work_entries")
          .insert({
            sale_group_id: saleGroupId,
            worker_id: selectedDriver.id,
            worker_name: selectedDriver.name,
            worker_type: "driver",
            date: saleDate,
            week_start: weekStart,
            brick_type: distinctBrickTypes.length === 1 ? distinctBrickTypes[0] : "sale delivery",
            bricks: totalQuantity,
            rate_per_1000: driverRate,
            total_amount: driverEarning,
          })

        if (driverWorkError) {
          alert("Sale saved, but driver earnings could not be recorded: " + driverWorkError.message)
        }
      }

      // Tractor trip expense is separate from driver earnings.
      const tripExpenseAmount = Number(tractorTripExpense) || 0
      if (tripExpenseAmount > 0) {
        const { error: expenseError } = await supabase
          .from("expenses")
          .insert({
            sale_group_id: saleGroupId,
            expense_type: "tractor trip",
            amount: tripExpenseAmount,
            note: `Tractor trip for ${selectedCustomer.name} (${titleCase(tractorType)})${selectedDriver ? ` - Driver: ${selectedDriver.name}` : ""}${notes.trim() ? ` - ${notes.trim()}` : ""}`,
            payment_method: null,
            expense_date: saleDate,
          })

        if (expenseError) {
          alert("Sale saved, but tractor trip expense could not be recorded: " + expenseError.message)
        }
      }

      const stockRows = rows.map((row, index) => ({
        movement_type: "out",
        source_module: "sale",
        brick_type: row.brickType,
        quantity: row.quantity,
        reference_id: insertedSales?.[index]?.id || null,
        notes: notes.trim() || `Sale to ${selectedCustomer.name}`,
        movement_date: saleDate,
      }))

      const { error: stockError } = await supabase
        .from("stock_movements")
        .insert(stockRows)

      if (stockError) {
        alert("Sale saved but stock movement failed: " + stockError.message)
      }

      if (!isCashSale) {
        const { error: customerError } = await supabase
          .from("customers")
          .update({
            current_balance: currentBalanceAfter,
          })
          .eq("id", selectedCustomer.id)

        if (customerError) {
          alert(
            "Sale saved but customer balance update failed: " +
              customerError.message
          )
        }
      }

      const firstSaleId = insertedSales?.[0]?.id
      
      setSavedSale({
        id: firstSaleId,
        sale_group_id: saleGroupId,
        customer_name: selectedCustomer.name,
        customer_phone: selectedCustomer.phone || "",
        customer_type: customerType,
        sale_date: saleDate,
        total_quantity: totalQuantity,
        total_amount: grandTotal,
        paid_amount: effectivePaidAmount,
        balance_after: currentBalanceAfter,
        driver_id: selectedDriver?.id || null,
        driver_name: selectedDriver?.name || "",
        driver_phone: selectedDriver?.phone || "",
        driver_rate_per_1000: Number(selectedDriver?.driver_rate_per_1000) || 0,
        tractor_type: tractorType,
        tractor_trip_expense: Number(tractorTripExpense) || 0,
        notes: notes.trim(),
        line_items: rows,
      })

alert("Sale saved successfully")

await fetchData()

    } catch (error) {
      alert(error.message || "Failed to save sale")
    } finally {
      setLoading(false)
    }
  }

function handlePrint() {
  if (!savedSale?.id) {
    alert("Please save a sale before printing")
    return
  }

  window.open(`/sale/print/${savedSale.id}`, "_blank")
}
  const recentSales = useMemo(() => sales, [sales])

  return (
    <div className="min-h-screen bg-[#061226] text-white">
      <div className="no-print px-4 py-4 md:px-8 md:py-6">
        <div className="mx-auto max-w-7xl">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <p className="text-orange-400 uppercase tracking-[0.35em] text-xs mb-3">
                Anayat Sons Bricks
              </p>
              <h1 className="text-4xl md:text-5xl font-bold text-white">
                Sale
              </h1>
              <p className="text-gray-400 mt-3 max-w-2xl">
                Create multi-item sales with one customer, separate rates per row, and print the full slip in one go.
              </p>
            </div>

            <Link href="/admin">
              <button className="rounded-xl bg-white/5 px-5 py-3 font-semibold text-gray-200 hover:bg-white/10 transition border border-white/10">
                Back to Dashboard
              </button>
            </Link>
          </div>
        </div>
      </div>

      <div className="no-print px-4 pb-10 md:px-8">
        <div className="mx-auto max-w-7xl space-y-8">
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6">
            <div className="rounded-3xl border border-orange-500/20 bg-[#0f223a] p-6 shadow-2xl">
              <p className="text-gray-400">Sales Entries</p>
              <p className="mt-2 text-3xl font-bold text-orange-300">
                {formatMoney(sales.length)}
              </p>
            </div>

            <div className="rounded-3xl border border-sky-500/20 bg-[#0f223a] p-6 shadow-2xl">
              <p className="text-gray-400">Customers</p>
              <p className="mt-2 text-3xl font-bold text-sky-300">
                {formatMoney(customers.length)}
              </p>
            </div>

            <div className="rounded-3xl border border-emerald-500/20 bg-[#0f223a] p-6 shadow-2xl">
              <p className="text-gray-400">Total Stock</p>
              <p className="mt-2 text-3xl font-bold text-emerald-300">
                {formatMoney(totalStock)}
              </p>
            </div>

            <div className="rounded-3xl border border-violet-500/20 bg-[#0f223a] p-6 shadow-2xl">
              <p className="text-gray-400">Sale Amount</p>
              <p className="mt-2 text-3xl font-bold text-violet-300">
                Rs {formatMoney(grandTotal)}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
            <section className="xl:col-span-2 relative overflow-hidden rounded-3xl border border-orange-500/20 bg-[#0f223a] shadow-2xl">
              <div className="absolute inset-x-0 top-0 h-24 bg-gradient-to-r from-orange-500/25 via-orange-500/10 to-transparent" />
              <div className="relative p-6 md:p-7">
                <div className="flex flex-col gap-2 md:flex-row md:items-end md:justify-between mb-6">
                  <div>
                    <p className="inline-flex rounded-full px-3 py-1 text-xs font-semibold bg-orange-500/15 text-orange-200">
                      Sale Entry
                    </p>
                    <h2 className="text-2xl md:text-3xl font-bold mt-3">
                      Add New Sale
                    </h2>
                    <p className="text-gray-400 mt-1">
                      One customer, one date, many item rows, each with its own rate.
                    </p>
                  </div>

                  <div className="text-right">
                    <p className="text-xs uppercase tracking-[0.25em] text-gray-500">
                      Sale date
                    </p>
                    <p className="text-sm text-gray-200 mt-1">{saleDate}</p>
                  </div>
                </div>

                <form onSubmit={handleSave} className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs uppercase tracking-[0.2em] text-gray-400 mb-2">
                        Customer
                      </label>
                      <select
                        value={customerId}
                        onChange={(e) => setCustomerId(e.target.value)}
                        className="w-full rounded-xl bg-[#081a2f] border border-white/10 px-4 py-3 outline-none focus:border-orange-500"
                        required
                      >
                        <option value="">Select Customer</option>
                        {customers.map((customer) => (
                          <option key={customer.id} value={customer.id}>
                            {titleCase(customer.customer_type)} - {customer.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs uppercase tracking-[0.2em] text-gray-400 mb-2">
                        Sale Date
                      </label>
                      <input
                        type="date"
                        value={saleDate}
                        onChange={(e) => setSaleDate(e.target.value)}
                        className="w-full rounded-xl bg-[#081a2f] border border-white/10 px-4 py-3 outline-none focus:border-orange-500"
                        required
                      />
                    </div>
                  </div>

                  <div className="space-y-4">
                    {lineItems.map((row, index) => (
                      <div
                        key={row.id}
                        className="rounded-2xl border border-white/10 bg-white/5 p-4"
                      >
                        <div className="flex items-center justify-between gap-3 mb-4">
                          <h3 className="font-semibold text-white">
                            Row {index + 1}
                          </h3>

                          {lineItems.length > 1 && (
                            <button
                              type="button"
                              onClick={() => handleRemoveRow(row.id)}
                              className="rounded-xl bg-rose-500/15 px-4 py-2 text-sm font-semibold text-rose-300 hover:bg-rose-500/20 transition border border-rose-500/20"
                            >
                              Remove
                            </button>
                          )}
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                          <div>
                            <label className="block text-xs uppercase tracking-[0.2em] text-gray-400 mb-2">
                              Brick Type
                            </label>
                            <select
                              value={row.brickType}
                              onChange={(e) =>
                                handleRowChange(row.id, "brickType", e.target.value)
                              }
                              className="w-full rounded-xl bg-[#081a2f] border border-white/10 px-4 py-3 outline-none focus:border-orange-500"
                            >
                              {SALE_BRICK_TYPES.map((brick) => (
                                <option key={brick} value={brick}>
                                  {titleCase(brick)}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div>
                            <label className="block text-xs uppercase tracking-[0.2em] text-gray-400 mb-2">
                              Quantity
                            </label>
                            <input
                              type="number"
                              min="0"
                              value={row.quantity}
                              onChange={(e) =>
                                handleRowChange(row.id, "quantity", e.target.value)
                              }
                              className="w-full rounded-xl bg-[#081a2f] border border-white/10 px-4 py-3 outline-none focus:border-orange-500"
                              placeholder="Enter quantity"
                            />
                          </div>

                          <div>
                            <label className="block text-xs uppercase tracking-[0.2em] text-gray-400 mb-2">
                              Rate / 1000
                            </label>
                            <input
                              type="number"
                              min="0"
                              value={row.rate}
                              onChange={(e) =>
                                handleRowChange(row.id, "rate", e.target.value)
                              }
                              className="w-full rounded-xl bg-[#081a2f] border border-white/10 px-4 py-3 outline-none focus:border-orange-500"
                              placeholder="Enter rate"
                            />
                          </div>
                        </div>

                        <div className="mt-4 rounded-xl bg-black/20 border border-white/10 p-3">
                          <p className="text-gray-400 text-sm">Row Total</p>
                          <p className="mt-1 font-semibold text-orange-200 text-xl">
                            Rs {formatMoney(((Number(row.quantity) || 0) / 1000) * (Number(row.rate) || 0))}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>

                  {!isCashSale && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                      <div>
                        <label className="block text-xs uppercase tracking-[0.2em] text-gray-400 mb-2">
                          Paid Amount
                        </label>
                        <input
                          type="number"
                          min="0"
                          value={paidAmount}
                          onChange={(e) => setPaidAmount(e.target.value)}
                          className="w-full rounded-xl bg-[#081a2f] border border-white/10 px-4 py-3 outline-none focus:border-orange-500"
                          placeholder="Enter paid amount"
                        />
                      </div>

                      <div className="flex items-end">
                        <div className="rounded-xl bg-white/5 border border-white/10 px-4 py-3 w-full">
                          <p className="text-xs uppercase tracking-[0.2em] text-gray-400">
                            Balance After
                          </p>
                          <p className="mt-1 text-lg font-semibold text-sky-300">
                            Rs {formatMoney(currentBalanceAfter)}
                          </p>
                        </div>
                      </div>
                    </div>
                  )}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-4">
                    <div>
                      <label className="block text-xs uppercase tracking-[0.2em] text-gray-400 mb-2">
                        Registered Driver
                      </label>
                      <select
                        value={driverId}
                        onChange={(e) => setDriverId(e.target.value)}
                        className="w-full rounded-xl bg-[#081a2f] border border-white/10 px-4 py-3 outline-none focus:border-orange-500"
                      >
                        <option value="">No driver selected</option>
                        {drivers.map((driver) => (
                          <option key={driver.id} value={driver.id}>
                            {driver.name}
                          </option>
                        ))}
                      </select>
                      {selectedDriver && (
                        <p className="mt-2 text-xs text-gray-400">
                          Phone: {selectedDriver.phone || "-"} · Rate: Rs {formatMoney(selectedDriver.driver_rate_per_1000)} / 1,000 bricks
                        </p>
                      )}
                    </div>
                    <div>
                      <label className="block text-xs uppercase tracking-[0.2em] text-gray-400 mb-2">
                        Tractor
                      </label>
                      <select
                        value={tractorType}
                        onChange={(e) => setTractorType(e.target.value)}
                        className="w-full rounded-xl bg-[#081a2f] border border-white/10 px-4 py-3 outline-none focus:border-orange-500"
                      >
                        {TRACTOR_TYPES.map((tractor) => (
                          <option key={tractor} value={tractor}>
                            {titleCase(tractor)}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs uppercase tracking-[0.2em] text-gray-400 mb-2">
                        Tractor Trip Expense (Rs)
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={tractorTripExpense}
                        onChange={(e) => setTractorTripExpense(e.target.value)}
                        placeholder="Enter trip expense"
                        className="w-full rounded-xl bg-[#081a2f] border border-white/10 px-4 py-3 outline-none focus:border-orange-500"
                      />
                    </div>
                  </div>
                <div className="pt-4">
                  <label className="block text-xs uppercase tracking-[0.2em] text-gray-400 mb-2">
                    Notes
                  </label>
                
                  <textarea
                    rows={4}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Optional notes"
                    className="w-full rounded-xl bg-[#081a2f] border border-white/10 px-4 py-3 outline-none focus:border-orange-500 resize-none"
                  />
                </div>
                  <div className="flex flex-wrap gap-3 pt-2">
                    <button
                      type="button"
                      onClick={handleAddRow}
                      className="rounded-xl bg-white/5 px-6 py-3 font-semibold text-gray-200 hover:bg-white/10 transition border border-white/10"
                    >
                      Add Row
                    </button>
                    <button
                      type="submit"
                      disabled={loading}
                      className="rounded-xl bg-orange-500 px-6 py-3 font-semibold text-white hover:opacity-90 transition disabled:opacity-60"
                    >
                      Save Sale
                    </button>
                    <button
                      type="button"
                      onClick={handlePrint}
                      className="rounded-xl bg-white/5 px-6 py-3 font-semibold text-gray-200 hover:bg-white/10 transition border border-white/10"
                    >
                      Print Slip
                    </button>
                  </div>
                </form>
              </div>
            </section>

            <section className="relative overflow-hidden rounded-3xl border border-white/10 bg-[#0f223a] shadow-2xl">
              <div className="absolute inset-x-0 top-0 h-20 bg-gradient-to-r from-violet-500/25 via-violet-500/10 to-transparent" />
              <div className="relative p-6 md:p-7">
                <div className="flex items-center justify-between gap-3 mb-5">
                  <div>
                    <p className="inline-flex rounded-full px-3 py-1 text-xs font-semibold bg-violet-500/15 text-violet-200">
                      Receipt Preview
                    </p>
                    <h2 className="text-2xl font-bold mt-3">
                      Sale Slip
                    </h2>
                  </div>

                  <div className="text-right">
                    <p className="text-xs uppercase tracking-[0.25em] text-gray-500">
                      Balance
                    </p>
                    <p className="text-sm text-gray-200 mt-1">
                      Rs {formatMoney(receiptData.balance_after)}
                    </p>
                  </div>
                </div>

                {receiptData.customer_name ? (
                  <div className="space-y-3 text-sm">
                    <div className="rounded-2xl bg-white/5 border border-white/10 p-4">
                      <p className="text-gray-400">Customer</p>
                      <p className="mt-1 text-lg font-semibold text-white">
                        {receiptData.customer_name}
                      </p>
                        <p className="text-gray-300 mt-1">
                        {receiptData.customer_phone || "-"}
                      </p>
                      <p className="text-gray-400 mt-1">
                        {titleCase(receiptData.customer_type)} customer
                      </p>
                    </div>

                    <div className="rounded-2xl bg-white/5 border border-white/10 p-4">
                      <p className="text-gray-400">Line Items</p>
                      <div className="mt-3 space-y-2">
                        {(receiptData.line_items || []).map((item, idx) => (
                          <div
                            key={`${item.brickType}-${idx}`}
                            className="rounded-xl bg-black/20 border border-white/10 p-3"
                          >
                            <div className="flex items-center justify-between gap-3">
                              <span className="font-semibold text-white">
                                {titleCase(item.brickType)}
                              </span>
                              <span className="text-gray-300">
                                {formatMoney(item.quantity)} qty
                              </span>
                            </div>
                            <div className="mt-1 text-gray-400 text-xs">
                              Rate: Rs {formatMoney(item.rate)} / 1000
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="rounded-2xl bg-white/5 border border-white/10 p-4">
                        <p className="text-gray-400">Total Quantity</p>
                        <p className="mt-1 text-lg font-semibold text-white">
                          {formatMoney(receiptData.total_quantity || totalQuantity)}
                        </p>
                      </div>
                      <div className="rounded-2xl bg-white/5 border border-white/10 p-4">
                        <p className="text-gray-400">Grand Total</p>
                        <p className="mt-1 text-lg font-semibold text-orange-200">
                          Rs {formatMoney(receiptData.total_amount)}
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="rounded-2xl bg-white/5 border border-white/10 p-4">
                        <p className="text-gray-400">Paid</p>
                        <p className="mt-1 text-lg font-semibold text-emerald-300">
                          Rs {formatMoney(receiptData.paid_amount)}
                        </p>
                      </div>
                      <div className="rounded-2xl bg-white/5 border border-white/10 p-4">
                        <p className="text-gray-400">After Sale</p>
                        <p className="mt-1 text-lg font-semibold text-sky-300">
                          Rs {formatMoney(receiptData.balance_after)}
                        </p>
                      </div>
                    </div>

                    <div className="rounded-2xl bg-white/5 border border-white/10 p-4">
                      <p className="text-gray-400">Driver</p>
                      <p className="mt-1 font-semibold text-white">{receiptData.driver_name || "-"}</p>
                      <p className="text-gray-300 text-sm mt-1">{receiptData.driver_phone || "-"}</p>
                      <p className="text-gray-300 text-sm mt-1">{titleCase(receiptData.tractor_type)}</p>
                      <p className="text-gray-300 text-sm mt-1">Tractor trip expense: Rs {formatMoney(receiptData.tractor_trip_expense)}</p>
                    </div>

                    <div className="rounded-2xl bg-white/5 border border-white/10 p-4">
                      <p className="text-gray-400">Notes</p>
                      <p className="mt-1 text-base text-white">
                        {receiptData.notes || "-"}
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-2xl bg-white/5 border border-white/10 p-5 text-gray-400">
                    Select a customer to preview the sale slip.
                  </div>
                )}
              </div>
            </section>
          </div>

          <section className="bg-[#0f223a] border border-white/10 rounded-3xl p-6 md:p-7 shadow-2xl">
            <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4 mb-6">
              <div>
                <h2 className="text-2xl font-bold">Stock Snapshot</h2>
                <p className="text-gray-400 mt-1">
                  Current stock based on stock movements.
                </p>
              </div>

              <div className="text-sm text-gray-400">
                Total stock: {formatMoney(totalStock)}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
              {STOCK_BRICK_TYPES.map((type) => (
                <div
                  key={type}
                  className="rounded-2xl border border-white/10 bg-white/5 p-4"
                >
                  <p className="text-sm uppercase tracking-[0.2em] text-gray-400">
                    {titleCase(type)}
                  </p>
                  <p className="mt-2 text-3xl font-bold text-sky-300">
                    {formatMoney(stockMap[type] || 0)}
                  </p>
                  <p className="mt-2 text-sm text-gray-400">
                    Nakasi - Loading
                  </p>
                </div>
              ))}
            </div>
          </section>

          <section className="bg-[#0f223a] border border-white/10 rounded-3xl p-6 md:p-7 shadow-2xl">
            <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4 mb-6">
              <div>
                <h2 className="text-2xl font-bold">Recent Sales</h2>
                <p className="text-gray-400 mt-1">
                  Latest sales entries recorded in the system.
                </p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-gray-700 text-orange-400">
                    <th className="py-3 pr-4">Date</th>
                    <th className="py-3 pr-4">Customer</th>
                    <th className="py-3 pr-4">Type</th>
                    <th className="py-3 pr-4">Brick Type</th>
                    <th className="py-3 pr-4">Qty</th>
                    <th className="py-3 pr-4">Rate</th>
                    <th className="py-3 pr-4">Total</th>
                    <th className="py-3 pr-4">Paid</th>
                    <th className="py-3 pr-4">Balance After</th>
                  </tr>
                </thead>

                <tbody>
                  {loading ? (
                    <tr>
                      <td className="py-6 text-gray-400" colSpan={9}>
                        Loading sales...
                      </td>
                    </tr>
                  ) : recentSales.length === 0 ? (
                    <tr>
                      <td className="py-6 text-gray-400" colSpan={9}>
                        No sales recorded yet.
                      </td>
                    </tr>
                  ) : (
                    recentSales.map((sale) => (
                      <tr key={sale.id} className="border-b border-gray-800">
                        <td className="py-3 pr-4">{sale.sale_date}</td>
                        <td className="py-3 pr-4">{sale.customer_name || "-"}</td>
                        <td className="py-3 pr-4 capitalize">
                          {sale.sale_type || "-"}
                        </td>
                        <td className="py-3 pr-4 capitalize">
                          {sale.brick_type || "-"}
                        </td>
                        <td className="py-3 pr-4">{formatMoney(sale.quantity)}</td>
                        <td className="py-3 pr-4">Rs {formatMoney(sale.rate)}</td>
                        <td className="py-3 pr-4 text-orange-300 font-semibold">
                          Rs {formatMoney(sale.total_amount)}
                        </td>
                        <td
                          className={`py-3 pr-4 font-semibold ${
                            Number(sale.paid_amount || 0) > (
                              sale.sale_group_id
                                ? recentSales
                                    .filter((item) => item.sale_group_id === sale.sale_group_id)
                                    .reduce((sum, item) => sum + (Number(item.total_amount) || 0), 0)
                                : Number(sale.total_amount) || 0
                            )
                              ? "text-orange-300"
                              : Number(sale.paid_amount || 0) < (
                                  sale.sale_group_id
                                    ? recentSales
                                        .filter((item) => item.sale_group_id === sale.sale_group_id)
                                        .reduce((sum, item) => sum + (Number(item.total_amount) || 0), 0)
                                    : Number(sale.total_amount) || 0
                                )
                                ? "text-rose-400"
                                : "text-emerald-300"
                          }`}
                        >
                          Rs {formatMoney(sale.paid_amount)}
                        </td>
                        <td className="py-3 pr-4 text-sky-300 font-semibold">
                          Rs {formatMoney(sale.balance_after)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </div>

      {showSaleConfirmation && (
        <div className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-3xl border border-white/15 bg-[#0f223a] p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs uppercase tracking-[0.25em] text-orange-300">Final review</p>
                <h2 className="mt-2 text-2xl font-bold text-white">Confirm Sale Details</h2>
                <p className="mt-1 text-sm text-gray-400">Nothing is saved until you select Confirm &amp; Save.</p>
              </div>
              <button type="button" disabled={loading} onClick={() => setShowSaleConfirmation(false)} className="rounded-lg border border-white/10 px-3 py-2 text-gray-300 hover:bg-white/5 disabled:opacity-50" aria-label="Close confirmation">✕</button>
            </div>

            <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-white/10 bg-white/5 p-4">
                <p className="text-xs uppercase tracking-wider text-gray-400">Customer</p>
                <p className="mt-1 font-semibold text-white">{selectedCustomer?.name || "-"}</p>
                <p className="text-sm text-gray-300">{selectedCustomer?.phone || "-"}</p>
                <p className="mt-2 text-sm text-gray-300">{titleCase(customerType)} · {saleDate}</p>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/5 p-4">
                <p className="text-xs uppercase tracking-wider text-gray-400">Payment summary</p>
                <p className="mt-1 text-sm text-gray-300">Grand total: <strong className="text-white">Rs {formatMoney(grandTotal)}</strong></p>
                <p className="text-sm text-gray-300">Paid: <strong className="text-white">Rs {formatMoney(effectivePaidAmount)}</strong></p>
                <p className="text-sm text-gray-300">Balance after: <strong className="text-sky-300">Rs {formatMoney(currentBalanceAfter)}</strong></p>
              </div>
            </div>

            <div className="mt-4 overflow-x-auto rounded-xl border border-white/10">
              <table className="w-full text-left text-sm">
                <thead className="bg-white/5 text-orange-200">
                  <tr><th className="p-3">Brick</th><th className="p-3">Quantity</th><th className="p-3">Rate / 1000</th><th className="p-3">Total</th></tr>
                </thead>
                <tbody>
                  {validLineItems.map((item) => (
                    <tr key={item.id} className="border-t border-white/10">
                      <td className="p-3 text-white">{titleCase(item.brickType)}</td>
                      <td className="p-3 text-gray-200">{formatMoney(item.quantity)}</td>
                      <td className="p-3 text-gray-200">Rs {formatMoney(item.rate)}</td>
                      <td className="p-3 font-semibold text-orange-200">Rs {formatMoney((item.quantity / 1000) * item.rate)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-xl border border-white/10 bg-white/5 p-4">
                <p className="text-xs uppercase tracking-wider text-gray-400">Transport details</p>
                <p className="mt-1 text-sm text-white">Driver: {selectedDriver?.name || "No driver selected"}</p>
                <p className="text-sm text-gray-300">Phone: {selectedDriver?.phone || "-"}</p>
                <p className="text-sm text-gray-300">Tractor: {titleCase(tractorType)}</p>
                <p className="text-sm text-gray-300">Driver rate: Rs {formatMoney(selectedDriver?.driver_rate_per_1000)} / 1,000 bricks</p>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/5 p-4">
                <p className="text-xs uppercase tracking-wider text-gray-400">Internal expense — not printed on receipt</p>
                <p className="mt-1 text-lg font-semibold text-orange-200">Tractor trip: Rs {formatMoney(tractorTripExpense)}</p>
                <p className="mt-2 text-sm text-gray-300">Total quantity: {formatMoney(totalQuantity)} bricks</p>
                <p className="text-sm text-gray-300">Notes: {notes.trim() || "-"}</p>
              </div>
            </div>

            <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <button type="button" disabled={loading} onClick={() => setShowSaleConfirmation(false)} className="rounded-xl border border-white/10 bg-white/5 px-5 py-3 font-semibold text-gray-200 hover:bg-white/10 disabled:opacity-50">Go Back &amp; Edit</button>
              <button type="button" disabled={loading} onClick={confirmSave} className="rounded-xl bg-orange-500 px-6 py-3 font-semibold text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60">
                {loading ? "Saving Sale..." : "Confirm & Save"}
              </button>
            </div>
          </div>
        </div>
      )}

      <style jsx global>{`
        @media print {
          body {
            background: #fff !important;
          }

          .no-print {
            display: none !important;
          }
        }
      `}</style>
    </div>
  )
}
