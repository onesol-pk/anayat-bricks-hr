          <div>
            <p className="text-gray-500">Customer</p>
            <p className="font-semibold">{firstSale.customer_name}</p>
          </div>

          <div>
            <p className="text-gray-500">Type</p>
            <p className="font-semibold">
              {titleCase(firstSale.customer_type)}
            </p>
          </div>

          <div>
            <p className="text-gray-500">Sale Mode</p>
            <p className="font-semibold">{titleCase(firstSale.sale_type)}</p>
          </div>
        </div>

        <div className="mt-6">
          <p className="text-gray-500 text-sm mb-2">Line Items</p>
          <table className="w-full border-collapse">
            <thead>
              <tr>
                <th className="border border-gray-300 px-3 py-2 text-left">
                  Brick Type
                </th>
                <th className="border border-gray-300 px-3 py-2 text-left">
                  Quantity
                </th>
                <th className="border border-gray-300 px-3 py-2 text-left">
                  Rate
                </th>
                <th className="border border-gray-300 px-3 py-2 text-left">
                  Total
                </th>
              </tr>
            </thead>
            <tbody>
              {saleRows.map((row) => (
                <tr key={row.id}>
                  <td className="border border-gray-300 px-3 py-2">
                    {titleCase(row.brick_type)}
                  </td>
                  <td className="border border-gray-300 px-3 py-2">
                    {formatMoney(row.quantity)}
                  </td>
                  <td className="border border-gray-300 px-3 py-2">
                    Rs {formatMoney(row.rate)}
                  </td>
                  <td className="border border-gray-300 px-3 py-2">
                    Rs {formatMoney(row.total_amount)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="grid grid-cols-2 gap-4 mt-6 text-sm">
          <div>
            <p className="text-gray-500">Total Quantity</p>
            <p className="font-semibold">{formatMoney(totalQuantity)}</p>
          </div>

          <div>
            <p className="text-gray-500">Grand Total</p>
            <p className="font-semibold">Rs {formatMoney(grandTotal)}</p>
          </div>

          <div>
            <p className="text-gray-500">Paid Amount</p>
            <p className="font-semibold">Rs {formatMoney(paidAmount)}</p>
          </div>

          <div>
            <p className="text-gray-500">Balance After</p>
            <p className="font-semibold">Rs {formatMoney(balanceAfter)}</p>
          </div>

          <div>
            <p className="text-gray-500">Driver</p>
            <p className="font-semibold">{firstSale.driver_name || "-"}</p>
          </div>

          <div>
            <p className="text-gray-500">Driver Phone</p>
            <p className="font-semibold">{firstSale.driver_phone || "-"}</p>
          </div>

          <div>
            <p className="text-gray-500">Tractor</p>
            <p className="font-semibold">
              {titleCase(firstSale.tractor_type) || "-"}
            </p>
          </div>
        </div>

        <div className="mt-6">
          <p className="text-gray-500 text-sm">Notes</p>
          <p className="font-semibold">{firstSale.notes || "-"}</p>
        </div>
      </div>

      <style jsx global>{`
        @media print {
          body {
            background: #fff !important;
          }

          .no-print {
            display: none !important;
          }

          .sale-print-card {
            margin: 0 auto 24px auto !important;
            page-break-inside: avoid;
            break-inside: avoid;
            border: 1px solid #ccc !important;
            box-shadow: none !important;
          }
        }
      `}</style>
    </div>
  )
}
