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
