import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import * as FileSystem from 'expo-file-system/legacy';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { shortOrderId } from './format';

// Remembers the folder the trader picked the first time they downloaded a
// PDF, so the Storage Access Framework folder-picker only ever shows up
// once instead of on every single download.
const DOWNLOAD_DIR_KEY = 'pdfDownloadDirUri';

// Per-party receipt (one farmer's loading, or one customer's delivery)
// — every scale reading, rate, and total amount, meant to be shared
// straight to that farmer/customer right after weighing is done rather
// than waiting for the whole order to finish. `canSeeRate`/`canSeeAmount`
// are already-resolved booleans (the calling screen's own staffVisibility
// checks), not a generic canSee(key) function, since there's only ever
// one party's line here.
// Just the <body> content for one party's receipt — shared by the
// single-party export (wrapped in its own full document below) and the
// "all parties" combined export (several of these concatenated into one
// document, one per page). Pulled out so neither export duplicates the
// actual table-building logic.
function buildPartyBody({ order, party, line, totals, side, canSeeRate, canSeeAmount }) {
  const rupee = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const address = [party.area || party.address, party.district, party.state, party.pincode]
    .filter(Boolean)
    .join(', ');
  const heading = side === 'farmer' ? 'Loading Receipt' : 'Delivery Receipt';

  // Sub-farmers (loading) / sub-customers (delivery) — see
  // NewOrderScreen's repeatable name+location list under a single
  // registered party. Only shown when actually used for this line.
  const subParties = (side === 'farmer' ? line.subFarmers : line.subCustomers) || [];
  const mainLabel = side === 'farmer' ? 'Main farmer' : 'Main customer';
  const subPartyName = (id) => subParties.find((sp) => sp.id === id)?.name || mainLabel;
  const location = line.location || subParties[0]?.location || '';

  // A "minus" reading (correction — lame bird, wrong entry, etc.) is
  // stored as negative pieces/weight — same number, just subtracted
  // instead of added when totalled. Shown in red here so it reads as a
  // correction, not a mistake in the receipt itself, with its note (if
  // any) explaining why.
  const hasAnyNote = line.weighings.some((w) => w.note);
  const readingValue = (n) => (n < 0 ? `<span style="color:#B3432B;font-weight:600">${n}</span>` : n);
  const readingTime = (w) =>
    w.createdAt
      ? new Date(w.createdAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })
      : '';
  const readingRowHtml = (w, i) =>
    `<tr><td>${i + 1}</td><td>${readingValue(w.pieces)}</td><td>${readingValue(Number(w.weightKg || 0).toFixed(3))} kg</td><td>${readingTime(w)}</td>${
      hasAnyNote ? `<td style="color:#B3432B;font-style:italic">${w.note || ''}</td>` : ''
    }</tr>`;
  const readingsHeaderHtml = `<tr><th>#</th><th>Pieces</th><th>Weight</th><th>Time</th>${hasAnyNote ? '<th>Note</th>' : ''}</tr>`;
  const readingsColspan = 4 + (hasAnyNote ? 1 : 0);

  // Row 0 is just the main party's own location (no name — see
  // NewOrderScreen), so grouping only kicks in once a genuinely different
  // (named) sub-farmer/sub-customer has been added — otherwise this is
  // the same flat single-table receipt as always.
  const namedSubParties = subParties.filter((sp) => sp.name);
  const readingsSectionHtml =
    namedSubParties.length > 0
      ? (() => {
          const buckets = {};
          line.weighings.forEach((w, i) => {
            const key = w.subFarmerId || '__main__';
            if (!buckets[key]) buckets[key] = [];
            buckets[key].push(readingRowHtml(w, i));
          });
          const order = [{ id: null, key: '__main__' }, ...namedSubParties.map((sp) => ({ id: sp.id, key: sp.id }))];
          return order
            .filter((o) => buckets[o.key]?.length)
            .map(
              (o) => `
        <h3 style="font-size:13px;margin:12px 0 4px;color:#22301F;">${subPartyName(o.id)}</h3>
        <table>
          <thead>${readingsHeaderHtml}</thead>
          <tbody>${buckets[o.key].join('')}</tbody>
        </table>`
            )
            .join('');
        })()
      : `<table>
          <thead>${readingsHeaderHtml}</thead>
          <tbody>${line.weighings.map((w, i) => readingRowHtml(w, i)).join('') || `<tr><td colspan="${readingsColspan}">No readings recorded.</td></tr>`}</tbody>
        </table>`;

  const due = totals.due;

  const isPieceRate = line.rateUnit === 'piece';
  // A sub-farmer/sub-customer added with its own rate (AddReadingScreen's
  // "+ Add new farmer/customer (different rate)") is billed at THAT rate
  // instead of the line's — see lineTotals in AppContext.js. Mirrors that
  // same per-group resolution here so the receipt's numbers always match
  // what the trader actually gets billed.
  const rateForSubParty = (id) => {
    const sp = id && subParties.find((s) => s.id === id);
    return sp && Number(sp.rate) > 0 ? Number(sp.rate) : Number(line.rate || 0);
  };
  const hasCustomRates = subParties.some((sp) => Number(sp.rate) > 0);
  const subPartyTotals = () => {
    const buckets = {};
    line.weighings.forEach((w) => {
      const key = w.subFarmerId || '__main__';
      if (!buckets[key]) buckets[key] = { subFarmerId: w.subFarmerId || null, pieces: 0, weightKg: 0 };
      buckets[key].pieces += Number(w.pieces || 0);
      buckets[key].weightKg += Number(w.weightKg || 0);
    });
    return Object.values(buckets)
      .filter((b) => b.pieces > 0)
      .map((b) => {
        const rate = rateForSubParty(b.subFarmerId);
        const quantity = isPieceRate ? b.pieces : b.weightKg;
        return { ...b, rate, amount: quantity * rate };
      });
  };

  return `
        <div class="meta">${heading} · Order #${shortOrderId(order.id)} · ${order.date}</div>
        <h1>${party.name}</h1>
        ${address ? `<div class="meta">${address}</div>` : ''}
        ${location ? `<div class="meta">📍 ${location}</div>` : ''}

        <h2>Weighing Readings</h2>
        ${readingsSectionHtml}

        ${
          namedSubParties.length > 0
            ? `<h2>${side === 'farmer' ? 'Sub-farmer' : 'Sub-customer'} Totals</h2>
        <table>
          <thead><tr><th>Name</th><th>Pieces</th><th>Weight</th>${canSeeRate ? '<th>Rate</th>' : ''}${canSeeAmount ? '<th>Amount</th>' : ''}</tr></thead>
          <tbody>${subPartyTotals()
            .map(
              (b) =>
                `<tr><td>${subPartyName(b.subFarmerId)}</td><td>${b.pieces}</td><td>${!isPieceRate || b.weightKg > 0 ? `${Number(b.weightKg || 0).toFixed(3)} kg` : '—'}</td>${
                  canSeeRate ? `<td>₹${b.rate.toFixed(2)}/${isPieceRate ? 'piece' : 'kg'}</td>` : ''
                }${canSeeAmount ? `<td>${rupee(b.amount)}</td>` : ''}</tr>`
            )
            .join('')}</tbody>
        </table>`
            : ''
        }

        <h2>Totals</h2>
        <table class="totals">
          <tbody>
            <tr><td>Total pieces</td><td>${totals.pieces}</td></tr>
            ${
              !isPieceRate || totals.weightKg > 0
                ? `<tr><td>Total weight</td><td>${Number(totals.weightKg || 0).toFixed(3)} kg</td></tr>
            <tr><td>Avg weight/bird</td><td>${totals.avgWeight.toFixed(3)} kg</td></tr>`
                : ''
            }
            ${
              canSeeRate
                ? hasCustomRates
                  ? `<tr><td>Rate</td><td>Mixed — see ${side === 'farmer' ? 'sub-farmer' : 'sub-customer'} totals above</td></tr>`
                  : `<tr><td>Rate</td><td>₹${Number(line.rate || 0).toFixed(2)}/${line.rateUnit === 'piece' ? 'piece' : 'kg'}</td></tr>`
                : ''
            }
            ${
              canSeeAmount && totals.weakAmount > 0
                ? `<tr><td>Fresh bird</td><td>${totals.pieces - totals.weakPieces} pc${!isPieceRate || totals.normalWeightKg > 0 ? ` · ${Number(totals.normalWeightKg || 0).toFixed(3)} kg` : ''} = ${rupee(totals.normalAmount)}</td></tr>
                   ${(totals.weakBatches || [])
                     .map(
                       (wb, wi) =>
                         `<tr><td>Lame bird${totals.weakBatches.length > 1 ? ` #${wi + 1}` : ''}${canSeeRate ? ` (₹${Number(wb.rate || 0).toFixed(2)}/${line.rateUnit === 'piece' ? 'piece' : 'kg'})` : ''}</td><td>${wb.pieces} pc${!isPieceRate || wb.weightKg > 0 ? ` · ${Number(wb.weightKg || 0).toFixed(3)} kg` : ''} = ${rupee(wb.amount)}</td></tr>`
                     )
                     .join('')}`
                : ''
            }
            ${canSeeAmount ? `<tr><td>Total amount</td><td>${rupee(totals.amount)}</td></tr>` : ''}
            ${
              canSeeAmount && (totals.payments || []).length > 0
                ? totals.payments
                    .map(
                      (p) =>
                        `<tr><td>Paid${p.mode ? ` (${p.mode[0].toUpperCase()}${p.mode.slice(1)})` : ''}${
                          p.note ? `<br/><span style="font-size:11px;font-style:italic;color:#6B6557">${p.note}</span>` : ''
                        }</td><td>${rupee(p.amount)}</td></tr>`
                    )
                    .join('')
                : ''
            }
            ${
              canSeeAmount && due > 0
                ? `<tr><td>Due</td><td>${rupee(due)}</td></tr>`
                : canSeeAmount && due < 0
                  ? `<tr><td>Advance</td><td>${rupee(-due)}</td></tr>`
                  : ''
            }
          </tbody>
        </table>`;
}

