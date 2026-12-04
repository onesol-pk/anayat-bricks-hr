"use client"

import Link from "next/link"
import { useEffect, useMemo, useState } from "react"
import { supabase } from "../../lib/supabase"

function calculatePeshgiBalance(transactions = []) {
  return transactions.reduce((sum, t) => {
    const amount = Number(t.amount) || 0

    if (
      t.transaction_type === "peshgi" ||
      t.transaction_type === "advance" ||
      t.transaction_type === "electricity" ||
      t.transaction_type === "loan" ||
      t.transaction_type === "damage"
    ) {
      return sum + amount
    }

    if (t.transaction_type === "deduction" || t.transaction_type === "return") {
      return sum - amount
    }

    return sum
  }, 0)
}

function getTodayDateInput() {
  const now = new Date()
  const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000)
  return local.toISOString().split("T")[0]
}

function formatNumber(value) {
  return new Intl.NumberFormat("en-PK", {
    maximumFractionDigits: 0,
  }).format(Math.round(Number(value) || 0))
}


function formatRate(value) {
  if (value === null || value === undefined || value === "") return null

  return new Intl.NumberFormat("en-PK", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(Number(value) || 0)
}

function getWorkerRateLines(worker) {
  const lines = []
  const classification = worker.employment_classification || "independent_labour"

  if (worker.worker_type === "driver") {
    const rate = formatRate(worker.driver_rate_per_1000)
    if (rate !== null) lines.push(`Driver: Rs ${rate} / 1,000`)
    return lines
  }

  if (worker.worker_type === "jamadar") {
    const production = formatRate(worker.production_rate_per_1000)
    const commission = formatRate(worker.jamadar_commission_rate_per_1000)

    if (production !== null) {
      lines.push(`Production: Rs ${production} / 1,000`)
    }
    if (commission !== null) {
      lines.push(`Commission: Rs ${commission} / 1,000`)
    }
    return lines
  }

  if (classification === "independent_labour") {
    const production = formatRate(worker.production_rate_per_1000)
    if (production !== null) {
      lines.push(`Production: Rs ${production} / 1,000`)
    }
    return lines
  }

  const salaryType = worker.salary_type

  if (salaryType === "fixed_monthly" || salaryType === "both") {
    const monthly = formatRate(worker.monthly_salary)
    if (monthly !== null) lines.push(`Monthly: Rs ${monthly}`)
  }

  if (salaryType === "per_1000" || salaryType === "both") {
    const production = formatRate(worker.production_rate_per_1000)
    if (production !== null) {
      lines.push(`Production: Rs ${production} / 1,000`)
    }
  }

  return lines
}

function titleCase(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase())
}

