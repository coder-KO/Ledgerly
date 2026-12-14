import { format } from 'date-fns'
import type { Transaction } from './types'
import { ledgerSort, shortDate } from './format'

export interface ExportInput {
  bookName: string
  currency: string
  rangeLabel: string
  filterSummary: string[]
  rows: Transaction[]
  nameOf: (userId: string | null) => string
}

function fileBase(bookName: string) {
  const slug = bookName.trim().replace(/[^\w\- ]+/g, '').replace(/\s+/g, '-').toLowerCase() || 'book'
  return `${slug}-${format(new Date(), 'yyyy-MM-dd')}`
}

function withBalance(rows: Transaction[]) {
  let bal = 0
  return [...rows].sort(ledgerSort).map((t) => {
    bal += t.type === 'in' ? Number(t.amount) : -Number(t.amount)
    return { t, bal }
  })
}

function totals(rows: Transaction[]) {
  const tin = rows.filter((r) => r.type === 'in').reduce((s, r) => s + Number(r.amount), 0)
  const tout = rows.filter((r) => r.type === 'out').reduce((s, r) => s + Number(r.amount), 0)
  return { tin, tout, net: tin - tout }
}

function download(blob: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}

export async function exportExcel(input: ExportInput) {
  const { default: ExcelJS } = await import('exceljs')
  const wb = new ExcelJS.Workbook()
  wb.creator = 'Ledgerly'
  const ws = wb.addWorksheet('Transactions', { views: [{ state: 'frozen', ySplit: 5 }] })
  const numFmt = '#,##0.00'

  ws.mergeCells('A1:I1')
  ws.getCell('A1').value = input.bookName
  ws.getCell('A1').font = { size: 16, bold: true }
  ws.mergeCells('A2:I2')
  ws.getCell('A2').value = [input.rangeLabel, ...input.filterSummary].join(' · ') + ` · Currency: ${input.currency}`
  ws.getCell('A2').font = { color: { argb: 'FF71717A' } }

  const { tin, tout, net } = totals(input.rows)
  ws.getRow(3).values = ['Cash in', tin, '', 'Cash out', tout, '', 'Net balance', net]
  ;[2, 5, 8].forEach((c) => { ws.getRow(3).getCell(c).numFmt = numFmt; ws.getRow(3).getCell(c).font = { bold: true } })

  const header = ['Date', 'Type', 'Description', 'Party', 'Category', 'Cash In', 'Cash Out', 'Balance', 'Added by']
  const hr = ws.getRow(5)
  hr.values = header
  hr.font = { bold: true, color: { argb: 'FFFFFFFF' } }
  hr.eachCell((c) => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF18181B' } } })

  withBalance(input.rows).forEach(({ t, bal }) => {
    const r = ws.addRow([
      new Date(t.txn_date + 'T00:00:00'),
      t.type === 'in' ? 'Cash In' : 'Cash Out',
      t.description ?? '',
      t.party ?? '',
      t.category ?? '',
      t.type === 'in' ? Number(t.amount) : null,
      t.type === 'out' ? Number(t.amount) : null,
      bal,
      input.nameOf(t.created_by),
    ])
    r.getCell(1).numFmt = 'dd mmm yyyy'
    ;[6, 7, 8].forEach((c) => (r.getCell(c).numFmt = numFmt))
    r.getCell(6).font = { color: { argb: 'FF059669' } }
    r.getCell(7).font = { color: { argb: 'FFE11D48' } }
  })

  ws.columns.forEach((col, i) => { col.width = [14, 10, 36, 22, 18, 14, 14, 14, 18][i] })
  ws.autoFilter = { from: { row: 5, column: 1 }, to: { row: 5, column: header.length } }

  const buf = await wb.xlsx.writeBuffer()
  download(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), fileBase(input.bookName) + '.xlsx')
}

export async function exportPdf(input: ExportInput) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')])
  const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' })
  // Built-in PDF fonts lack symbols like ₹, so amounts are plain numbers with the currency code in the header.
  const n = (v: number) => v.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  const W = doc.internal.pageSize.getWidth()

  doc.setFont('helvetica', 'bold').setFontSize(18).text(input.bookName, 40, 50)
  doc.setFont('helvetica', 'normal').setFontSize(10).setTextColor(113, 113, 122)
  doc.text([input.rangeLabel, ...input.filterSummary].join('  ·  ') + `  ·  Amounts in ${input.currency}`, 40, 68)
  doc.text(`Generated ${format(new Date(), 'd MMM yyyy, h:mm a')}`, W - 40, 50, { align: 'right' })

  const { tin, tout, net } = totals(input.rows)
  const boxes: [string, string, [number, number, number]][] = [
    ['Cash in', n(tin), [5, 150, 105]],
    ['Cash out', n(tout), [225, 29, 72]],
    ['Net balance', (net < 0 ? '-' : '') + n(Math.abs(net)), [24, 24, 27]],
  ]
  boxes.forEach(([label, val, rgb], i) => {
    const x = 40 + i * 180
    doc.setDrawColor(228, 228, 231).roundedRect(x, 84, 168, 50, 6, 6)
    doc.setFontSize(9).setTextColor(113, 113, 122).text(label, x + 12, 102)
    doc.setFont('helvetica', 'bold').setFontSize(14).setTextColor(...rgb).text(val, x + 12, 123)
    doc.setFont('helvetica', 'normal')
  })

  const body = withBalance(input.rows).reverse().map(({ t, bal }) => [
    shortDate(t.txn_date),
    t.description ?? '',
    t.party ?? '',
    t.category ?? '',
    t.type === 'in' ? n(Number(t.amount)) : '',
    t.type === 'out' ? n(Number(t.amount)) : '',
    (bal < 0 ? '-' : '') + n(Math.abs(bal)),
    input.nameOf(t.created_by),
  ])

  autoTable(doc, {
    startY: 152,
    head: [['Date', 'Description', 'Party', 'Category', 'Cash In', 'Cash Out', 'Balance', 'Added by']],
    body,
    styles: { fontSize: 9, cellPadding: 6, lineColor: [228, 228, 231], lineWidth: { bottom: 0.5 } as never },
    headStyles: { fillColor: [24, 24, 27], textColor: 255, fontStyle: 'bold' },
    columnStyles: {
      0: { cellWidth: 70 },
      4: { halign: 'right', textColor: [5, 150, 105] },
      5: { halign: 'right', textColor: [225, 29, 72] },
      6: { halign: 'right', fontStyle: 'bold' },
    },
    alternateRowStyles: { fillColor: [250, 250, 250] },
    margin: { left: 40, right: 40 },
    didDrawPage: () => {
      const h = doc.internal.pageSize.getHeight()
      doc.setFontSize(8).setTextColor(161, 161, 170)
      doc.text(`Ledgerly · ${input.bookName}`, 40, h - 20)
      doc.text(`Page ${doc.getNumberOfPages()}`, W - 40, h - 20, { align: 'right' })
    },
  })

  download(doc.output('blob'), fileBase(input.bookName) + '.pdf')
}