const PDF_PAGE_STYLE = `
          body { font-family: -apple-system, Roboto, sans-serif; padding: 24px; color: #22301F; }
          h1 { font-size: 20px; margin-bottom: 2px; }
          h2 { font-size: 15px; margin-top: 24px; margin-bottom: 8px; color: #6B6557; }
          table { width: 100%; border-collapse: collapse; margin-bottom: 8px; }
          th, td { text-align: left; padding: 6px 8px; border-bottom: 1px solid #E4DFD3; font-size: 13px; }
          th { color: #6B6557; font-weight: 600; }
          .meta { color: #6B6557; font-size: 12px; margin-bottom: 4px; }
          .totals td:first-child { color: #6B6557; }
          .totals td:last-child { font-weight: 600; text-align: right; }
`;

function buildPartyHtml(params) {
  return `
    <html>
      <head>
        <meta charset="utf-8" />
        <style>${PDF_PAGE_STYLE}</style>
      </head>
      <body>${buildPartyBody(params)}</body>
    </html>`;
}

// One combined PDF covering a party's own line plus every one of its
// sub-farmer/sub-customer groups (each its own receipt — readings, rate,
// amount — exactly as its individual export shows), one per printed page,
// instead of exporting them one at a time.
function buildMultiPartyHtml({ order, sections }) {
  const pages = sections
    .map((params, i) => `<div${i > 0 ? ' style="page-break-before:always"' : ''}>${buildPartyBody(params)}</div>`)
    .join('');
  const heading = sections[0]?.side === 'farmer' ? 'Combined Loading Receipt' : 'Combined Delivery Receipt';
  return `
    <html>
      <head>
        <meta charset="utf-8" />
        <style>${PDF_PAGE_STYLE}</style>
      </head>
      <body>
        <div class="meta">${heading} · Order #${shortOrderId(order.id)} · ${order.date}</div>
        ${pages}
      </body>
    </html>`;
}

