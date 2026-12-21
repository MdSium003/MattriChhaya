// Google Apps Script: append each pilot application to this sheet.
//
// 1. Open the team's Google Sheet → Extensions → Apps Script, paste this file.
// 2. Deploy → New deployment → Web app; Execute as: Me; Who has access: Anyone.
// 3. On Vercel, add the web app URL as PILOT_SHEET_URL (no VITE_ prefix: it stays on the
//    server, used by api/pilot.ts) and redeploy.
//
// The site sends: clinic_name, contact_name, phone, district, monthly_volume, lang, submitted_at.

const COLUMNS = ['submitted_at', 'clinic_name', 'contact_name', 'phone', 'district', 'monthly_volume', 'lang']

function doPost(e) {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheets()[0]
  if (sheet.getLastRow() === 0) sheet.appendRow(COLUMNS)
  let data
  try {
    data = JSON.parse(e.postData.contents)
  } catch (err) {
    return ContentService.createTextOutput('bad request')
  }
  // a cell that starts like a formula is stored as text
  const safe = (v) => {
    const s = String(v == null ? '' : v).slice(0, 200)
    return /^[=+\-@]/.test(s) ? "'" + s : s
  }
  sheet.appendRow(COLUMNS.map((c) => safe(data[c])))
  return ContentService.createTextOutput('ok')
}
