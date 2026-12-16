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