function safeFileName(party, side) {
  const kind = side === 'farmer' ? 'Loading' : 'Delivery';
  const name = (party.name || 'Receipt').replace(/[^a-zA-Z0-9]+/g, '_');
  return `${name}_${kind}_Receipt.pdf`;
}

function safeMultiFileName(order, side, sections) {
  const kind = side === 'farmer' ? 'Loading' : 'Delivery';
  const name = (sections?.[0]?.party?.name || 'Combined').replace(/[^a-zA-Z0-9]+/g, '_');
  return `${name}_${kind}_Combined.pdf`;
}

// Shared by generatePartyPdf/generateLedgerPdf — renders HTML to an
// actual PDF file (cache dir, random name from expo-print) and copies it
// next to a human-readable filename so the Share sheet / saved file shows
// something sensible instead of a random UUID. copyAsync throws if a file
// already sits at destUri (re-export of the same party uses the same
// fixed filename), so clear it first instead of only ever working once.
async function printAndCopy(html, filename) {
  const { uri } = await Print.printToFileAsync({ html, base64: false });
  const destUri = `${FileSystem.cacheDirectory}${filename}`;
  try {
    await FileSystem.deleteAsync(destUri, { idempotent: true });
    await FileSystem.copyAsync({ from: uri, to: destUri });
    return { uri: destUri, filename };
  } catch (e) {
    // Expo Go sometimes can't read expo-print's own temp file via
    // FileSystem right after it's created (sandboxing quirk, doesn't
    // happen in a standalone build) — fall back to the original file
    // rather than failing the whole export over a cosmetic rename.
    return { uri, filename };
  }
}