export default function WorkersPage() {
  const [workers, setWorkers] = useState([])
  const [assignments, setAssignments] = useState([])
  const [assignmentLabourerId, setAssignmentLabourerId] = useState("")
  const [assignmentJamadarId, setAssignmentJamadarId] = useState("")
  const [assignmentDate, setAssignmentDate] = useState(getTodayDateInput())
  const [assignmentNotes, setAssignmentNotes] = useState("")
  const [assignmentSaving, setAssignmentSaving] = useState(false)
  const [assignmentLoading, setAssignmentLoading] = useState(false)
  const [filter, setFilter] = useState("all")
  const [search, setSearch] = useState("")
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  const [name, setName] = useState("")
  const [phone, setPhone] = useState("")
  const [cnic, setCnic] = useState("")
  const [workerType, setWorkerType] = useState("patheer")
  const [openingPeshgi, setOpeningPeshgi] = useState("")
  const [joiningDate, setJoiningDate] = useState(getTodayDateInput())
  const [notes, setNotes] = useState("")

  // User permissions
  const [isAdmin, setIsAdmin] = useState(false)
  const [roleLoaded, setRoleLoaded] = useState(false)
  
  // Employment and payment settings
  const [employmentClassification, setEmploymentClassification] =
    useState("independent_labour")
  
  const [salaryType, setSalaryType] = useState("")
  const [monthlySalary, setMonthlySalary] = useState("")
  const [productionRate, setProductionRate] = useState("")
  const [driverRate, setDriverRate] = useState("")
  const [jamadarCommissionRate, setJamadarCommissionRate] = useState("")

  useEffect(() => {
  async function fetchUserRole() {
    try {
      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser()

      if (authError || !user) {
        setIsAdmin(false)
        return
      }

      const { data: profile, error } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", user.id)
        .single()

      if (error) {
        console.error("Failed to load user role:", error)
        setIsAdmin(false)
        return
      }

      setIsAdmin(profile?.role === "admin")
    } finally {
      setRoleLoaded(true)
    }
  }

  fetchUserRole()
}, [])

  const [editingWorker, setEditingWorker] = useState(null)

  useEffect(() => {
    fetchWorkers()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter])

  useEffect(() => {
    if (roleLoaded && isAdmin) fetchAssignments()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roleLoaded, isAdmin])

  async function fetchWorkers() {
    setLoading(true)

    try {
      let query = supabase.from("workers").select("*")

      if (filter !== "all") {
        query = query.eq("status", filter)
      }

      const { data: workersData, error } = await query.order("created_at", {
        ascending: false,
      })

      if (error) {
        alert(error.message)
        return
      }

      const enrichedWorkers = await Promise.all(
        (workersData || []).map(async (worker) => {
          const { data: transactions, error: txError } = await supabase
            .from("worker_financial_transactions")
            .select("transaction_type, amount")
            .eq("worker_id", worker.id)

          if (txError) {
            return {
              ...worker,
              current_peshgi: 0,
            }
          }

          return {
            ...worker,
            current_peshgi: calculatePeshgiBalance(transactions || []),
          }
        })
      )

      setWorkers(enrichedWorkers)
    } catch (error) {
      alert(error.message || "Failed to load workers")
    } finally {
      setLoading(false)
    }
  }

  async function fetchAssignments() {
    setAssignmentLoading(true)
    try {
      const { data, error } = await supabase
        .from("jamadar_assignments")
        .select("id, labourer_worker_id, jamadar_worker_id, effective_from, effective_to, notes, created_at")
        .order("effective_from", { ascending: false })

      if (error) throw error

      const workerById = new Map(workers.map((worker) => [worker.id, worker]))
      setAssignments((data || []).map((item) => ({
        ...item,
        labourer: workerById.get(item.labourer_worker_id),
        jamadar: workerById.get(item.jamadar_worker_id),
      })))
    } catch (error) {
      console.error("Failed to load Jamadar assignments:", error)
      alert("Unable to load Jamadar assignments: " + (error.message || "Unknown error"))
    } finally {
      setAssignmentLoading(false)
    }
  }

  useEffect(() => {
    if (isAdmin && workers.length > 0) fetchAssignments()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workers, isAdmin])

  async function saveJamadarAssignment() {
    if (!isAdmin) {
      alert("Only Admin can manage Jamadar assignments.")
      return
    }
    if (!assignmentLabourerId || !assignmentJamadarId || !assignmentDate) {
      alert("Please select a labourer, Jamadar and effective date.")
      return
    }
    if (assignmentSaving) return

    setAssignmentSaving(true)
    try {
      const { error } = await supabase.rpc("assign_labourer_to_jamadar", {
        p_labourer_worker_id: assignmentLabourerId,
        p_jamadar_worker_id: assignmentJamadarId,
        p_effective_from: assignmentDate,
        p_notes: assignmentNotes.trim() || null,
      })
      if (error) throw error

      alert("Jamadar assignment saved successfully.")
      setAssignmentLabourerId("")
      setAssignmentJamadarId("")
      setAssignmentDate(getTodayDateInput())
      setAssignmentNotes("")
      await fetchAssignments()
    } catch (error) {
      alert(error.message || "Unable to save Jamadar assignment.")
    } finally {
      setAssignmentSaving(false)
    }
  }

  const eligibleLabourers = workers.filter(
    (worker) => worker.status === "active" &&
      ["patheer", "bharai", "nakasi", "loading"].includes(String(worker.worker_type || "").toLowerCase())
  )
  const activeJamadarWorkers = workers.filter(
    (worker) => worker.status === "active" && String(worker.worker_type || "").toLowerCase() === "jamadar"
  )
  const activeAssignmentByLabourer = new Map(
    assignments.filter((item) => !item.effective_to).map((item) => [item.labourer_worker_id, item])
  )

  const filteredWorkers = useMemo(() => {
    const term = search.trim().toLowerCase()

    if (!term) return workers

    return workers.filter((worker) => {
      const nameMatch = String(worker.name || "").toLowerCase().includes(term)
      const phoneMatch = String(worker.phone || "").toLowerCase().includes(term)
      const cnicMatch = String(worker.cnic || "").toLowerCase().includes(term)
      const typeMatch = String(worker.worker_type || "").toLowerCase().includes(term)
      const statusMatch = String(worker.status || "").toLowerCase().includes(term)

      return nameMatch || phoneMatch || cnicMatch || typeMatch || statusMatch
    })
  }, [workers, search])

  const stats = useMemo(() => {
    const total = workers.length
    const active = workers.filter((w) => w.status === "active").length
    const terminated = workers.filter((w) => w.status === "terminated").length
    const totalPeshgi = workers.reduce(
      (sum, w) => sum + (Number(w.current_peshgi) || 0),
      0
    )

    return { total, active, terminated, totalPeshgi }
  }, [workers])




async function saveWorker() {
  if (!roleLoaded) {
    alert("Please wait while user permissions are loading.")
    return
  }

  if (!name.trim() || !phone.trim() || !joiningDate) {
    alert("Please enter the worker name, phone number, and joining date.")
    return
  }

  if (openingPeshgi.trim() !== "") {
    const openingAmount = Number(openingPeshgi)
    if (!Number.isFinite(openingAmount) || openingAmount < 0) {
      alert("Opening Peshgi must be a valid non-negative amount.")
      return
    }
  }

  if (isAdmin) {
    if (
      employmentClassification !== "independent_labour" &&
      !salaryType
    ) {
      alert("Please select an Earning Method.")
      return
    }

    if (
      (salaryType === "fixed_monthly" || salaryType === "both") &&
      monthlySalary.trim() === ""
    ) {
      alert("Please enter the Monthly Salary.")
      return
    }

    if (
      (salaryType === "fixed_monthly" || salaryType === "both") &&
      (!Number.isFinite(Number(monthlySalary)) || Number(monthlySalary) < 0)
    ) {
      alert("Monthly Salary must be a valid non-negative amount.")
      return
    }

    const needsProductionRate =
      workerType !== "driver" &&
      (
        employmentClassification === "independent_labour" ||
        salaryType === "per_1000" ||
        salaryType === "both"
      )

    if (needsProductionRate && productionRate.trim() === "") {
      alert("Please enter the Production Rate per 1,000 Bricks.")
      return
    }

    if (
      needsProductionRate &&
      (!Number.isFinite(Number(productionRate)) || Number(productionRate) < 0)
    ) {
      alert("Production Rate must be a valid non-negative amount.")
      return
    }

    if (workerType === "driver") {
      if (driverRate.trim() === "") {
        alert("Please enter the Driver Rate per 1,000 Bricks.")
        return
      }

      if (!Number.isFinite(Number(driverRate)) || Number(driverRate) < 0) {
        alert("Driver Rate must be a valid non-negative amount.")
        return
      }
    }

    if (workerType === "jamadar") {
      if (jamadarCommissionRate.trim() === "") {
        alert("Please enter the Jamadar Commission per 1,000 Bricks.")
        return
      }

      if (
        !Number.isFinite(Number(jamadarCommissionRate)) ||
        Number(jamadarCommissionRate) < 0
      ) {
        alert("Jamadar Commission Rate must be a valid non-negative amount.")
        return
      }
    }
  }

  const workerPayload = {
    name: name.trim(),
    phone: phone.trim(),
    cnic: cnic.trim(),
    worker_type: workerType,
    joining_date: joiningDate,
    notes: notes.trim(),
  }

  if (isAdmin) {
    workerPayload.employment_classification = employmentClassification

    // Independent Labour uses production pay, not a separate salary method.
    workerPayload.salary_type =
      employmentClassification === "independent_labour"
        ? null
        : salaryType || null

    // Save an entered value; otherwise preserve the previous saved value.
    workerPayload.monthly_salary =
      monthlySalary.trim() !== ""
        ? Number(monthlySalary)
        : editingWorker?.monthly_salary ?? null

    workerPayload.production_rate_per_1000 =
      workerType !== "driver" && productionRate.trim() !== ""
        ? Number(productionRate)
        : editingWorker?.production_rate_per_1000 ?? null

    workerPayload.driver_rate_per_1000 =
      workerType === "driver" && driverRate.trim() !== ""
        ? Number(driverRate)
        : editingWorker?.driver_rate_per_1000 ?? null

    workerPayload.jamadar_commission_rate_per_1000 =
      workerType === "jamadar" && jamadarCommissionRate.trim() !== ""
        ? Number(jamadarCommissionRate)
        : editingWorker?.jamadar_commission_rate_per_1000 ?? null
  }

  if (saving) return
  setSaving(true)

  try {
    if (editingWorker) {
      const { error } = await supabase
        .from("workers")
        .update(workerPayload)
        .eq("id", editingWorker.id)

      if (error) throw error

      alert("Worker updated successfully.")
    } else {
      const { data: newWorker, error } = await supabase
        .from("workers")
        .insert([
          {
            ...workerPayload,
            status: "active",
          },
        ])
        .select()
        .single()

      if (error) throw error

      if (Number(openingPeshgi) > 0) {
        const { error: peshgiError } = await supabase
          .from("worker_financial_transactions")
          .insert([
            {
              worker_id: newWorker.id,
              transaction_type: "peshgi",
              amount: Number(openingPeshgi),
              transaction_date: joiningDate,
              notes: "Opening peshgi",
            },
          ])

        if (peshgiError) {
          alert(
            "Worker was created, but Opening Peshgi could not be saved: " +
              peshgiError.message
          )
          await fetchWorkers()
          return
        }
      }

      alert("Worker created successfully.")
    }

    resetForm()
    await fetchWorkers()
  } catch (error) {
    alert(error.message || "Unable to save worker.")
  } finally {
    setSaving(false)
  }
}

function resetForm() {
  setName("")
  setPhone("")
  setCnic("")
  setWorkerType("patheer")
  setOpeningPeshgi("")
  setJoiningDate(getTodayDateInput())
  setNotes("")
  setEditingWorker(null)

  // Reset employment and payment settings
  setEmploymentClassification("independent_labour")
  setSalaryType("")
  setMonthlySalary("")
  setProductionRate("")
  setDriverRate("")
  setJamadarCommissionRate("")
}

function handleEdit(worker) {
  setEditingWorker(worker)

  setName(worker.name || "")
  setPhone(worker.phone || "")
  setCnic(worker.cnic || "")
  setWorkerType(worker.worker_type || "patheer")
  setJoiningDate(worker.joining_date || getTodayDateInput())
  setNotes(worker.notes || "")
  setOpeningPeshgi("")

  // Load saved employment and payment settings
  setEmploymentClassification(
    worker.employment_classification || "independent_labour"
  )
  setSalaryType(worker.salary_type || "")
  setMonthlySalary(
    worker.monthly_salary != null ? String(worker.monthly_salary) : ""
  )
  setProductionRate(
    worker.production_rate_per_1000 != null
      ? String(worker.production_rate_per_1000)
      : ""
  )
  setDriverRate(
    worker.driver_rate_per_1000 != null
      ? String(worker.driver_rate_per_1000)
      : ""
  )
  setJamadarCommissionRate(
    worker.jamadar_commission_rate_per_1000 != null
      ? String(worker.jamadar_commission_rate_per_1000)
      : ""
  )

  window.scrollTo({ top: 0, behavior: "smooth" })
}


  async function terminateWorker(workerId) {
    const confirmAction = confirm(
      "Are you sure you want to terminate this worker?"
    )

    if (!confirmAction) return

    const { error } = await supabase
      .from("workers")
      .update({
        status: "terminated",
        termination_date: new Date().toISOString().split("T")[0],
      })
      .eq("id", workerId)

    if (error) {
      alert(error.message)
      return
    }

    fetchWorkers()
  }

  async function reinstateWorker(workerId) {
    const { error } = await supabase
      .from("workers")
      .update({
        status: "active",
        termination_date: null,
      })
      .eq("id", workerId)

    if (error) {
      alert(error.message)
      return
    }

    fetchWorkers()
  }

  return (
    <div className="min-h-screen bg-[#061226] text-white">
      <div className="px-8 pt-8 pb-6">
        <div className="max-w-7xl mx-auto">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <p className="text-orange-400 uppercase tracking-[0.35em] text-xs mb-3">
                Anayat Sons Bricks
              </p>
              <h1 className="text-4xl md:text-5xl font-bold text-white">
                Workers Management
              </h1>
              <p className="text-gray-400 mt-3 max-w-2xl">
                Create, update, terminate, and reinstate workers from one clean record screen.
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

      <div className="px-8 pb-10">
        <div className="max-w-7xl mx-auto space-y-8">
          {/* STATS */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6">
            <div className="rounded-3xl border border-white/10 bg-[#0f223a] p-6 shadow-2xl">
              <p className="text-gray-400">Total Workers</p>
              <p className="mt-2 text-3xl font-bold text-orange-300">
                {formatNumber(stats.total)}
              </p>
            </div>

            <div className="rounded-3xl border border-emerald-500/20 bg-[#0f223a] p-6 shadow-2xl">
              <p className="text-gray-400">Active Workers</p>
              <p className="mt-2 text-3xl font-bold text-emerald-300">
                {formatNumber(stats.active)}
              </p>
            </div>

            <div className="rounded-3xl border border-rose-500/20 bg-[#0f223a] p-6 shadow-2xl">
              <p className="text-gray-400">Terminated Workers</p>
              <p className="mt-2 text-3xl font-bold text-rose-300">
                {formatNumber(stats.terminated)}
              </p>
            </div>

            <div className="rounded-3xl border border-orange-500/20 bg-[#0f223a] p-6 shadow-2xl">
              <p className="text-gray-400">Current Peshgi</p>
              <p className="mt-2 text-3xl font-bold text-orange-300">
                Rs {formatNumber(stats.totalPeshgi)}
              </p>
            </div>
          </div>

          {/* FORM */}
          <section className="relative overflow-hidden rounded-3xl border border-orange-500/20 bg-[#0f223a] shadow-2xl">
            <div className="absolute inset-x-0 top-0 h-24 bg-gradient-to-r from-orange-500/25 via-orange-500/10 to-transparent" />
            <div className="relative p-6 md:p-7">
              <div className="flex flex-col gap-2 md:flex-row md:items-end md:justify-between mb-6">
                <div>
                  <p className="inline-flex rounded-full px-3 py-1 text-xs font-semibold bg-orange-500/15 text-orange-200">
                    Worker Profile
                  </p>
                  <h2 className="text-2xl md:text-3xl font-bold mt-3">
                    {editingWorker ? "Edit Worker" : "Add New Worker"}
                  </h2>
                  <p className="text-gray-400 mt-1">
                    Keep the master worker record clean and stable.
                  </p>
                </div>

                <div className="text-right">
                  <p className="text-xs uppercase tracking-[0.25em] text-gray-500">
                    Date
                  </p>
                  <p className="text-sm text-gray-200 mt-1">{joiningDate}</p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs uppercase tracking-[0.2em] text-gray-400 mb-2">
                    Worker Name
                  </label>
                  <input
                    type="text"
                    placeholder="Worker Name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full rounded-xl bg-[#081a2f] border border-white/10 px-4 py-3 outline-none focus:border-orange-500"
                  />
                </div>

                <div>
                  <label className="block text-xs uppercase tracking-[0.2em] text-gray-400 mb-2">
                    Phone Number
                  </label>
                  <input
                    type="text"
                    placeholder="Phone Number"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full rounded-xl bg-[#081a2f] border border-white/10 px-4 py-3 outline-none focus:border-orange-500"
                  />
                </div>

                <div>
                  <label className="block text-xs uppercase tracking-[0.2em] text-gray-400 mb-2">
                    CNIC
                  </label>
                  <input
                    type="text"
                    placeholder="CNIC"
                    value={cnic}
                    onChange={(e) => setCnic(e.target.value)}
                    className="w-full rounded-xl bg-[#081a2f] border border-white/10 px-4 py-3 outline-none focus:border-orange-500"
                  />
                </div>

                
                <div>
                  <label className="block text-xs uppercase tracking-[0.2em] text-gray-400 mb-2">
                    Worker Type
                  </label>
                  <select
                    value={workerType}
                    onChange={(e) => setWorkerType(e.target.value)}
                    className="w-full rounded-xl bg-[#081a2f] border border-white/10 px-4 py-3 outline-none focus:border-orange-500"
                  >
                    <option value="patheer">Patheer</option>
                    <option value="bharai">Bharai</option>
                    <option value="nakasi">Nakasi</option>
                    <option value="loading">Loading</option>
                    <option value="driver">Driver</option>
                    <option value="jamadar">Jamadar</option>
                  </select>
                </div>

                {roleLoaded && isAdmin && (
                  <div className="md:col-span-2 xl:col-span-3 rounded-2xl border border-orange-500/20 bg-[#081a2f] p-5 space-y-4">
                    <h3 className="text-lg font-semibold text-orange-300">
                      Employment & Payment Settings
                    </h3>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs uppercase tracking-[0.2em] text-gray-400 mb-2">
                          Employment Classification
                        </label>
                        <select
                          value={employmentClassification}
                          onChange={(e) => setEmploymentClassification(e.target.value)}
                          className="w-full rounded-xl bg-[#0f223a] border border-white/10 px-4 py-3 outline-none focus:border-orange-500"
                        >
                          <option value="independent_labour">Independent Labour</option>
                          <option value="fixed_salary">Fixed Salary</option>
                          <option value="jamadar_commission">Jamadar Commission</option>
                        </select>
                      </div>

                      {employmentClassification !== "independent_labour" && (
                        <div>
                          <label className="block text-xs uppercase tracking-[0.2em] text-gray-400 mb-2">
                            Earning Method
                          </label>
                          <select
                            value={salaryType}
                            onChange={(e) => setSalaryType(e.target.value)}
                            className="w-full rounded-xl bg-[#0f223a] border border-white/10 px-4 py-3 outline-none focus:border-orange-500"
                          >
                            <option value="">Select earning method</option>
                            <option value="fixed_monthly">Fixed Monthly</option>
                            <option value="per_1000">Per 1,000 Bricks</option>
                            <option value="both">Both</option>
                          </select>
                        </div>
                      )}

                      {(salaryType === "fixed_monthly" || salaryType === "both") && (
                        <div>
                          <label className="block text-xs uppercase tracking-[0.2em] text-gray-400 mb-2">
                            Monthly Salary (Rs.)
                          </label>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={monthlySalary}
                            onChange={(e) => setMonthlySalary(e.target.value)}
                            placeholder="Enter monthly salary"
                            className="w-full rounded-xl bg-[#0f223a] border border-white/10 px-4 py-3 outline-none focus:border-orange-500"
                          />
                        </div>
                      )}

                      {workerType !== "driver" &&
                      (
                        employmentClassification === "independent_labour" ||
                        salaryType === "per_1000" ||
                        salaryType === "both"
                      ) && (
                          <div>
                            <label className="block text-xs uppercase tracking-[0.2em] text-gray-400 mb-2">
                              Production Rate per 1,000 Bricks (Rs.)
                            </label>
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={productionRate}
                              onChange={(e) => setProductionRate(e.target.value)}
                              placeholder="Enter production rate"
                              className="w-full rounded-xl bg-[#0f223a] border border-white/10 px-4 py-3 outline-none focus:border-orange-500"
                            />
                          </div>
                        )}

                      {workerType === "driver" && (
                        <div>
                          <label className="block text-xs uppercase tracking-[0.2em] text-gray-400 mb-2">
                            Driver Rate per 1,000 Bricks (Rs.)
                          </label>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={driverRate}
                            onChange={(e) => setDriverRate(e.target.value)}
                            placeholder="Enter driver rate"
                            className="w-full rounded-xl bg-[#0f223a] border border-white/10 px-4 py-3 outline-none focus:border-orange-500"
                          />
                        </div>
                      )}

                      {workerType === "jamadar" && (
                        <div>
                          <label className="block text-xs uppercase tracking-[0.2em] text-gray-400 mb-2">
                            Jamadar Commission per 1,000 Bricks (Rs.)
                          </label>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={jamadarCommissionRate}
                            onChange={(e) => setJamadarCommissionRate(e.target.value)}
                            placeholder="Enter commission rate"
                            className="w-full rounded-xl bg-[#0f223a] border border-white/10 px-4 py-3 outline-none focus:border-orange-500"
                          />
                        </div>
                      )}
                    </div>
                  </div>
                )}


                <div>
                  <label className="block text-xs uppercase tracking-[0.2em] text-gray-400 mb-2">
                    Opening Peshgi
                  </label>
                  <input
                    type="number"
                    placeholder="Opening Peshgi"
                    value={openingPeshgi}
                    onChange={(e) => setOpeningPeshgi(e.target.value)}
                    className="w-full rounded-xl bg-[#081a2f] border border-white/10 px-4 py-3 outline-none focus:border-orange-500"
                  />
                </div>

                <div>
                  <label className="block text-xs uppercase tracking-[0.2em] text-gray-400 mb-2">
                    Joining Date
                  </label>
                  <input
                    type="date"
                    value={joiningDate}
                    onChange={(e) => setJoiningDate(e.target.value)}
                    className="w-full rounded-xl bg-[#081a2f] border border-white/10 px-4 py-3 outline-none focus:border-orange-500"
                  />
                </div>

                <div className="md:col-span-2 xl:col-span-3">
                  <label className="block text-xs uppercase tracking-[0.2em] text-gray-400 mb-2">
                    Notes
                  </label>
                  <textarea
                    placeholder="Notes"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="w-full min-h-[110px] rounded-2xl bg-[#081a2f] border border-white/10 px-4 py-3 outline-none focus:border-orange-500"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-3 mt-6">
                <button
                  onClick={saveWorker}
                  disabled={!roleLoaded || saving}
                  className="rounded-xl bg-orange-500 px-6 py-3 font-semibold text-white hover:opacity-90 transition disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {saving
                    ? "Saving..."
                    : editingWorker
                      ? "Update Worker"
                      : "Create Worker"}
                </button>

                {editingWorker && (
                  <button
                    onClick={resetForm}
                    className="rounded-xl bg-white/5 px-6 py-3 font-semibold text-gray-200 hover:bg-white/10 transition border border-white/10"
                  >
                    Cancel
                  </button>
                )}
              </div>
            </div>
          </section>

          {/* JAMADAR ASSIGNMENTS - ADMIN ONLY */}
          {roleLoaded && isAdmin && (
            <section className="rounded-3xl border border-orange-500/20 bg-[#0f223a] p-6 md:p-7 shadow-2xl">
              <div className="mb-6">
                <p className="inline-flex rounded-full px-3 py-1 text-xs font-semibold bg-orange-500/15 text-orange-200">Admin Only</p>
                <h2 className="mt-3 text-2xl font-bold">Jamadar Assignments</h2>
                <p className="mt-1 text-gray-400">Assign production labourers to Jamadars and retain reassignment history.</p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
                <div>
                  <label className="mb-2 block text-xs uppercase tracking-[0.2em] text-gray-400">Labourer</label>
                  <select value={assignmentLabourerId} onChange={(e) => setAssignmentLabourerId(e.target.value)} className="w-full rounded-xl bg-[#081a2f] border border-white/10 px-4 py-3 outline-none focus:border-orange-500">
                    <option value="">Select labourer</option>
                    {eligibleLabourers.map((worker) => {
                      const current = activeAssignmentByLabourer.get(worker.id)
                      const currentName = current?.jamadar?.name || workers.find((w) => w.id === current?.jamadar_worker_id)?.name
                      return <option key={worker.id} value={worker.id}>{worker.name} ({titleCase(worker.worker_type)}){currentName ? ` — Current: ${currentName}` : " — Unassigned"}</option>
                    })}
                  </select>
                </div>
                <div>
                  <label className="mb-2 block text-xs uppercase tracking-[0.2em] text-gray-400">Jamadar</label>
                  <select value={assignmentJamadarId} onChange={(e) => setAssignmentJamadarId(e.target.value)} className="w-full rounded-xl bg-[#081a2f] border border-white/10 px-4 py-3 outline-none focus:border-orange-500">
                    <option value="">Select Jamadar</option>
                    {activeJamadarWorkers.map((worker) => <option key={worker.id} value={worker.id}>{worker.name}</option>)}
                  </select>
                </div>
                <div>
                  <label className="mb-2 block text-xs uppercase tracking-[0.2em] text-gray-400">Effective From</label>
                  <input type="date" value={assignmentDate} onChange={(e) => setAssignmentDate(e.target.value)} className="w-full rounded-xl bg-[#081a2f] border border-white/10 px-4 py-3 outline-none focus:border-orange-500" />
                </div>
                <div>
                  <label className="mb-2 block text-xs uppercase tracking-[0.2em] text-gray-400">Notes (Optional)</label>
                  <input type="text" value={assignmentNotes} onChange={(e) => setAssignmentNotes(e.target.value)} placeholder="Assignment notes" className="w-full rounded-xl bg-[#081a2f] border border-white/10 px-4 py-3 outline-none focus:border-orange-500" />
                </div>
              </div>
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <button onClick={saveJamadarAssignment} disabled={assignmentSaving || assignmentLoading || eligibleLabourers.length === 0 || activeJamadarWorkers.length === 0} className="rounded-xl bg-orange-500 px-6 py-3 font-semibold text-white hover:opacity-90 disabled:opacity-50">
                  {assignmentSaving ? "Saving Assignment..." : "Save Assignment / Reassign"}
                </button>
                <p className="text-xs text-gray-400">Reassignment closes the previous assignment one day before this effective date.</p>
              </div>

              <div className="mt-8">
                <h3 className="mb-3 text-lg font-semibold">Assignment History</h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead><tr className="border-b border-gray-700 text-orange-300"><th className="py-3 pr-4">Labourer</th><th className="py-3 pr-4">Type</th><th className="py-3 pr-4">Jamadar</th><th className="py-3 pr-4">From</th><th className="py-3 pr-4">To</th><th className="py-3 pr-4">Status</th></tr></thead>
                    <tbody>
                      {assignmentLoading ? (
                        <tr><td colSpan={6} className="py-5 text-gray-400">Loading assignments...</td></tr>
                      ) : assignments.length === 0 ? (
                        <tr><td colSpan={6} className="py-5 text-gray-400">No assignments recorded yet.</td></tr>
                      ) : assignments.map((item) => (
                        <tr key={item.id} className="border-b border-gray-800">
                          <td className="py-3 pr-4 font-medium">{item.labourer?.name || workers.find((w) => w.id === item.labourer_worker_id)?.name || "Unknown worker"}</td>
                          <td className="py-3 pr-4 capitalize">{workers.find((w) => w.id === item.labourer_worker_id)?.worker_type || "-"}</td>
                          <td className="py-3 pr-4">{item.jamadar?.name || workers.find((w) => w.id === item.jamadar_worker_id)?.name || "Unknown Jamadar"}</td>
                          <td className="py-3 pr-4 whitespace-nowrap">{item.effective_from}</td>
                          <td className="py-3 pr-4 whitespace-nowrap">{item.effective_to || "—"}</td>
                          <td className="py-3 pr-4"><span className={item.effective_to ? "text-gray-400" : "text-emerald-300"}>{item.effective_to ? "Previous" : "Active"}</span></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>
          )}

          {/* FILTERS */}
          <section className="bg-[#0f223a] border border-white/10 rounded-3xl p-5 md:p-6 shadow-2xl">
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
              <div>
                <h2 className="text-xl font-bold">Worker Directory</h2>
                <p className="text-gray-400 mt-1">
                  Browse workers by status or search across the list.
                </p>
              </div>

              <div className="w-full lg:w-[320px]">
                <input
                  type="text"
                  placeholder="Search worker, phone, CNIC..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="w-full rounded-xl bg-[#081a2f] border border-white/10 px-4 py-3 outline-none focus:border-orange-500"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-3 mt-5">
              <button
                onClick={() => setFilter("all")}
                className={`rounded-xl px-4 py-2 font-semibold transition border ${
                  filter === "all"
                    ? "bg-orange-500 text-white border-orange-500"
                    : "bg-white/5 text-gray-200 border-white/10 hover:bg-white/10"
                }`}
              >
                All Workers
              </button>

              <button
                onClick={() => setFilter("active")}
                className={`rounded-xl px-4 py-2 font-semibold transition border ${
                  filter === "active"
                    ? "bg-emerald-500 text-white border-emerald-500"
                    : "bg-white/5 text-gray-200 border-white/10 hover:bg-white/10"
                }`}
              >
                Active
              </button>

              <button
                onClick={() => setFilter("terminated")}
                className={`rounded-xl px-4 py-2 font-semibold transition border ${
                  filter === "terminated"
                    ? "bg-rose-500 text-white border-rose-500"
                    : "bg-white/5 text-gray-200 border-white/10 hover:bg-white/10"
                }`}
              >
                Terminated
              </button>
            </div>
          </section>

          {/* TABLE */}
          <section className="bg-[#0f223a] border border-white/10 rounded-3xl p-6 md:p-7 shadow-2xl">
            <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4 mb-6">
              <div>
                <h2 className="text-2xl font-bold">Workers List</h2>
                <p className="text-gray-400 mt-1">
                  {loading
                    ? "Loading workers..."
                    : `${filteredWorkers.length} worker${
                        filteredWorkers.length === 1 ? "" : "s"
                      } shown`}
                </p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-gray-700 text-orange-400">
                    <th className="py-3 pr-4">Name</th>
                    <th className="py-3 pr-4">Type</th>
                    <th className="py-3 pr-4">Current Rate</th>
                    <th className="py-3 pr-4">Phone</th>
                    <th className="py-3 pr-4">Join Date</th>
                    <th className="py-3 pr-4">Current Peshgi</th>
                    <th className="py-3 pr-4">Status</th>
                    <th className="py-3 pr-4">Actions</th>
                  </tr>
                </thead>

                <tbody>
                  {loading ? (
                    <tr>
                      <td className="py-6 text-gray-400" colSpan={8}>
                        Loading workers...
                      </td>
                    </tr>
                  ) : filteredWorkers.length === 0 ? (
                    <tr>
                      <td className="py-6 text-gray-400" colSpan={8}>
                        No workers found for the selected filter.
                      </td>
                    </tr>
                  ) : (
                    filteredWorkers.map((worker) => (
                      <tr key={worker.id} className="border-b border-gray-800">
                        <td className="py-4 pr-4 font-medium">{worker.name}</td>
                        <td className="py-4 pr-4 capitalize">
                          {worker.worker_type}
                        </td>
                        <td className="py-4 pr-4">
                          <div className="min-w-[190px] space-y-1">
                            {getWorkerRateLines(worker).length > 0 ? (
                              getWorkerRateLines(worker).map((line) => (
                                <div
                                  key={line}
                                  className="text-emerald-300 text-sm font-medium whitespace-nowrap"
                                >
                                  {line}
                                </div>
                              ))
                            ) : (
                              <span className="text-gray-500">Not set</span>
                            )}
                          </div>
                        </td>
                        <td className="py-4 pr-4">{worker.phone}</td>
                        <td className="py-4 pr-4">
                          {worker.joining_date || "-"}
                        </td>
                        <td className="py-4 pr-4 text-orange-300 font-semibold">
                          Rs {formatNumber(worker.current_peshgi || 0)}
                        </td>
                        <td className="py-4 pr-4 capitalize">
                          {worker.status}
                        </td>
                        <td className="py-4 pr-4">
                          <div className="flex flex-wrap gap-3">
                            <button
                              onClick={() => handleEdit(worker)}
                              className="text-blue-300 hover:text-blue-200 font-medium"
                            >
                              Edit
                            </button>

                            {worker.status === "active" ? (
                              <button
                                onClick={() => terminateWorker(worker.id)}
                                className="text-rose-300 hover:text-rose-200 font-medium"
                              >
                                Terminate
                              </button>
                            ) : (
                              <button
                                onClick={() => reinstateWorker(worker.id)}
                                className="text-emerald-300 hover:text-emerald-200 font-medium"
                              >
                                Reinstate
                              </button>
                            )}
                          </div>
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
    </div>
  )
}
