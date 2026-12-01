const PHONE_RE = /^(\+?57)?3\d{9}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const HAS_UPPER = /[A-Z]/;
const HAS_DIGIT = /\d/;

export function okPhone(v) {
  return PHONE_RE.test(v.replace(/[\s\-().]/g, ""));
}

export function okEmail(v) {
  return EMAIL_RE.test(v.trim());
}

export function okPw(v) {
  return v.length >= 6 && HAS_UPPER.test(v) && HAS_DIGIT.test(v);
}

// Identity document, same rules as public.identidad_guardar: CC 5-10 digits; CE and passport letters and digits.
const DOC_RE = { CC: /^[0-9]{5,10}$/, CE: /^[0-9A-Z]{5,12}$/, PAS: /^[0-9A-Z]{5,20}$/, PPT: /^[0-9]{1,8}$/ };
export function okDoc(tipo, num) {
  const re = DOC_RE[tipo];
  return !!re && re.test(num.toUpperCase().replace(/[\s.-]/g, ""));
}