// Step 1: renders the HTML to an actual PDF file and copies it next to a
// human-readable filename. Returns the uri Share/Download both then
// reuse — the PDF itself is only ever generated once per tap of "Export".
export async function generatePartyPdf(params) {
  const html = buildPartyHtml(params);
  return printAndCopy(html, safeFileName(params.party, params.side));
}

// `params` is { order, sections }, where `sections` is one buildPartyHtml-
// shaped params object per party/group — this farmer or customer's own
// line, plus one more per sub-farmer/sub-customer group it has (built by
// the calling screen) — see the "This farmer's/customer's full PDF"
// button on Loading/Delivery Weighing.
export async function generateMultiPartyPdf(params) {
  const html = buildMultiPartyHtml(params);
  return printAndCopy(html, safeMultiFileName(params.order, params.sections[0]?.side, params.sections));
}

// A farmer/customer's running account — every order they've been part of
// (excluding archived, same as the History screen) plus every standalone
// payment recorded against them, so the trader has something to physically
// hand over or WhatsApp when settling up.
function buildLedgerHtml({ party, type, ledger }) {
  const rupee = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const address = [party.area || party.address, party.district, party.state, party.pincode]
    .filter(Boolean)
    .join(', ');
  const heading = type === 'farmer' ? 'Farmer Ledger' : 'Customer Ledger';

  // One chronological khata-style table — orders and payments interleaved
  // by date, each in its own columns (no colspan merging — an order row
  // just leaves "Payment Details" blank and a payment row leaves
  // "Order"/"Qty · Rate" blank) — instead of two separate tables, so the
  // running balance actually reads top-to-bottom as it changes over time.
  // An order row shows that order's OWN amount/paid/due; a payment row
  // shows the RUNNING due across everything so far (every order's due so
  // far minus every payment so far), which is the number that actually
  // matters once money has changed hands.
  // An order can carry multiple bird-type/rate groups (main + named sub-
  // farmers/customers) billed at different rates — one blended pieces/
  // weight/rate line would hide that, same issue as the in-app history
  // screen. Each group gets its own row (bird type + its own qty/weight/
  // rate/amount), followed by a final bold "Total" row for that order with
  // the gross amount/paid/due — so the ledger still reads as one row per
  // order for running-balance purposes (the due is only ever added once).
  const orderEvents = [];
  ledger.rows.forEach((r) => {
    const groups = r.groups && r.groups.length > 0 ? r.groups : [{ label: null, birdType: null, pieces: r.pieces, weightKg: r.weightKg, rate: r.rate, amount: r.amount }];
    const multi = groups.length > 1;
    groups.forEach((g, i) => {
      const isGroupPieceRate = r.rateUnit === 'piece';
      const qtyLabel = `${g.birdType ? `${g.birdType} · ` : ''}${g.pieces} pc`;
      const weightCell = !isGroupPieceRate || Number(g.weightKg || 0) > 0 ? `${Number(g.weightKg || 0).toFixed(3)} kg` : '—';
      orderEvents.push({
        date: r.date,
        due: 0,
        html: `<tr><td>${i === 0 ? r.date : ''}</td><td>${i === 0 ? `#${shortOrderId(r.orderId)}` : ''}</td><td></td><td>${qtyLabel}</td><td>${weightCell}</td><td>₹${Number(g.rate || 0).toFixed(2)}/${r.rateUnit === 'piece' ? 'piece' : 'kg'}</td><td>${rupee(g.amount)}</td><td>${multi ? '' : rupee(g.amount - r.due)}</td><td>${multi ? '' : rupee(r.due)}</td></tr>`,
      });
    });
    if (multi) {
      const totalWeightCell = r.rateUnit !== 'piece' || Number(r.weightKg || 0) > 0 ? `${Number(r.weightKg || 0).toFixed(3)} kg` : '—';
      orderEvents.push({
        date: r.date,
        due: r.due,
        html: `<tr style="font-weight:600"><td></td><td></td><td></td><td>Total</td><td>${totalWeightCell}</td><td></td><td>${rupee(r.amount)}</td><td>${rupee(r.amount - r.due)}</td><td>${rupee(r.due)}</td></tr>`,
      });
    } else {
      orderEvents[orderEvents.length - 1].due = r.due;
    }
  });
  const paymentEvents = ledger.payments.map((p) => {
    // "Round-off" isn't real cash — it's the trader waiving a small
    // leftover amount instead of carrying it as due/advance — so it gets
    // its own description entirely rather than "Paid by X - Round-off".
    const isRoundoff = p.paymentMode === 'roundoff';
    const modeLabel = isRoundoff ? '' : p.paymentMode ? p.paymentMode[0].toUpperCase() + p.paymentMode.slice(1) : '';
    const base = isRoundoff
      ? p.payeeName
        ? `Round-off (${p.payeeName})`
        : 'Round-off'
      : p.payeeName
        ? `Paid by ${p.payeeName}`
        : type === 'farmer'
          ? 'Amount Paid'
          : 'Payment received';
    const withMode = modeLabel ? `${base} - ${modeLabel}` : base;
    return {
      date: p.date,
      isPayment: true,
      amount: Number(p.amount || 0),
      desc: p.note ? `${withMode} (${p.note})` : withMode,
    };
  });
  // Stable sort keeps same-day orders before same-day payments (array
  // order going in), matching how a trader would read a day's events.
  const events = [...orderEvents, ...paymentEvents].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

  let runningDue = 0;
  const historyRows = events
    .map((e) => {
      if (!e.isPayment) {
        runningDue += e.due;
        return e.html;
      }
      runningDue -= e.amount;
      const dueCell = runningDue >= 0 ? rupee(runningDue) : `<span style="color:#3E7A4C">Advance ${rupee(-runningDue)}</span>`;
      return `<tr><td>${e.date}</td><td></td><td>${e.desc}</td><td></td><td></td><td></td><td></td><td>${rupee(e.amount)}</td><td>${dueCell}</td></tr>`;
    })
    .join('');

  const totalSale = ledger.rows.reduce((s, r) => s + r.amount, 0);
  const amountReceived =
    ledger.rows.reduce((s, r) => s + (r.amount - r.due), 0) + ledger.payments.reduce((s, p) => s + Number(p.amount || 0), 0);

  return `
    <html>
      <head>
        <meta charset="utf-8" />
        <style>
          body { font-family: -apple-system, Roboto, sans-serif; padding: 24px; color: #22301F; }
          h1 { font-size: 20px; margin-bottom: 2px; }
          h2 { font-size: 15px; margin-top: 24px; margin-bottom: 8px; color: #6B6557; }
          table { width: 100%; border-collapse: collapse; margin-bottom: 8px; table-layout: fixed; }
          th, td { text-align: left; padding: 6px 8px; border-bottom: 1px solid #E4DFD3; font-size: 13px; white-space: nowrap; overflow: hidden; }
          th { color: #6B6557; font-weight: 600; }
          .history th:nth-child(3), .history td:nth-child(3),
          .history th:nth-child(4), .history td:nth-child(4) { white-space: normal; overflow: visible; }
          .meta { color: #6B6557; font-size: 12px; margin-bottom: 4px; }
          .totals td:first-child { color: #6B6557; }
          .totals td:last-child { font-weight: 600; text-align: right; }
        </style>
      </head>
      <body>
        <div class="meta">${heading} · ${new Date().toISOString().slice(0, 10)}</div>
        <h1>${party.name}</h1>
        ${address ? `<div class="meta">${address}</div>` : ''}

        <h2>History</h2>
        <table class="history">
          <colgroup>
            <col style="width: 10%" /><col style="width: 7%" /><col style="width: 20%" /><col style="width: 13%" />
            <col style="width: 9%" /><col style="width: 9%" /><col style="width: 11%" /><col style="width: 10%" /><col style="width: 11%" />
          </colgroup>
          <thead><tr><th>Date</th><th>Order</th><th>Payment Details</th><th>Qty</th><th>Weight</th><th>Rate</th><th>Amount</th><th>Paid</th><th>Due</th></tr></thead>
          <tbody>${historyRows || '<tr><td colspan="9">No orders or payments recorded.</td></tr>'}</tbody>
        </table>

        <h2>Summary</h2>
        <table class="totals">
          <tbody>
            <tr><td>${type === 'farmer' ? 'Total Purchase' : 'Total sale'}</td><td>${rupee(totalSale)}</td></tr>
            <tr><td>${type === 'farmer' ? 'Amount Paid' : 'Amount received'}</td><td>${rupee(amountReceived)}</td></tr>
            ${
              ledger.totalAdvance > 0
                ? `<tr><td>Total advance</td><td>${rupee(ledger.totalAdvance)}</td></tr>`
                : `<tr><td>Total due</td><td>${rupee(ledger.totalDue)}</td></tr>`
            }
          </tbody>
        </table>
      </body>
    </html>`;
}

