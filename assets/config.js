// Not secrets: a Cloud project number, an OAuth client ID, a sheet ID, and a
// Supabase publishable key are all safe in a public repository.
window.ACR_CONFIG = {
  cloudProjectNumber: '29360684398',
  oauthClientId: '29360684398-1g2skem2bt2m6kq7ufc6o3iubc2b74fl.apps.googleusercontent.com',
  // The real committee sheet (Ben, 2026-12-01, after Marketplace approval:
  // "update everything so that we can use it with the real spreadsheet").
  // The fake TEST copy, for tests and Google's reviewers, is
  // testSpreadsheetId; never test with real rows (REQUIREMENTS P9).
  spreadsheetId: '1vQemIawJGju3Qh6ucEYqhjFLA7BDXCUr3OSB2i40UsU', // TEMPORARY: every account gets TEST, for one two-voter run
  testSpreadsheetId: '1vQemIawJGju3Qh6ucEYqhjFLA7BDXCUr3OSB2i40UsU',
  // Accounts here get spreadsheetId; all others (Google's reviewers, test
  // accounts) get testSpreadsheetId (decision 016).
  realSheetDomains: ['minerva.edu', 'minerva.kgi.edu'],
  supabaseUrl: 'https://gjnbqfcqaxfgnjodvxlr.supabase.co',
  supabaseKey: 'sb_publishable_dxhZMl5AcKpY7R4RpPeHmg_Aozw6TNO',
  scopes: 'https://www.googleapis.com/auth/drive.file openid email profile',
  // The sign-in helper (worker/, decision 024), which keeps a sign-in alive
  // through a long meeting. Empty: Google's one-hour sign-in only.
  authUrl: 'https://acr-auth.benwilkoff.workers.dev',
  version: '0.15.9',
};
