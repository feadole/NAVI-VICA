import { getCountries, getCountryCallingCode, parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js/min";

export type Country = CountryCode;
export const countries = getCountries();
export function regionForLocale(locale:string): Country | undefined {
  try {
    const code = new Intl.Locale(locale).region as Country;
    if (countries.includes(code)) return code;
  } catch { /* Older browsers can still choose a calling code. */ }
}
export function countryOptions(locale = "en") {
  let names: Intl.DisplayNames | undefined;
  let english: Intl.DisplayNames | undefined;
  try {
    english = new Intl.DisplayNames(["en"], { type:"region" });
    names = new Intl.DisplayNames([locale], { type:"region" });
  } catch { /* The ISO region and code remain visible. */ }
  return countries.map(country=>{
    const code = "+" + getCountryCallingCode(country);
    const label = names?.of(country) || english?.of(country) || country;
    const search = [country,code,label,english?.of(country)].join(" ").toLowerCase();
    return { country, code, label, search };
  }).sort((a,b)=>a.label.localeCompare(b.label));
}
export function internationalPhone(input:string,country?:Country) {
  // Extracting a number out of an arbitrary string can send a code to the wrong person.
  const text = input.trim().normalize("NFKC").replace(/[٠-٩۰-۹]/g,d=>String(d.charCodeAt(0)%16));
  if (!/^\+?[\d\s().-]{4,36}$/.test(text) || (!country && !text.startsWith("+"))) return;
  const parsed = parsePhoneNumberFromString(text,{defaultCountry:country,extract:false});
  if (!parsed || !parsed.isValid() || !parsed.country || !/^\+[1-9]\d{6,14}$/.test(parsed.number)) return;
  if (!text.startsWith("+") && country && parsed.countryCallingCode!==getCountryCallingCode(country)) return;
  return { number:String(parsed.number),country:parsed.country,display:parsed.formatInternational() };
}