function safeLedgerFileName(party, type) {
  const kind = type === 'farmer' ? 'Farmer' : 'Customer';
  const name = (party.name || 'Ledger').replace(/[^a-zA-Z0-9]+/g, '_');
  return `${name}_${kind}_Ledger.pdf`;
}

// Whole-order summary — every farmer/customer group (loading + delivery,
// same per-group rows the Order Detail screen itself shows, so this never
// double-counts a deleted or renamed group the way re-deriving it here
// would risk), expenses, and the Profit & Loss breakdown, all in one PDF
// instead of needing a separate export per party.
function buildOrderSummaryHtml({ order, farmerRows, customerRows, tot, expenseGroups, t }) {
  const rupee = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const partyRows = (rows, unit) =>
    rows
      .map(
        (r) =>
          `<tr><td>${r.child ? '&nbsp;&nbsp;↳ ' : ''}${r.label}</td><td>${unit === 'piece' ? `${r.pieces} pc` : `${Number(r.weightKg || 0).toFixed(3)} kg`}</td><td>${rupee(r.rate)}</td><td>${rupee(r.amount)}</td></tr>`
      )
      .join('');

  const expenseRows = (expenseGroups || [])
    .map(
      (g) =>
        `<tr><td>${g.typeName}</td><td>${rupee(g.groupTotal)}</td></tr>`
    )
    .join('');

  return `
    <html>
      <head>
        <meta charset="utf-8" />
        <style>${PDF_PAGE_STYLE}</style>
      </head>
      <body>
        <div class="meta">Order Summary · ${order.date}</div>
        <h1>${t('order_hash')} #${shortOrderId(order.id)}</h1>

        <h2>${t('section_loading')}</h2>
        <table>
          <thead><tr><th>Farmer</th><th>Qty</th><th>Rate</th><th>Amount</th></tr></thead>
          <tbody>${partyRows(farmerRows, tot.pickupUnit) || '<tr><td colspan="4">—</td></tr>'}</tbody>
        </table>

        <h2>${t('section_unloading')}</h2>
        <table>
          <thead><tr><th>Customer</th><th>Qty</th><th>Rate</th><th>Amount</th></tr></thead>
          <tbody>${partyRows(customerRows, tot.deliveryUnit) || '<tr><td colspan="4">—</td></tr>'}</tbody>
        </table>

        ${
          order.expenses.length > 0
            ? `<h2>${t('section_expenses')}</h2>
        <table class="totals">
          <tbody>${expenseRows}<tr><td>${t('label_total')}</td><td>${rupee(tot.expenseTotal)}</td></tr></tbody>
        </table>`
            : ''
        }

        <h2>${t('section_profit')}</h2>
        <table class="totals">
          <tbody>
            <tr><td>${t('label_totalPickup')}</td><td>${rupee(tot.purchaseCost)}</td></tr>
            <tr><td>${t('label_totalDelivery')}</td><td>${rupee(tot.normalDeliveryAmount + tot.weakAmountTotal)}</td></tr>
            ${tot.rejectedWeakAmount > 0 ? `<tr><td>${t('row_totalSaleRevenue')}</td><td>${rupee(tot.saleRevenue)}</td></tr>` : ''}
            <tr><td>${tot.grossProfit >= 0 ? t('row_grossProfit') : t('row_grossLoss')}</td><td>${rupee(Math.abs(tot.grossProfit))}</td></tr>
            ${tot.vehicleCost > 0 ? `<tr><td>${t('row_vehicleCost')}</td><td>${rupee(tot.vehicleCost)}</td></tr>` : ''}
            ${order.expenses.length > 0 ? `<tr><td>${t('section_expenses')}</td><td>${rupee(tot.expenseTotal)}</td></tr>` : ''}
            <tr><td><b>${tot.netProfit >= 0 ? t('row_netProfit') : t('row_netLoss')}</b></td><td><b>${rupee(Math.abs(tot.netProfit))}</b></td></tr>
          </tbody>
        </table>
      </body>
    </html>`;
}

