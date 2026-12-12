// Store settings. tools/setup.mjs fills these in on your phone (Termux) before deploying.
// publicKeyJwk is the PUBLIC half of your license-signing key; the private half never leaves ~/.glyphmotion.
// While publicKeyJwk is null the app runs as a developer preview with every Pro feature unlocked.
export const CONFIG = {
  product: "GlyphMotion Studio Pro",
  price: {"usd":9,"pkr":3300},
  plan: {"months":3},
  binance: {"payId":"","usdtAddress":"","network":"TRC20","payLink":"https://app.binance.com/uni-qr/LvpsnkGB"},
  local: {"accountName":"","easypaisa":"","nayapay":"","sadapay":""},
  telegram: {"relay":"https://script.google.com/macros/s/AKfycbzmR0AXsPyUVv4gYhzxApjxSLLigs7NBGsqsjSitFO-_GTY-2zuK6vMJgRyvbEYnVr0/exec"},
  contact: {"whatsapp":"","instagram":"","email":""},
  publicKeyJwk: {"kty":"EC","crv":"P-256","x":"-5MgQK_eqCg8aaW2otFfwJAQFB_ftnIAzKEdKQaxCKg","y":"EwnENzP225M-VeWUWmQdubm8OeEgyrQq7a09iDZvLRY"},
};