function safeOrderSummaryFileName(order) {
  return `Order_${shortOrderId(order.id)}_Summary.pdf`;
}

export async function generateOrderSummaryPdf(params) {
  const html = buildOrderSummaryHtml(params);
  return printAndCopy(html, safeOrderSummaryFileName(params.order));
}

export async function generateLedgerPdf(params) {
  const html = buildLedgerHtml(params);
  return printAndCopy(html, safeLedgerFileName(params.party, params.type));
}

// Opens the device's native print-preview on the already-generated PDF
// file — lets the trader see exactly how it looks before sharing/saving,
// without needing a bundled PDF-viewer library.
export async function previewPartyPdf(uri) {
  await Print.printAsync({ uri });
}

export async function sharePartyPdf(uri, title) {
  const canShare = await Sharing.isAvailableAsync();
  if (!canShare) {
    throw new Error('Sharing is not available on this device');
  }
  await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: title, UTI: 'com.adobe.pdf' });
}

// Android: lets the trader pick a real folder (e.g. Downloads) via the
// system's Storage Access Framework and saves an actual copy there.
// iOS has no equivalent public "Downloads" location the app can write
// to directly, so it falls back to the share sheet's own "Save to
// Files" option instead.
async function writeToDirectory(directoryUri, uri, filename) {
  const base64 = await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 });
  const destUri = await FileSystem.StorageAccessFramework.createFileAsync(directoryUri, filename, 'application/pdf');
  await FileSystem.writeAsStringAsync(destUri, base64, { encoding: FileSystem.EncodingType.Base64 });
}

export async function downloadPartyPdf(uri, filename) {
  if (FileSystem.StorageAccessFramework) {
    const savedDirectoryUri = await AsyncStorage.getItem(DOWNLOAD_DIR_KEY);
    if (savedDirectoryUri) {
      try {
        await writeToDirectory(savedDirectoryUri, uri, filename);
        return;
      } catch (e) {
        // Saved folder's permission got revoked or the folder itself was
        // deleted/moved — fall through and ask again below.
        await AsyncStorage.removeItem(DOWNLOAD_DIR_KEY);
      }
    }
    const permissions = await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
    if (!permissions.granted) {
      throw new Error('Folder permission denied');
    }
    await AsyncStorage.setItem(DOWNLOAD_DIR_KEY, permissions.directoryUri);
    await writeToDirectory(permissions.directoryUri, uri, filename);
    return;
  }
  // iOS fallback.
  await sharePartyPdf(uri, filename);
}
